// R03: texturas CC0 de tex/ (ver tex/LICENCAS.txt). Entram depois da primeira tela; enquanto nao chegam, ou se
// falharem, vale a cor chapada do material. A cor continua vindo do material: os mapas de cor sao cinza neutro e o
// "ganho" do manifesto devolve a media deles a 1, entao a cor media da superficie e o hex do acabamento.

// entrada do manifesto -> materiais de casa3d.js que a recebem
const ALVOS = { piso: ['piso_porcelanato', 'piso_ceramica'], telha: ['telha'], reboco: ['parede', 'muro', 'fachada_faixa'], calcada: ['calcada'], madeira: ['madeira'] };
export const REFLEXO_DIA = 0.12; // peso do ceu no reflexo dos materiais (baixo: nao muda a cor do acabamento)
// o ceu so entra nos materiais lisos (porcelanato, granito, louca, metal): em reboco e tecido nao aparece e custa caro
// por pixel (medido: quadro ~3x mais lento no interior com o ceu em tudo)
export const RUGOSIDADE_REFLEXO = 0.5;

/** UV em metros, num so lugar: projecao plana pelo eixo dominante da normal; 1 unidade de UV = `metros` de obra. */
export function uvEmMetros(THREE, geo, metros) {
  const pos = geo.getAttribute('position'), nor = geo.getAttribute('normal');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i)), az = Math.abs(nor.getZ(i));
    let u = pos.getX(i), v = pos.getZ(i);          // face voltada para y: (x, altura)
    if (az >= ax && az >= ay) v = pos.getY(i);      // piso/teto: (x, y)
    else if (ax >= ay) u = pos.getY(i);             // face voltada para x: (y, altura)
    uv[i * 2] = u / metros;
    uv[i * 2 + 1] = v / metros;
  }
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
}

function comGanho(mat, g) {
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>\n#ifdef USE_MAP\n\tdiffuseColor.rgb *= ${g.toFixed(4)};\n#endif`);
  };
  mat.customProgramCacheKey = () => 'ganho' + g;
}

export async function carregarTexturas({ THREE, renderer, scene, camera, raiz, mats, corTelha, telhaUV, pedir, quando, base = 'tex/' }) {
  const resp = await fetch(base + 'texturas.json');
  if (!resp.ok) throw new Error('manifesto ' + resp.status);
  const man = await resp.json();
  const { RGBELoader } = await import('three/addons/loaders/RGBELoader.js');
  const tl = new THREE.TextureLoader();
  const aniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const abrir = async (arq, cor, rep) => {
    const t = await tl.loadAsync(base + arq);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = cor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = aniso;
    if (rep) t.repeat.set(...rep);
    return t;
  };
  // baixa tudo antes de tocar em qualquer material: ou entra o conjunto inteiro, ou fica a cor chapada
  const prontos = {};
  await Promise.all(Object.entries(man.materiais).map(async ([nome, m]) => {
    const rep = nome === 'telha' ? telhaUV.map((q) => q / m.metros) : null; // a telha ja tem UV proprio (ao longo da agua)
    prontos[nome] = { mapa: m.mapa ? await abrir(m.mapa, true, rep) : null, normal: m.normal ? await abrir(m.normal, false, rep) : null };
  }));
  const ceu = await new RGBELoader().loadAsync(base + man.ambiente.arquivo);
  if (quando) await quando(); // trocar os materiais trava alguns quadros: quem chama escolhe a hora (camera parada)

  const metrosDe = new Map(), mapas = {};
  for (const [nome, m] of Object.entries(man.materiais)) {
    for (const alvo of ALVOS[nome] || []) {
      const mat = mats[alvo], t = prontos[nome];
      if (t.mapa) {
        if (alvo === 'telha') mat.color.set(corTelha); // a cor saia do desenho antigo da telha; agora sai do material
        mat.map = t.mapa;
        comGanho(mat, m.ganho);
      }
      if (t.normal) { mat.normalMap = t.normal; mat.normalScale.set(m.relevo, m.relevo); }
      mat.needsUpdate = true;
      if (alvo !== 'telha') metrosDe.set(mat, m.metros);
      mapas[alvo] = { cor: !!t.mapa, relevo: !!t.normal, metros: m.metros, origem: m.origem };
    }
  }
  const feitas = new Set();
  raiz.traverse((o) => {
    if (!o.isMesh || !metrosDe.has(o.material) || feitas.has(o.geometry)) return;
    uvEmMetros(THREE, o.geometry, metrosDe.get(o.material));
    feitas.add(o.geometry);
  });

  ceu.mapping = THREE.EquirectangularReflectionMapping;
  const pm = new THREE.PMREMGenerator(renderer);
  const ambiente = pm.fromEquirectangular(ceu).texture;
  ceu.dispose();
  pm.dispose();
  const comReflexo = new Set();
  scene.traverse((o) => { if (o.isMesh && o.material.isMeshStandardMaterial && o.material.roughness <= RUGOSIDADE_REFLEXO) comReflexo.add(o.material); });
  for (const m of comReflexo) { m.envMap = ambiente; m.needsUpdate = true; }
  const reflexo = (k) => { for (const m of comReflexo) m.envMapIntensity = k; pedir(); };
  reflexo(REFLEXO_DIA);
  renderer.compile(scene, camera); // todos os programas de uma vez, agora, e nao um a cada ambiente novo que aparece
  return { mapas, malhas_uv: feitas.size, reflexo, reflexo_dia: REFLEXO_DIA, com_reflexo: comReflexo.size };
}
