import { desenharPlanta, ativarZoom, minimapa, fmtArea, rotulo } from './planta.js';
import { montarParadas, iniciarTour } from './tour.js';
import { posicaoSol } from './sol.js';

const CASAS = [
  { lote: '03', rotulo: 'Casa 1', sub: 'Lote 03', chave: '1' },
  { lote: '03A', rotulo: 'Casa 2', sub: 'Lote 03A', chave: '2' },
];
const $ = (id) => document.getElementById(id);
const estado = { casa: 'ambas', aba: '3d', telhado: true, tour: null };
const app = (window.__app = { estado, tourNomes: [], renderizou: false, tem3d: false, grupos: {} });
let dados = [];
let acabamentos = null;
let parametros = null;
let v3 = null; // { THREE, renderer, scene, camera, controls, casas3d, pedir }

const selecionadas = () => dados.filter((c) => estado.casa === 'ambas' || c.chave === estado.casa);

// ------------------------------------------------------------------ planta
const retrato = window.matchMedia('(max-width: 600px) and (orientation: portrait)');
function redesenhar() {
  desenharPlanta($('svgPlanta'), selecionadas(), { rodar: retrato.matches }); // T9 (G1)
}

// ------------------------------------------------------------------ abas e selecao
function mostrarAba(aba) {
  estado.aba = aba;
  document.body.dataset.aba = aba;
  $('vista3d').hidden = aba !== '3d';
  $('vistaPlanta').hidden = aba !== 'planta';
  for (const b of document.querySelectorAll('.abas button')) b.setAttribute('aria-selected', String(b.dataset.aba === aba));
  if (aba === '3d' && v3) { ajustarTamanho(); v3.pedir(); }
}

function escolherCasa(chave) {
  estado.casa = chave;
  for (const b of document.querySelectorAll('#selCasa button')) {
    const on = b.dataset.casa === chave;
    b.classList.toggle('ativo', on);
    b.setAttribute('aria-pressed', String(on));
  }
  pararTour();
  redesenhar();
  if (v3) { aplicarVisibilidade(); enquadrar(); }
}

// ------------------------------------------------------------------ 3D
function webglDisponivel() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}

function semWebgl(motivo) {
  app.tem3d = false;
  app.motivo3d = motivo;
  $('aviso3d').hidden = false;
  document.body.dataset.sem3d = '1';
  $('ferramentas3d').hidden = true;
  mostrarAba('planta');
}

async function iniciar3D() {
  if (!webglDisponivel()) throw new Error('webgl indisponivel');
  const THREE = await import('three');
  const { OrbitControls } = await import('three/addons/controls/OrbitControls.js');
  const c3 = await import('./casa3d.js');
  const canvas = $('tela3d');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xdde7f0);
  const hemi = new THREE.HemisphereLight(0xffffff, 0xb9bfae, 1.55);
  scene.add(hemi);
  const sol = new THREE.DirectionalLight(0xffffff, 1.1);
  sol.castShadow = true;
  sol.shadow.mapSize.set(2048, 2048);
  Object.assign(sol.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 120 });
  sol.shadow.bias = -0.0003;
  sol.shadow.normalBias = 0.03;
  sol.target.position.set(...S(11.25, 0, 0));
  scene.add(sol, sol.target);
  const camera = new THREE.PerspectiveCamera(CAMPO, 1, 0.1, 200);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = false;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.minDistance = 2;
  controls.maxDistance = 70;

  const raiz = new THREE.Group();
  raiz.rotation.x = -Math.PI / 2; // sitio (z para cima) -> three (y para cima), sem espelhar
  scene.add(raiz);
  const lista = dados.map((c) => c.dados);
  const roofZ = c3.criarRoofZ(lista);
  const xCorpo = Math.max(...lista.map((d) => Math.max(...d.cobertura.aguas.map((a) => Math.max(...a.poligono_3d.map((p) => p[0]))))));
  // fim do corpo fechado na divisa = maior x das paredes de divisa com ambiente fechado; usa a calha central
  const xCorpoDivisa = Math.max(...lista.map((d) => d.cobertura.calha_central.x1));
  const casas3d = {};
  for (const c of dados) {
    const g = c3.construirCasa(c.dados, { roofZ, xCorpo: xCorpoDivisa, acabamentos, parametros });
    casas3d[c.lote] = g;
    raiz.add(g);
    app.grupos[c.lote] = g;
  }
  const xFrente = Math.max(...lista.flatMap((d) => d.lote_poly.map((p) => p[0])));
  const divisa = c3.construirDivisa(roofZ, xCorpoDivisa, xFrente, parametros);
  raiz.add(divisa);
  app.grupos.divisa = divisa;
  void xCorpo;
  let nSombra = 0;
  raiz.traverse((o) => {
    if (!o.isMesh) return;
    o.receiveShadow = true;
    o.castShadow = o.name !== 'vidro';
    if (o.castShadow) nSombra++;
  });

  let precisa = true;
  const pedir = () => { precisa = true; };
  controls.addEventListener('change', pedir);
  v3 = { THREE, renderer, scene, camera, controls, casas3d, c3, pedir, raiz, divisa, enquadrarCaixa: (...a) => app.enquadrarCaixa(...a) };
  const laco = () => {
    requestAnimationFrame(laco);
    if (!precisa) return;
    precisa = false;
    renderer.render(scene, camera);
    atualizarRotulos();
    app.renderizou = true;
  };
  new ResizeObserver(() => { ajustarTamanho(); pedir(); }).observe($('vista3d'));
  // T9: projecao em tela, camera, rotulos sobre pontos 3D, titulo da vista e enquadramento de caixas
  const rotulosAtivos = [];
  const atualizarRotulos = () => {
    const el = $('vista3d'), w = el.clientWidth, h = el.clientHeight;
    for (const r of rotulosAtivos) {
      const p = projetar(...r.ponto);
      r.el.style.left = `${(p.x * 0.5 + 0.5) * w}px`;
      r.el.style.top = `${(-p.y * 0.5 + 0.5) * h}px`;
      r.el.style.display = p.dentro ? '' : 'none';
    }
  };
  const projetar = (x, y, z) => {
    camera.updateMatrixWorld(true);
    const v = new THREE.Vector3(x, z, -y).project(camera);
    return { x: v.x, y: v.y, dentro: v.z > -1 && v.z < 1 && Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 };
  };
  app.projetar = projetar;
  app.fov = () => camera.fov;
  app.camera = () => ({ pos: [camera.position.x, -camera.position.z, camera.position.y], alvo: [controls.target.x, -controls.target.z, controls.target.y] });
  app.titulo = (txt) => { $('tituloVista').textContent = txt; };
  app.rotular = (lista) => {
    for (const r of rotulosAtivos.splice(0)) r.el.remove();
    for (const { texto, ponto } of lista) {
      const el = document.createElement('div');
      el.className = 'r3d';
      el.textContent = texto;
      $('rotulos3d').appendChild(el);
      rotulosAtivos.push({ el, ponto });
    }
    atualizarRotulos();
    pedir();
  };
  // enquadra a caixa [min,max] (coordenadas de sitio): camera a direcao dirH (horizontal, do alvo para a camera) e elevacao em graus,
  // na menor distancia em que os 8 cantos cabem na tela com margem; alvo = centro da caixa.
  app.enquadrarCaixa = (min, max, dirH, elev = 35, margem = 0.82) => {
    ajustarTamanho();
    const c = [0, 1, 2].map((k) => (min[k] + max[k]) / 2);
    const n = Math.hypot(dirH[0], dirH[1]), e = (elev * Math.PI) / 180;
    const dir = [(dirH[0] / n) * Math.cos(e), (dirH[1] / n) * Math.cos(e), Math.sin(e)];
    const cantos = [];
    for (const x of [min[0], max[0]]) for (const y of [min[1], max[1]]) for (const z of [min[2], max[2]]) cantos.push([x, y, z]);
    controls.target.set(...S(...c));
    camera.updateProjectionMatrix();
    const cabe = (d) => {
      camera.position.set(...S(c[0] + dir[0] * d, c[1] + dir[1] * d, c[2] + dir[2] * d));
      camera.lookAt(controls.target);
      camera.updateMatrixWorld(true);
      return cantos.every((q) => { const p = projetar(...q); return Math.abs(p.x) <= margem && Math.abs(p.y) <= margem && p.dentro; });
    };
    let lo = 0.3, hi = 120;
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (cabe(m)) hi = m; else lo = m; }
    cabe(hi);
    controls.update();
    pedir();
  };
  // gancho de teste: caixas (em coordenadas de sitio) das malhas de um subgrupo
  app.medir = (nome, sg) => {
    raiz.updateMatrixWorld(true);
    const g = nome === 'divisa' ? divisa : casas3d[nome];
    return g.getObjectByName(sg).children.map((m) => {
      const bb = new THREE.Box3().setFromObject(m);
      return { nome: m.name, ud: m.userData, min: [bb.min.x, -bb.max.z, bb.min.y], max: [bb.max.x, -bb.min.z, bb.max.y] };
    });
  };
  // gancho de teste: vertices (coordenadas de sitio) de todas as malhas de um subgrupo
  app.vertices = (nome, sg) => {
    raiz.updateMatrixWorld(true);
    const g = nome === 'divisa' ? divisa : casas3d[nome];
    const v = new THREE.Vector3(), saida = [];
    g.getObjectByName(sg).traverse((m) => {
      if (!m.isMesh) return;
      const pos = m.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        saida.push([v.x, -v.z, v.y]);
      }
    });
    return saida;
  };
  // gancho de teste: cada malha (ou grupo) de nome 'nome' num subgrupo, com userData e vertices em coordenadas de sitio
  app.partes = (lote, sg, nome) => {
    raiz.updateMatrixWorld(true);
    const g = lote === 'divisa' ? divisa : casas3d[lote];
    const v = new THREE.Vector3(), saida = [];
    g.getObjectByName(sg).traverse((o) => {
      if (o.name !== nome) return;
      const verts = [];
      o.traverse((m) => {
        if (!m.isMesh) return;
        const pos = m.geometry.getAttribute('position');
        for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld); verts.push([v.x, -v.z, v.y]); }
      });
      saida.push({ ud: o.userData, v: verts, mat: o.material ? o.material.uuid : null });
    });
    return saida;
  };
  app.olhar = (pos, alvo) => { camera.position.set(...S(...pos)); controls.target.set(...S(...alvo)); controls.update(); pedir(); };
  // gancho de teste: malhas visiveis atravessadas pelo raio de `de` ate `para` (coordenadas de sitio), da mais proxima para a mais distante
  app.raio = (de, para) => {
    raiz.updateMatrixWorld(true);
    const o = new THREE.Vector3(...S(...de)), dir = new THREE.Vector3(...S(...para)).sub(o);
    const rc = new THREE.Raycaster(o, dir.clone().normalize(), 0, dir.length());
    const visivel = (x) => { for (; x; x = x.parent) if (!x.visible) return false; return true; };
    return rc.intersectObject(raiz, true).filter((h) => visivel(h.object)).map((h) => ({
      nome: h.object.name, pai: h.object.parent.name, amb: h.object.userData.amb ?? null, dist: h.distance, ponto: [h.point.x, -h.point.z, h.point.y] }));
  };
  // ---- sol (posicao aproximada da regiao, ver sol.js) e luzes externas
  const COR_CEU_DIA = new THREE.Color(0xdde7f0), COR_CEU_POENTE = new THREE.Color(0xf2b98c);
  const COR_SOL_DIA = new THREE.Color(0xffffff), COR_SOL_POENTE = new THREE.Color(0xffa860);
  const casasLista = () => Object.values(casas3d);
  app.sol = { mes: 9, dia: 23, hora: 10, az: 0, el: 0 };
  app.definirSol = (mes, dia, hora) => {
    const p = posicaoSol(mes, dia, hora);
    Object.assign(app.sol, { mes, dia, hora, az: p.az, el: p.el });
    const r = Math.PI / 180, ce = Math.cos(p.el * r);
    const dir = [Math.cos(p.az * r) * ce, -Math.sin(p.az * r) * ce, Math.sin(p.el * r)];
    const alvo = sol.target.position;
    sol.position.set(alvo.x + dir[0] * 60, alvo.y + dir[2] * 60, alvo.z - dir[1] * 60);
    const f = Math.max(0, Math.min(1, p.el / 30)); // 0 = sol no horizonte, 1 = alto
    sol.intensity = p.el <= 0 ? 0 : 0.3 + 0.8 * f;
    hemi.intensity = 0.75 + 0.8 * f;
    sol.color.copy(COR_SOL_POENTE).lerp(COR_SOL_DIA, f);
    scene.background.copy(COR_CEU_POENTE).lerp(COR_CEU_DIA, Math.max(0, Math.min(1, (p.el - 4) / 26)));
    c3.acenderArandelas(casasLista(), p.el < 12);
    const hh = Math.floor(hora), mm = Math.round((hora - hh) * 60);
    $('solInfo').textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} · altura ${Math.round(p.el)}° · azimute ${Math.round(p.az)}°`;
    const val = `${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
    if ($('solData').value !== val) $('solData').value = val;
    if (Number($('solHora').value) !== hora) $('solHora').value = String(hora);
    pedir();
  };
  app.luz = () => {
    const a = sol.position, t = sol.target.position;
    const v = [a.x - t.x, -(a.z - t.z), a.y - t.y]; // three -> sitio
    const n = Math.hypot(...v);
    return { dir: v.map((x) => x / n), sombras: renderer.shadowMap.enabled, castShadow: sol.castShadow, mapa: sol.shadow.mapSize.x, malhas_sombra: nSombra, intensidade: sol.intensity };
  };
  app.luzes = () => {
    let total = 0, ligadas = 0;
    for (const g of casasLista()) g.traverse((o) => {
      if (o.name !== 'arandela') return;
      total++;
      const l = o.getObjectByName('luz');
      if (l && l.intensity > 0) ligadas++;
    });
    return { total, ligadas };
  };
  app.luzesInfo = () => { // T9 (P13): potencia/alcance das arandelas (halo)
    let alcance = 0, intensidade = 0;
    for (const g of casasLista()) g.traverse((o) => {
      if (o.name !== 'arandela') return;
      const l = o.getObjectByName('luz');
      if (l) { alcance = Math.max(alcance, l.distance); intensidade = Math.max(intensidade, l.intensity); }
    });
    return { alcance, intensidade };
  };
  const lerSol = () => {
    const [m, d] = $('solData').value.split('-').map(Number);
    app.definirSol(m, d, Number($('solHora').value));
  };
  $('solData').addEventListener('input', lerSol);
  $('solHora').addEventListener('input', lerSol);
  if (new URLSearchParams(location.search).has('limpo')) document.body.classList.add('limpo');
  app.definirSol(9, 23, 10);
  laco();
  app.tem3d = true;
  aplicarVisibilidade();
  enquadrar();
  c3.alternarTelhado([...Object.values(casas3d), divisa], estado.telhado);
}

function ajustarTamanho() {
  if (!v3) return;
  const el = $('vista3d');
  const w = el.clientWidth, h = el.clientHeight;
  if (!w || !h) return;
  v3.renderer.setSize(w, h, false);
  v3.camera.aspect = w / h;
  ajustarCampo();
}

// R02 27/11: no tour em tela retrato (celular) o campo vertical de 42 graus da so ~25 graus de largura e a parada mostrava
// quase so piso e parede; durante o tour, em retrato, o campo abre. Fora do tour e em paisagem continua o campo padrao.
const CAMPO = 42, CAMPO_TOUR_RETRATO = 74;
function ajustarCampo() {
  if (!v3) return;
  v3.camera.fov = estado.tour && v3.camera.aspect < 1 ? CAMPO_TOUR_RETRATO : CAMPO;
  v3.camera.updateProjectionMatrix();
  v3.pedir();
}

function aplicarVisibilidade() {
  const sel = new Set(selecionadas().map((c) => c.lote));
  for (const c of dados) v3.casas3d[c.lote].visible = sel.has(c.lote);
  v3.pedir();
}

// site (x,y,z) -> three (x, z, -y)
const S = (x, y, z) => [x, z, -y];

// T9 (P4): enquadra os lotes selecionados na area visivel (retrato: de frente para a rua, para caber os dois lotes na largura)
function enquadrar() {
  const sel = selecionadas();
  const ys = sel.flatMap((c) => c.dados.lote_poly.map((p) => p[1]));
  const larg = $('vista3d').clientWidth || 1, alt = $('vista3d').clientHeight || 1;
  const vertical = larg < alt;
  v3.enquadrarCaixa([0, Math.min(...ys), -0.1], [22.5, Math.max(...ys), 5.1], vertical ? [1, -0.45] : [0.12, -1], vertical ? 38 : 33, 0.8);
  app.titulo(sel.length > 1 ? 'Vista geral · Casa 1 e Casa 2' : `Vista geral · ${sel[0].rotulo}`);
  app.rotular([]);
}

function definirTelhado(on) {
  estado.telhado = on;
  const b = $('btnTelhado');
  b.setAttribute('aria-pressed', String(on));
  b.textContent = on ? 'Telhado: ligado' : 'Telhado: desligado';
  if (v3) { v3.c3.alternarTelhado([...Object.values(v3.casas3d), v3.divisa], on); v3.pedir(); }
}

// T9 (G4): vista elevada ao longo da divisa, da rua para o fundo, com a calha central e a frontal identificadas
function vistaCalhas() {
  if (!v3) return;
  pararTour();
  definirTelhado(true);
  const d = dados[0].dados, cc = d.cobertura.calha_central, cf = d.cobertura.calha_frontal;
  v3.enquadrarCaixa([0, -1.2, 2.0], [22.5, 1.2, 5.2], [1, 0.12], 28, 0.8);
  app.titulo('Vista ao longo da divisa · calhas');
  app.rotular([
    { texto: 'Calha central', ponto: [(cc.x0 + cc.x1) / 2, cc.y, cc.z] },
    { texto: 'Calha frontal', ponto: [cf.x, (cf.y0 + cf.y1) / 2, cf.z] },
  ]);
}

// ------------------------------------------------------------------ tour
function pararTour() {
  if (estado.tour) { estado.tour.parar(); if (v3) app.titulo('Vista geral'); }
  estado.tour = null;
  ajustarCampo();
  $('tourBox').hidden = true;
}

function comecarTour() {
  if (!v3) return;
  pararTour();
  const paradas = montarParadas(selecionadas());
  const ms = Number(new URLSearchParams(location.search).get('tour_ms')) || 3000;
  definirTelhado(false);
  const mapa = minimapa($('minimapa'), selecionadas());
  $('tourBox').hidden = false;
  app.tourNomes = [];
  estado.tour = iniciarTour({
    camera: v3.camera,
    controls: v3.controls,
    duracao: ms,
    renderizar: v3.pedir,
    posicaoCamera: (p) => {
      if (p.nome === 'W.C.') { // T9 (P2): camera dentro do W.C., sob a estrutura, voltada para as loucas e o box
        const s = p.cy < 0 ? -1 : 1, [x0, x1, y0, y1] = p.caixa, lo = s > 0 ? y0 : -y1, hi = s > 0 ? y1 : -y0;
        return { pos: S(x0 + 0.12, s * (lo + 0.15), 2.2), alvo: S(x1 - 0.1, s * (lo + (hi - lo) * 0.55), 0.55) }; // louças na parede leste
      }
      // R01 27/11: camera DENTRO do ambiente anunciado, abaixo do topo das paredes, mirando o centro dele. Candidatos: os cantos
      // e o meio dos lados da caixa (recuados da parede); fica o de vista mais livre ate o alvo. No celular (retrato, campo
      // estreito) a preferencia e olhar ao longo do lado maior. O alvo desce nos ambientes pequenos para manter a distancia
      // minima do OrbitControls (2 m) sem empurrar a camera para fora.
      const [x0, x1, y0, y1] = p.caixa, Z = 2.3;
      const mx = Math.min(0.3, (x1 - x0) * 0.3), my = Math.min(0.3, (y1 - y0) * 0.3);
      const cantos = [[x0 + mx, y0 + my], [x0 + mx, y1 - my], [x1 - mx, y0 + my], [x1 - mx, y1 - my]];
      const pontas = x1 - x0 >= y1 - y0 ? [[x0 + mx, p.cy], [x1 - mx, p.cy]] : [[p.cx, y0 + my], [p.cx, y1 - my]];
      const dentro = ([x, y]) => { let d = false; const q = p.poligono;
        for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][1] > y) !== (q[j][1] > y) && x < ((q[j][0] - q[i][0]) * (y - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0]) d = !d;
        return d; };
      const retrato = v3.camera.aspect < 1;
      // R02 27/11: em retrato o campo do tour ja e largo (ajustarCampo); entram tambem os meios dos outros dois lados e,
      // entre as vistas livres, fica a de maior profundidade na altura do olho (em vez de encarar o muro mais proximo).
      const outras = x1 - x0 >= y1 - y0 ? [[p.cx, y0 + my], [p.cx, y1 - my]] : [[x0 + mx, p.cy], [x1 - mx, p.cy]];
      let melhor = null;
      for (const c of (retrato ? [...pontas, ...outras, ...cantos] : [...cantos, ...pontas]).filter(dentro)) {
        const dh = Math.hypot(c[0] - p.cx, c[1] - p.cy);
        const de = [c[0], c[1], Z], para = [p.cx, p.cy, Math.min(retrato ? 1.3 : 0.9, Z - Math.sqrt(Math.max(0, 2.1 * 2.1 - dh * dh)))];
        const dist = Math.hypot(dh, Z - para[2]), toque = app.raio(de, para)[0];
        const livre = toque && toque.dist < dist - 0.05 ? toque.dist / dist : 1;
        let fundo = 0;
        if (retrato && livre === 1 && dh > 0.01) {
          const k = 40 / dh, t = app.raio(de, [c[0] + (p.cx - c[0]) * k, c[1] + (p.cy - c[1]) * k, Z])[0];
          fundo = t ? t.dist : 40;
        }
        if (!melhor || livre > melhor.livre + 1e-6 || (livre === melhor.livre && fundo > melhor.fundo + 0.05)) melhor = { livre, de, para, fundo };
        if (livre === 1 && !retrato) break; // nenhum outro candidato pode ser melhor
      }
      if (!melhor) melhor = { de: [p.cx, p.cy, Z], para: [p.cx, p.cy, 0.2] };
      return { pos: S(...melhor.de), alvo: S(...melhor.para) };
    },
    aoMostrar: (p) => {
      $('tourCasa').textContent = `${p.rotuloCasa} · Lote ${p.lote}`;
      $('tourNome').textContent = rotulo(p.nome);
      app.titulo(`Tour · ${rotulo(p.nome)}`);
      $('tourArea').textContent = fmtArea(p.area);
      mapa(p.cx, p.cy);
      app.tourNomes.push(`${p.lote}|${p.nome}`);
    },
    aoTerminar: () => { $('tourBox').hidden = true; estado.tour = null; ajustarCampo(); },
  }, paradas);
  ajustarCampo();
}

// ------------------------------------------------------------------ inicio
async function main() {
  acabamentos = await (await fetch('data/acabamentos.json')).json();
  parametros = await (await fetch('data/parametros.json')).json();
  dados = await Promise.all(CASAS.map(async (c) => ({ ...c, dados: await (await fetch(`data/casa_${c.lote}.json`)).json() })));
  redesenhar();
  ativarZoom($('svgPlanta'), { mais: $('zMais'), menos: $('zMenos'), reset: $('zReset') });
  retrato.addEventListener('change', redesenhar);
  for (const b of document.querySelectorAll('#selCasa button')) b.addEventListener('click', () => escolherCasa(b.dataset.casa));
  for (const b of document.querySelectorAll('.abas button')) b.addEventListener('click', () => mostrarAba(b.dataset.aba));
  $('btnTelhado').addEventListener('click', () => definirTelhado(!estado.telhado));
  $('btnTour').addEventListener('click', comecarTour);
  $('btnCalhas').addEventListener('click', vistaCalhas);
  $('btnSol').addEventListener('click', () => {
    const abre = $('solCorpo').hidden;
    $('solCorpo').hidden = !abre;
    $('btnSol').setAttribute('aria-expanded', String(abre));
  });
  $('tourProx').addEventListener('click', () => estado.tour && estado.tour.proximo());
  $('tourAnt').addEventListener('click', () => estado.tour && estado.tour.anterior());
  $('tourParar').addEventListener('click', pararTour);
  app.pronto = true;
  try {
    await iniciar3D();
  } catch (e) {
    console.info('3D indisponivel:', e && e.message);
    semWebgl(String(e && e.message));
  }
  document.body.dataset.pronto = '1';
}

main().catch((e) => { console.error(e); });
