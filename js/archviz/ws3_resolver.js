// WS3 ARCHVIZ: resolvedor automatico de materiais PBR. Pacote completo: o integrador liga; nada aqui carrega sozinho.
// Prioridade da classificacao: userData.superficie > nome (chave do material, malha, pais) > heuristica (cor/normal/posicao).
// Idempotente: material carimbado em userData.ws3 nao e refeito; rodar de novo (GLB tardio) nao duplica nada.
import * as THREE from 'three';
import { shaderAcabamento } from './ws3_acabamentos.js';

export const SUPERFICIES = ['tecido', 'madeira', 'inox', 'granito', 'louca', 'vidro', 'metal_preto', 'aluminio', 'plastico',
  'polietileno', 'reboco', 'porcelanato', 'ceramica', 'concreto', 'grama', 'vegetacao', 'asfalto'];

// Nomes genericos PT/EN em malha, pai, avo ou material (camada 2; a camada 1 sao as regras de chave do catalogo).
const NOMES = [
  [/vidro|glass|window|janela/, 'vidro'], [/granit|marmor|marble/, 'granito'], [/inox|stainless|brushed/, 'inox'],
  [/louca|ceramic_sanit|toilet|sink|vaso|lavat/, 'louca'], [/tecido|fabric|cloth|sofa|almofada|edredom|cortina/, 'tecido'],
  [/madeira|wood|oak|timber/, 'madeira'], [/aluminio|alumin|rufo|calha/, 'aluminio'], [/metal|steel|ferro/, 'metal_preto'],
  [/polietileno|polyethylene|caixa_dagua/, 'polietileno'], [/plastic|plastico|pvc/, 'plastico'],
  [/reboco|plaster|stucco|parede|wall/, 'reboco'], [/porcelanat/, 'porcelanato'], [/ceramic|azulejo|tile/, 'ceramica'],
  [/concret|calcada|sidewalk/, 'concreto'], [/grama|grass|lawn/, 'grama'], [/arvore|tree|planta|folhagem|shrub|bush/, 'vegetacao'],
  [/asfalto|asphalt|road|rua/, 'asfalto'],
];
const COPIAR = ['name', 'color', 'map', 'emissive', 'emissiveIntensity', 'opacity', 'transparent', 'side', 'vertexColors',
  'alphaTest', 'depthWrite', 'visible', 'envMapIntensity', 'roughness', 'metalness', 'normalMap', 'roughnessMap'];

const ADIAR = () => new Promise((r) => setTimeout(r, 0));

// ---------------------------------------------------------------- catalogo
export async function carregarCatalogoPbr({ renderer = null, base = new URL('../../tex/pbr/', import.meta.url), qualidade = 'alta',
  vidroModo = 'legado', fontes = {}, fatia = 2, buscar = (u) => fetch(u) } = {}) {
  const cat = { versao: 1, base: String(base), qualidade, vidroModo, fontes, renderer, fatia, man: null, falhas: [],
    texturas: new Map(), ligacoes: new Map(), clones: new Map(), chavesMat: new Map(), substituicoes: new Map(), regras: [], superficies: {}, pendentes: 0,
    fila: [], ativos: 0, aoMudar: null };
  try {
    const r = await buscar(new URL('pbr.json', base));
    if (!r.ok) throw new Error('HTTP ' + r.status);
    cat.man = await r.json();
    cat.regras = (cat.man.regras || []).map((x) => ({ ...x, re: new RegExp(x.re) }));
    cat.superficies = cat.man.superficies || {};
  } catch (e) {
    cat.falhas.push('manifesto: ' + e.message); // sem manifesto: nada e alterado, cor chapada permanece
  }
  return cat;
}

function dadosMaterial(cat, id) {
  const m = cat.man?.materiais?.[id];
  if (!m) return null;
  const leve = cat.qualidade === 'leve' && m.arquivos_leve;
  return { arquivos: leve ? m.arquivos_leve : m.arquivos, ganho: leve ? m.leve.ganho : m.ganho, rug_media: leve ? m.leve.rug_media : m.rug_media };
}

// fila fatiada: ate `fatia` imagens por vez, devolvendo o controle ao navegador entre elas
function pedirTexturas(cat, id) {
  let e = cat.texturas.get(id);
  if (e) return e;
  const d = dadosMaterial(cat, id);
  e = { id, estado: d ? 'carregando' : 'falha', dados: d, tex: {} };
  cat.texturas.set(id, e);
  if (!d) { cat.falhas.push('material ausente: ' + id); return e; }
  const carregar = async () => {
    cat.ativos++;
    try {
      const loader = new THREE.TextureLoader();
      for (const canal of ['cor', 'normal', 'rug', 'ao']) {
        const arq = d.arquivos[canal];
        if (!arq) continue;
        const t = await new Promise((ok, no) => loader.load(new URL(arq, cat.base).href, ok, undefined, () => no(new Error(arq))));
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.channel = 0;
        t.colorSpace = canal === 'cor' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        if (cat.renderer) {
          t.anisotropy = Math.min(8, cat.renderer.capabilities.getMaxAnisotropy());
          try { cat.renderer.initTexture(t); } catch { /* opcional */ }
        }
        e.tex[canal] = t;
        await ADIAR();
      }
      e.estado = 'pronto';
      for (const lig of cat.ligacoes.get(id) || []) aplicarMapas(cat, lig.mat, lig.rec, e);
    } catch (err) {
      for (const t of Object.values(e.tex)) t.dispose();
      e.tex = {};
      e.estado = 'falha';
      cat.falhas.push('textura: ' + err.message);
    } finally {
      cat.ativos--;
      cat.aoMudar?.();
      proxima(cat);
    }
  };
  cat.fila.push(carregar);
  proxima(cat);
  return e;
}

function proxima(cat) {
  while (cat.ativos < cat.fatia && cat.fila.length) cat.fila.shift()();
}

// ---------------------------------------------------------------- aplicacao
function aplicarMapas(cat, mat, rec, e) {
  const u = mat.userData.ws3u;
  const usarCor = rec.usar_cor !== false;
  const textura = (canal) => {
    const mapa = e.tex[canal];
    if (!mapa || !rec.rotacao) return mapa;
    e.rotacionadas ??= new Map();
    const chave = `${canal}|${rec.rotacao}`;
    if (!e.rotacionadas.has(chave)) {
      const orientada = mapa.clone();
      orientada.rotation = rec.rotacao;
      e.rotacionadas.set(chave, orientada);
    }
    return e.rotacionadas.get(chave);
  };
  if (usarCor && e.tex.cor) mat.map = textura('cor');
  if (e.tex.normal) {
    mat.normalMap = textura('normal');
    mat.normalScale.setScalar(rec.relevo ?? 0.5);
  }
  if (e.tex.rug) {
    mat.roughnessMap = textura('rug');
    mat.roughness = rec.rug_remap || rec.telha ? 1 : (rec.rug ?? 0.6) / Math.max(0.02, e.dados.rug_media);
  }
  // Tiles105 não tem AO próprio. O atlas de rugosidade marca as juntas no mesmo UV.
  mat.aoMap = textura('ao') ?? (rec.ao_da_rugosidade ? textura('rug') : null);
  mat.aoMapIntensity = rec.ao_intensidade ?? 0.45;
  u.uGanho.value = e.dados.ganho;
  u.uContraste.value = rec.contraste ?? 1;
  mat.needsUpdate = true;
  cat.aoMudar?.();
}

function gancho(mat, rec) {
  if (mat.userData.ws3gancho) return;
  mat.userData.ws3gancho = true;
  const anterior = mat.onBeforeCompile;
  // Preserva o programa do gancho anterior, inclusive o reflexo R04 do granito.
  const chave = mat.customProgramCacheKey();
  const variante = JSON.stringify([rec.tingimento, rec.telha, rec.rejunte, rec.ao_da_rugosidade]);
  mat.customProgramCacheKey = () => chave + '|ws3|' + variante;
  mat.onBeforeCompile = (sh, rend) => {
    anterior.call(mat, sh, rend);
    Object.assign(sh.uniforms, mat.userData.ws3u);
    sh.fragmentShader = shaderAcabamento(sh.fragmentShader, rec);
  };
}

function subir(cat, mat, fisico) {
  const precisa = fisico ? !mat.isMeshPhysicalMaterial : !(mat.isMeshStandardMaterial || mat.isMeshPhysicalMaterial);
  if (!precisa) return mat;
  const novo = fisico ? new THREE.MeshPhysicalMaterial() : new THREE.MeshStandardMaterial();
  for (const p of COPIAR) if (mat[p] !== undefined && novo[p] !== undefined) novo[p] = mat[p]?.clone ? mat[p].clone() : mat[p];
  novo.map = mat.map ?? null;
  novo.userData = JSON.parse(JSON.stringify(mat.userData || {}));
  delete novo.userData.ws3; delete novo.userData.ws3u; delete novo.userData.ws3gancho;
  if (mat.onBeforeCompile && mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) novo.onBeforeCompile = mat.onBeforeCompile;
  cat.substituicoes.set(mat, novo);
  for (const [pref, obj] of Object.entries(cat.fontes)) for (const [k, v] of Object.entries(obj)) if (v === mat) obj[k] = novo;
  return novo;
}

function aplicar(cat, mat, rec, chave) {
  const sig = `${cat.versao}|${chave}|${cat.qualidade}|${cat.vidroModo}`;
  if (mat.userData.ws3?.sig === sig) return;
  mat.userData.ws3 = { sig, chave };
  if (rec.vidro) {
    if (cat.vidroModo === 'transmissao' && cat.man.vidro && !rec.fresnel_r04) {
      const v = cat.man.vidro;
      // A transmissao fisica compoe a cena capturada pelo renderer.
      Object.assign(mat, { transmission: v.transmission, roughness: v.roughness, ior: v.ior, thickness: v.thickness,
        opacity: 1, transparent: false, depthWrite: true });
      mat.needsUpdate = true;
    } // modo legado: o vidro da B4 (luzDia) e preservado sem tocar
    return;
  }
  if (rec.metal !== undefined) mat.metalness = rec.metal;
  if (rec.rug !== undefined && !rec.rug_remap) mat.roughness = rec.rug;
  if (rec.rug_remap) mat.roughness = rec.rug_remap.para[0];
  if (rec.fisico) {
    for (const [k, v] of Object.entries(rec.fisico)) mat[k] = k === 'sheenColor' ? new THREE.Color(v) : v;
  }
  if (!rec.material) { mat.needsUpdate = true; return; }
  const r = rec.rug_remap;
  mat.userData.ws3u = { uGanho: { value: 1 }, uContraste: { value: rec.contraste ?? 1 },
    uRemap: { value: r ? new THREE.Vector4(r.de[0], r.de[1], r.para[0], r.para[1]) : new THREE.Vector4(0, 0, 0, 0) } };
  gancho(mat, rec);
  const e = pedirTexturas(cat, rec.material);
  if (!cat.ligacoes.has(rec.material)) cat.ligacoes.set(rec.material, new Set());
  cat.ligacoes.get(rec.material).add({ mat, rec });
  if (e.estado === 'pronto') aplicarMapas(cat, mat, rec, e);
}

// UV metrica em espaco do mundo (planta do site: Z para cima). Igual ao algoritmo ja validado da R04.
function uvMetrica(o, rec) {
  const geo = o.geometry, pos = geo?.getAttribute('position'), nor = geo?.getAttribute('normal');
  if (!pos || !nor) return;
  const sel = `${rec.metros}|${!!rec.uv_mundo}|${!!rec.uv_original}`;
  if (geo.userData.ws3Uv === sel) return;
  if (!geo.userData.ws3UvOriginal) geo.userData.ws3UvOriginal = geo.getAttribute('uv')?.clone() ?? null;
  const original = rec.uv_original ? geo.userData.ws3UvOriginal : null;
  const uv = new Float32Array(pos.count * 2);
  const p = new THREE.Vector3(), n = new THREE.Vector3();
  const nm = rec.uv_mundo ? new THREE.Matrix3().getNormalMatrix(o.matrixWorld) : null;
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(nor, i);
    if (rec.uv_mundo) {
      p.applyMatrix4(o.matrixWorld); n.applyNormalMatrix(nm);
      p.set(p.x, -p.z, p.y); n.set(n.x, -n.z, n.y);
    } else p.multiply(o.scale);
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    let u = p.x, v = p.z;
    if (az >= ax && az >= ay) v = p.y; else if (ax >= ay) u = p.y;
    if (original) { u = original.getX(i); v = original.getY(i); }
    uv[i * 2] = u / rec.metros; uv[i * 2 + 1] = v / rec.metros;
  }
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.userData.ws3Uv = sel;
}

// ---------------------------------------------------------------- classificacao
function heuristica(o, mat) {
  if (mat.isMeshPhysicalMaterial && (mat.transmission > 0 || (mat.transparent && mat.opacity < 0.95))) return 'vidro';
  const c = mat.color;
  if (c && c.g > c.r * 1.1 && c.g > c.b * 1.1) return 'grama';
  if ((mat.metalness ?? 0) > 0.6) return c && c.r + c.g + c.b < 0.5 ? 'metal_preto' : 'aluminio';
  const n = o.geometry?.getAttribute('normal');
  if (n && n.count) { // plano horizontal (normal local +Y sob a raiz girada, Z do site) rente ao chao
    let up = 0; const k = Math.min(n.count, 16);
    for (let i = 0; i < k; i++) up += Math.abs(n.getY(i * Math.floor(n.count / k)));
    const bb = (o.geometry.boundingBox ??= (o.geometry.computeBoundingBox(), o.geometry.boundingBox));
    if (up / k > 0.95 && bb && bb.max.y - bb.min.y < 0.05) return 'concreto';
  }
  return null;
}

function classificar(cat, o, mat, chaves) {
  const sup = o.userData?.superficie;
  const chaveMat = chaves.get(mat) || '';
  if (typeof sup === 'string' && SUPERFICIES.includes(sup.split(':')[0])) {
    // A variante mantém a superfície explícita e distingue acabamentos do mesmo material.
    const varMat = cat.regras.find(r => r.sup === sup && r.var && r.re.test(chaveMat))?.var;
    const variante = o.userData.varianteSuperficie ?? varMat;
    return { chave: variante ? `${sup}:${variante}` : sup, origem: 'superficie' };
  }
  for (const r of cat.regras) if (chaveMat && r.re.test(chaveMat)) return { chave: r.var ? `${r.sup}:${r.var}` : r.sup, origem: 'nome' };
  const txt = [o.name, o.parent?.name, o.parent?.parent?.name, mat.name].join(' ').toLowerCase();
  for (const [re, s] of NOMES) if (re.test(txt)) return { chave: s, origem: 'nome' };
  const h = heuristica(o, mat);
  return h ? { chave: h, origem: 'heuristica' } : { chave: null, origem: 'nenhuma' };
}

function receita(cat, chave) {
  if (chave === 'vidro:opaco') return { material: null };
  if (chave === 'inox:eletrodomestico') return { material: null, metal: 0.48, rug: 0.34 };
  if (chave === 'inox:cuba' && cat.man?.materiais?.Metal011) {
    return { ...cat.superficies.inox, material: 'Metal011' };
  }
  return cat.superficies[chave] || cat.superficies[chave?.split(':')[0]] || null;
}

// ---------------------------------------------------------------- API
export function resolverMateriais(raiz, cat) {
  raiz.updateMatrixWorld(true);
  const chaves = new Map(cat.chavesMat);
  for (const [pref, obj] of Object.entries(cat.fontes || {})) for (const [k, m] of Object.entries(obj)) if (!chaves.has(m)) chaves.set(m, `${pref}.${k}`);
  const itens = [];
  raiz.traverse((o) => {
    if (o.isMesh && o.userData.colisao !== false && o.material && !Array.isArray(o.material)) itens.push({ o, mat: o.material, ...classificar(cat, o, o.material, chaves) });
  });
  const porOrigem = { superficie: 0, nome: 0, heuristica: 0, nenhuma: 0 };
  const grupos = new Map(); // material -> Map(chave -> itens)
  const protegidos = new Set(['lente', 'arandela', 'ralo', 'ralo_fundo'].map((chave) => cat.fontes.c?.[chave]));
  for (const it of itens) {
    const rec = it.chave ? receita(cat, it.chave) : null;
    if (!rec) { it.chave = null; it.origem = 'nenhuma'; }
    porOrigem[it.origem]++;
    if (!it.chave) { it.o.userData.ws3 = { sup: null, origem: 'nenhuma' }; continue; }
    if (it.mat.isMeshBasicMaterial || protegidos.has(it.mat)) {
      it.o.userData.ws3 = { sup: it.chave.split(':')[0], origem: it.origem };
      continue;
    }
    if (!grupos.has(it.mat)) grupos.set(it.mat, new Map());
    const g = grupos.get(it.mat);
    if (!g.has(it.chave)) g.set(it.chave, []);
    g.get(it.chave).push(it);
  }
  for (const [mat, porChave] of grupos) {
    // o recorte com mais malhas fica no material original (a paleta segue mexendo nele); os demais ganham clone estavel
    const ordem = [...porChave].sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1));
    // Cria as variantes antes que a primeira receita instale o shader no material de origem.
    const alvos = ordem.map(([chave], idx) => {
      if (idx === 0) return mat;
      const ck = `${mat.uuid}|${chave}`;
      if (!cat.clones.has(ck)) {
        const clone = mat.clone();
        clone.onBeforeCompile = mat.onBeforeCompile;
        delete clone.userData.ws3;
        delete clone.userData.ws3u;
        delete clone.userData.ws3gancho;
        cat.clones.set(ck, clone);
        if (chaves.has(mat)) cat.chavesMat.set(clone, chaves.get(mat));
      }
      return cat.clones.get(ck);
    });
    ordem.forEach(([chave, lista], idx) => {
      const rec = receita(cat, chave);
      let alvo = alvos[idx];
      const classe = rec.classe === 'fisico';
      const sub = subir(cat, alvo, classe);
      if (sub !== alvo) { if (alvo !== mat) cat.clones.set(`${mat.uuid}|${chave}`, sub); if (chaves.has(mat)) cat.chavesMat.set(sub, chaves.get(mat)); alvo = sub; }
      for (const it of lista) it.o.material = alvo;
      aplicar(cat, alvo, rec, chave);
      for (const it of lista) {
        if (rec.material && !rec.vidro) uvMetrica(it.o, rec);
        it.o.userData.ws3 = { sup: chave.split(':')[0], variante: chave.split(':')[1] ?? null, origem: it.origem, metros: rec.metros ?? null, material: rec.material ?? null };
      }
    });
  }
  return { total: itens.length, porOrigem };
}
