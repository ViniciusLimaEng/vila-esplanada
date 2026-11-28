// R04: o catalogo liga os mapas CC0 a cada superficie e guarda a escala em metros.
const ALVOS = {
  piso_porcelanato: ['piso_porcelanato'], rodape: ['rodape'], piso_ceramica: ['piso_ceramica'],
  grama: ['piso_grama'], lote: ['lote'], calcada: ['calcada', 'piso_concreto'], guia: ['guia'], rua: ['rua'],
  parede_interna: ['parede_interna'], forro: ['forro'], parede_externa: ['parede', 'empena'],
  muro: ['muro', 'mureta'], fachada_faixa: ['fachada_faixa'], telha: ['telha'],
  chapa: ['rufo', 'calha', 'calha_servico', 'calha_encosto'], granito: ['granito', 'moveis.granito'],
  portas: ['madeira'], portoes: ['portao', 'portao_nervura'], apoio: ['apoio'],
  ceramica_parede: ['ceramica_parede'], inox: ['moveis.inox'],
  tecido: ['moveis.tecido_sofa', 'moveis.tecido_almofada', 'moveis.tecido_almofada2'],
  roupa_cama: ['moveis.roupa_cama', 'moveis.edredom'],
  madeira_moveis: ['moveis.cabeceira', 'moveis.estrado', 'moveis.madeira', 'moveis.madeira_clara'],
  mdf: ['moveis.mdf', 'moveis.mdf_escuro'], medidores: ['medidores'],
};
const CANAIS = { cor: 'map', normal: 'normalMap', rug: 'roughnessMap', ao: 'aoMap' };
export const REFLEXO_DIA = 0.12;
export const RUGOSIDADE_REFLEXO = 0.5;

// O mundo do Three usa Y para cima. Nas faces verticais, V segue a altura
// e U tem a mesma fase em toda a fileira, inclusive em portas e gavetas distintas.
export function uvEmMetros(THREE, o, metros, telha = false, mundo = false) {
  const geo = o.geometry;
  const pos = geo.getAttribute('position'), nor = geo.getAttribute('normal');
  const original = telha ? geo.getAttribute('uv') : null;
  const uv = new Float32Array(pos.count * 2);
  const p = new THREE.Vector3(), n = new THREE.Vector3();
  const normalMundo = mundo ? new THREE.Matrix3().getNormalMatrix(o.matrixWorld) : null;
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(nor, i);
    if (mundo) {
      p.applyMatrix4(o.matrixWorld);
      n.applyNormalMatrix(normalMundo);
      p.set(p.x, -p.z, p.y);
      n.set(n.x, -n.z, n.y);
    } else p.multiply(o.scale);
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    let u = p.x, v = p.z;
    if (az >= ax && az >= ay) v = p.y;
    else if (ax >= ay) u = p.y;
    if (original) { u = original.getX(i); v = original.getY(i); }
    uv[i * 2] = u / metros;
    uv[i * 2 + 1] = v / metros;
  }
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
}

function acabamentoMapa(THREE, mat, e, ganho) {
  const telha = e.nome === 'telha';
  const contraste = (e.contraste ?? 0.75).toFixed(2);
  const junta = e.rejunte;
  const grade = junta ? junta.pecas.toFixed(1) : '';
  const faixa = junta ? junta.faixa_fonte.toFixed(4) : '';
  const espessura = junta ? junta.espessura.toFixed(4) : '';
  const tom = junta ? junta.tom.toFixed(3) : '';
  const compilar = mat.onBeforeCompile;
  const chave = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh) => {
    compilar.call(mat, sh);
    if (junta) sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `
#include <common>
vec2 uvRejunte(vec2 uv) {
  vec2 p = uv * ${grade} + 0.5;
  vec2 centro = floor(p);
  vec2 d = fract(p) - 0.5;
  vec2 x = abs(d);
  vec2 a = min(x / ${espessura}, 1.0) * ${faixa};
  vec2 b = max(x - ${espessura}, 0.0) * ((0.5 - ${faixa}) / (0.5 - ${espessura}));
  return (centro + sign(d) * (a + b)) / ${grade};
}
float pesoRejunte(vec2 uv) {
  vec2 p = uv * ${grade};
  vec2 d = abs(fract(p + 0.5) - 0.5);
  vec2 aa = clamp(fwidth(p) * 0.5, vec2(0.0001), vec2(${espessura}));
  vec2 borda = smoothstep(vec2(${espessura}) - aa, vec2(${espessura}) + aa, d);
  return 1.0 - min(borda.x, borda.y);
}`);
    const uv = junta ? 'uvRejunte(vMapUv)' : 'vMapUv';
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
#ifdef USE_MAP
    vec3 amostra = texture2D(map, ${uv}).rgb;
    float cinza = dot(amostra, vec3(0.2126, 0.7152, 0.0722)) * ${ganho.toFixed(5)};
    ${junta ? `cinza = mix(cinza, ${tom}, pesoRejunte(vMapUv));` : ''}
    diffuseColor.rgb *= mix(1.0, cinza, ${contraste});
    ${telha ? `
    // 19 colunas e 11 fiadas do mapa francês. A fase segue a junta do atlas.
    vec2 gradeTelha = vMapUv * vec2(19.0, 11.0) - vec2(0.0, 0.635);
    vec2 peca = floor(gradeTelha);
    vec3 h = fract((peca.xyx + vec3(59.0, 137.0, 83.0)) * 0.1031);
    h += dot(h, h.yzx + 33.33);
    float tomTelha = fract((h.x + h.y) * h.z) - 0.5;
    vec2 pegadaTelha = fwidth(gradeTelha);
    float nitidezTelha = 1.0 - smoothstep(0.18, 0.75, max(pegadaTelha.x, pegadaTelha.y));
    diffuseColor.rgb *= 1.0 + 0.38 * tomTelha * nitidezTelha;` : ''}
#endif`);
    if (junta) {
      for (const [chunk, canal] of [['normal_fragment_maps', 'Normal'], ['roughnessmap_fragment', 'Roughness'],
        ['aomap_fragment', 'Ao']]) {
        const uv = 'v' + canal + 'MapUv';
        let src = THREE.ShaderChunk[chunk].replaceAll(uv, 'uvRejunte(' + uv + ')');
        if (canal === 'Normal') src = src.replace('mapN.xy *= normalScale;', 'mapN.xy *= normalScale * (1.0 - 0.85 * pesoRejunte(vNormalMapUv));');
        sh.fragmentShader = sh.fragmentShader.replace('#include <' + chunk + '>', src);
      }
    }
    if (e.nome === 'mdf') sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
      // As superfícies horizontais recebem mais luz fria do céu do que as portas.
      float horizontal = smoothstep(0.15, 0.9, abs(inverseTransformDirection(normal, viewMatrix).y));
      outgoingLight *= mix(vec3(0.90, 0.82, 0.68), vec3(0.78, 0.65, 0.48), horizontal);
      #include <opaque_fragment>`);
    if (telha) sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>',
      '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.93, 1.0, roughnessFactor);');
  };
  mat.customProgramCacheKey = () => JSON.stringify(['r04', chave, ganho, contraste, junta, telha]);
}

function prioridade(THREE, camera, lote) {
  const frustum = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const sphere = new THREE.Sphere();
  const alvo = new THREE.Vector3();
  let nota = -Infinity;
  for (const { malhas } of lote) for (const o of malhas) {
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    sphere.copy(o.geometry.boundingSphere).applyMatrix4(o.matrixWorld);
    let visivel = true;
    for (let p = o; p; p = p.parent) visivel &&= p.visible;
    const naVista = visivel && frustum.intersectsSphere(sphere);
    const distancia = Math.max(0.1, camera.position.distanceTo(sphere.center) - sphere.radius);
    alvo.copy(sphere.center).project(camera);
    nota = Math.max(nota, (naVista ? 100 : 0) - Math.hypot(alvo.x, alvo.y) - distancia * 0.1);
  }
  return nota;
}

export async function carregarTexturas({ THREE, renderer, scene, camera, raiz, mats, matsMoveis, pedir, quando,
  progresso, intensidadeReflexo, base = 'tex/' }) {
  const resp = await fetch(base + 'texturas.json');
  if (!resp.ok) throw new Error('manifesto ' + resp.status);
  const man = await resp.json();
  const porMaterial = new Map(), lotes = new Map();
  for (const [nome, s] of Object.entries(man.superficies)) {
    const entrada = { nome, ...s, mats: new Set(), malhas: [] };
    for (const chave of ALVOS[nome]) {
      const mat = chave.startsWith('moveis.') ? matsMoveis[chave.slice(7)] : mats[chave];
      if (!mat?.isMeshStandardMaterial) throw new Error('material invalido: ' + chave);
      if (!porMaterial.has(mat)) porMaterial.set(mat, []);
      if (!porMaterial.get(mat).includes(entrada)) porMaterial.get(mat).push(entrada);
      entrada.mats.add(mat);
    }
    if (!lotes.has(s.material)) lotes.set(s.material, []);
    lotes.get(s.material).push(entrada);
  }
  raiz.traverse((o) => {
    const entradas = porMaterial.get(o.material);
    if (!o.isMesh || !entradas) return;
    // Empena e muro compartilham o acabamento; cada malha recebe a mesma escala uma vez.
    const e = entradas.length === 1 ? entradas[0] :
      entradas.find((s) => s.nome === (o.name === 'empena' ? 'parede_externa' : 'muro'));
    e.malhas.push(o);
  });

  const tl = new THREE.TextureLoader();
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const mapas = {}, falhas = [];
  let malhasUV = 0;
  while (lotes.size) {
    await quando();
    camera.updateMatrixWorld();
    const [id, entradas] = [...lotes].map(([id, lote]) => [id, lote, prioridade(THREE, camera, lote)])
      .sort((a, b) => b[2] - a[2])[0];
    lotes.delete(id);
    const fonte = man.materiais[id];
    const arquivos = Object.entries(fonte.arquivos).filter(([, arquivo]) => arquivo);
    const texturas = {};
    try {
      const comBitmap = typeof createImageBitmap === 'function';
      const blobs = comBitmap ? await Promise.all(arquivos.map(async ([, arquivo]) => {
        const r = await fetch(base + arquivo);
        if (!r.ok) throw new Error(arquivo + ' ' + r.status);
        return r.blob();
      })) : [];
      for (const [i, [canal, arquivo]] of arquivos.entries()) {
        if (canal === 'cor' && entradas.every((e) => e.usar_cor === false)) continue;
        await quando();
        let t;
        if (comBitmap) {
          const bitmap = await createImageBitmap(blobs[i], {
            imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none',
          });
          bitmap.src = base + arquivo;
          t = new THREE.Texture(bitmap);
          t.flipY = false;
          t.needsUpdate = true;
        } else t = await tl.loadAsync(base + arquivo);
        texturas[canal] = t;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        t.colorSpace = canal === 'cor' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        t.anisotropy = entradas.some((e) => e.anisotropia) ? aniso : 1;
        // O veio da imagem do laminado corre em U; gira para a altura das portas.
        if (entradas.some((e) => e.nome === 'mdf')) t.rotation = Math.PI / 2;
        // No Three r160, canal 0 faz o AO usar o mesmo UV dos demais mapas.
        t.channel = 0;
        await quando();
        renderer.initTexture(t);
      }
    } catch {
      for (const t of Object.values(texturas)) {
        t.dispose();
        t.image?.close?.();
      }
      falhas.push(id);
      progresso(mapas, falhas);
      continue;
    }
    await quando();
    raiz.updateWorldMatrix(true, true);
    for (const e of entradas) {
      for (const o of e.malhas) uvEmMetros(THREE, o, e.metros, e.nome === 'telha', e.uv_mundo);
      malhasUV += e.malhas.length;
      for (const mat of e.mats) {
        for (const [canal, prop] of Object.entries(CANAIS)) {
          if (canal === 'cor' && e.usar_cor === false) continue;
          mat[prop] = texturas[canal] || null;
        }
        if (mat.map) acabamentoMapa(THREE, mat, e, fonte.ganho);
        mat.normalScale.set(e.relevo, e.relevo);
        mat.aoMapIntensity = e.ao_intensidade ?? 0.45;
        mat.needsUpdate = true;
      }
      mapas[e.nome] = { origem: id, metros: e.metros, cor: !!texturas.cor && e.usar_cor !== false,
        relevo: !!texturas.normal, rugosidade: !!texturas.rug, ao: !!texturas.ao, malhas: e.malhas.length };
    }
    progresso(mapas, falhas);
    pedir();
  }

  // Mantem o reflexo leve da R03. Ele carrega independentemente dos mapas e e opcional.
  const forcaReflexo = new Map([
    [mats.vidro, 1.9], [mats.granito, 1.5], [mats.caixa, 0.55], [mats.ceramica_parede, 0.75],
    [matsMoveis.granito, 4.4], [matsMoveis.louca, 1.3], [matsMoveis.louca_fundo, 1.3],
    [matsMoveis.inox, 2.7], [matsMoveis.cromado, 4],
  ]);
  const comReflexo = new Set();
  const reflexo = (k) => {
    for (const m of comReflexo) m.envMapIntensity = k * (forcaReflexo.get(m) ?? 1);
    pedir();
  };
  if (Object.keys(mapas).length && man.ambiente) {
    try {
      const { RGBELoader } = await import('three/addons/loaders/RGBELoader.js');
      await quando();
      const ceu = await new RGBELoader().loadAsync(base + man.ambiente.arquivo);
      await quando();
      ceu.mapping = THREE.EquirectangularReflectionMapping;
      const pm = new THREE.PMREMGenerator(renderer);
      const ambiente = pm.fromEquirectangular(ceu).texture;
      ceu.dispose();
      pm.dispose();
      scene.traverse((o) => {
        if (o.isMesh && o.material.isMeshStandardMaterial && (o.material.roughness <= RUGOSIDADE_REFLEXO || forcaReflexo.has(o.material))) {
          comReflexo.add(o.material);
        }
      });
      comReflexo.add(mats.vidro);
      for (const m of comReflexo) { m.envMap = ambiente; m.needsUpdate = true; }
      reflexo(intensidadeReflexo());
    } catch {
      falhas.push('ambiente');
    }
  }
  return { mapas, falhas, malhas_uv: malhasUV, reflexo, reflexo_dia: REFLEXO_DIA, com_reflexo: comReflexo.size };
}
