import * as THREE from 'three';
import {
  BlendFunction, BloomEffect, EffectComposer, EffectPass, RenderPass, ShaderPass,
  SMAAEffect, SMAAPreset,
} from '../../vendor/postprocessing/index.js';
import { N8AOPostPass } from '../../vendor/n8ao/N8AO.js';

const EXPOSICAO = 1.05;
const COTA_MIN_CORTE = 2.20; // Acima dos peitoris e abaixo do menor corte da cobertura REV01.
const RAIO_CONTATO = 0.13;
const donasDoRenderer = new WeakSet();

const sombraInerte = () => {};
const marcarVisual = (malha, nome, superficie) => {
  malha.name = nome;
  malha.userData = { superficie, colisao: false };
  malha.raycast = sombraInerte;
};

function criarSaida() {
  return new ShaderPass(new THREE.ShaderMaterial({
    uniforms: {
      inputBuffer: { value: null },
      toneMappingExposure: { value: EXPOSICAO },
      noite: { value: false },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = position.xy * 0.5 + 0.5;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      #include <common>
      #include <tonemapping_pars_fragment>
      varying vec2 vUv;
      uniform sampler2D inputBuffer;
      uniform bool noite;
      void main() {
        vec4 hdr = texture2D(inputBuffer, vUv);
        vec3 cor = ACESFilmicToneMapping(hdr.rgb);
        // O pé do ACES comprime os pretos do portão. Recupere só as sombras
        // noturnas a partir do HDR, com ganho que desaparece nos meios-tons.
        if (noite) {
          float luma = dot(hdr.rgb, vec3(0.2126, 0.7152, 0.0722));
          cor += hdr.rgb * (2.2 * exp2(-luma / 0.012));
        }
        gl_FragColor = vec4(cor, hdr.a);
        #include <colorspace_fragment>
        // Ruído monocromático abaixo de um nível de 8 bits, só na saída final.
        gl_FragColor.rgb += (rand(gl_FragCoord.xy) - 0.5) / 255.0;
      }
    `,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  }));
}

function criarMaterialContato() {
  return new THREE.ShaderMaterial({
    transparent: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.DstColorFactor,
    blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    depthWrite: false,
    toneMapped: false,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      void main() {
        float r = length(2.0 * vUv - 1.0);
        float contato = 1.0 - smoothstep(0.15, 1.0, r);
        gl_FragColor = vec4(vec3(1.0 - 0.23 * contato), 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

function malhasDe(objetos) {
  const malhas = new Set();
  for (const objeto of objetos) objeto.traverse(o => {
    if (o.isMesh && o.userData.colisao !== false) malhas.add(o);
  });
  return malhas;
}

function raizDoSitio(objeto, scene) {
  let raiz = objeto;
  while (raiz.parent && raiz.parent !== scene) raiz = raiz.parent;
  return raiz !== objeto && raiz.parent === scene ? raiz : null;
}

function geometriaPoche(parede, raiz) {
  const { geometry } = parede;
  const p = geometry.getAttribute('position');
  if (!p) return null;
  parede.updateWorldMatrix(true, false);
  const paraSitio = new THREE.Matrix4().copy(raiz.matrixWorld).invert().multiply(parede.matrixWorld);
  const local = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const sitio = local.map(() => new THREE.Vector3());
  const u = new THREE.Vector3(), v = new THREE.Vector3();
  const vertices = [];
  const idx = geometry.index;
  for (let i = 0; i + 2 < (idx?.count ?? p.count); i += 3) {
    for (let j = 0; j < 3; j++) {
      local[j].fromBufferAttribute(p, idx ? idx.getX(i + j) : i + j);
      sitio[j].copy(local[j]).applyMatrix4(paraSitio);
    }
    if (sitio.some(pt => pt.z < COTA_MIN_CORTE)) continue;
    u.subVectors(sitio[1], sitio[0]);
    v.subVectors(sitio[2], sitio[0]);
    if (u.cross(v).normalize().z < 0.55) continue;
    for (const pt of local) vertices.push(pt.x, pt.y, pt.z);
  }
  if (!vertices.length) return null;
  const cap = new THREE.BufferGeometry();
  cap.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  return cap;
}

function liberarTexturasSmaa(efeito) {
  efeito?.weightsMaterial.searchTexture?.dispose();
  efeito?.weightsMaterial.areaTexture?.dispose();
}

function liberarCadeia({ composer, ao, efeitoSmaa }) {
  // O dispose raso de Pass não alcança os triângulos próprios do N8AO.
  ao?.setDepthTexture(null);
  ao?.depthDownsampleQuad?.dispose();
  ao?.effectShaderQuad?.dispose();
  ao?.poissonBlurQuad?.dispose();
  ao?.effectCompositerQuad?.dispose();
  ao?.copyQuad?.dispose();
  ao?.accumulationQuad?.dispose();
  liberarTexturasSmaa(efeitoSmaa);
  composer.dispose();
}

function ajustarMapa(sol, tamanho) {
  const sombra = sol.shadow;
  if (sombra.mapSize.x !== tamanho.x || sombra.mapSize.y !== tamanho.y) {
    sombra.mapSize.copy(tamanho);
    sombra.map?.dispose();
    sombra.map = null;
  }
  sombra.needsUpdate = true;
}

export function criarPosArchviz({ renderer, scene, camera, ambiente, qualidade = 'alta' }) {
  if (donasDoRenderer.has(renderer)) throw new Error('WS2 já está ativa neste renderer');
  const anterior = {
    toneMapping: renderer.toneMapping,
    exposicao: renderer.toneMappingExposure,
    dpr: renderer.getPixelRatio(),
    sombras: renderer.shadowMap.enabled,
    tipoSombra: renderer.shadowMap.type,
    ambiente: scene.environment,
  };
  const ambienteWS3 = ambiente?.env;
  const estado = { qualidade, interagindo: false, noite: false, telhado: true };
  const tamanho = renderer.getSize(new THREE.Vector2());
  const podeCompor = renderer.capabilities.isWebGL2 && renderer.extensions.has('EXT_color_buffer_float');
  const amostras = renderer.capabilities.maxSamples ?? 0;
  const sombras = new Map();
  const contatos = new Map();
  const tampas = new Map();
  const geoContato = new THREE.PlaneGeometry(1, 1);
  const matContato = criarMaterialContato();
  const matPoche = new THREE.MeshBasicMaterial({
    color: 0x2b303a, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  });
  const medidas = new THREE.Box3();
  const matrizSitio = new THREE.Matrix4();
  const mapa = new THREE.Vector2();
  let cadeia, encerrada = false;

  function mudarFiltroSombras(enabled, tipo) {
    if (renderer.shadowMap.enabled === enabled && renderer.shadowMap.type === tipo) return;
    renderer.shadowMap.enabled = enabled;
    renderer.shadowMap.type = tipo;
    // r160 inclui o filtro na chave do programa e não invalida o cache ao trocar o filtro.
    const materiais = new Set();
    scene.traverse(o => {
      if (!o.receiveShadow || !o.material) return;
      for (const mat of [].concat(o.material)) materiais.add(mat);
    });
    for (const mat of materiais) mat.needsUpdate = true;
  }

  function configurarSombras() {
    const lado = estado.qualidade === 'leve' ? 2048 : 4096;
    mapa.setScalar(Math.min(lado, renderer.capabilities.maxTextureSize));
    scene.traverse(sol => {
      if (!sol.isDirectionalLight || !sol.castShadow) return;
      const { shadow } = sol;
      if (!sombras.has(sol)) sombras.set(sol, {
        tamanho: shadow.mapSize.clone(), bias: shadow.bias, normalBias: shadow.normalBias,
      });
      shadow.bias = -0.0002;
      shadow.normalBias = 0.02;
      ajustarMapa(sol, mapa);
    });
    renderer.shadowMap.needsUpdate = true;
  }

  function ajustarCadeia() {
    if (!cadeia) return;
    const alta = estado.qualidade !== 'leve';
    const { composer, bloom, smaa, saida } = cadeia;
    const msaa = alta ? Math.min(4, amostras) : 0;
    if (composer.multisampling !== msaa) composer.multisampling = msaa;
    bloom.enabled = alta && estado.noite;
    saida.fullscreenMaterial.uniforms.noite.value = estado.noite;
    saida.renderToScreen = !smaa.enabled;
    smaa.renderToScreen = smaa.enabled;
  }

  function montarCadeia() {
    const autoClear = renderer.autoClear;
    const composer = new EffectComposer(renderer, {
      frameBufferType: THREE.HalfFloatType,
      multisampling: estado.qualidade === 'leve' ? 0 : Math.min(4, amostras),
    });
    let ao, efeitoSmaa;
    try {
      composer.addPass(new RenderPass(scene, camera));
      ao = new N8AOPostPass(scene, camera);
      // O alvo intermediário do N8AO é 8-bit por padrão. Preserve HDR para bloom e ACES.
      ao.outputTargetInternal.texture.type = THREE.HalfFloatType;
      composer.addPass(ao);
      Object.assign(ao.configuration, {
        // Alcance em metros. Os apoios dos móveis têm sombra de contato própria.
        aoRadius: 0.11, distanceFalloff: 0.75, intensity: 1.0, aoSamples: 24,
        denoiseSamples: 12, denoiseRadius: 5,
        halfRes: true, depthAwareUpsampling: true, gammaCorrection: false,
        color: new THREE.Color().setScalar(0.95),
        // O vidro sem escrita de profundidade preserva o depth do objeto atrás.
        transparencyAware: false,
      });
      // Em meia resolução, o N8AO inicializa o AO do céu com zero quando depth == 1.
      // Trate a ausência de geometria como não ocluída, inclusive quando a névoa é fraca.
      const composicaoAO = ao.effectCompositerQuad.material;
      composicaoAO.fragmentShader = composicaoAO.fragmentShader.replace(
        'float finalAo = pow(texel.r, intensity);',
        'float finalAo = depth == 1.0 ? 1.0 : pow(texel.r, intensity);',
      );
      ao.autoDetectTransparency = false;
      const bloom = new EffectPass(camera, new BloomEffect({
        blendFunction: BlendFunction.ADD, mipmapBlur: true, levels: 5,
        intensity: 0.18, radius: 0.4, luminanceThreshold: 0.92,
      }));
      composer.addPass(bloom);
      const saida = criarSaida();
      composer.addPass(saida);
      efeitoSmaa = new SMAAEffect({ preset: SMAAPreset.HIGH });
      const smaa = new EffectPass(camera, efeitoSmaa);
      smaa.enabled = false;
      efeitoSmaa.addEventListener('load', function pronto() {
        efeitoSmaa.removeEventListener('load', pronto);
        if (cadeia?.efeitoSmaa !== efeitoSmaa) liberarTexturasSmaa(efeitoSmaa);
        else {
          smaa.enabled = true;
          renderer.domElement.dispatchEvent(new Event('archviz-ws2-pronto'));
        }
      });
      composer.addPass(smaa);
      cadeia = { composer, ao, bloom, saida, smaa, efeitoSmaa };
    } catch (erro) {
      liberarCadeia({ composer, ao, efeitoSmaa });
      throw erro;
    } finally {
      renderer.autoClear = autoClear;
    }
  }

  function atualizarContato(apoio, { raiz, plano }) {
    plano.visible = apoio.userData.apoio === true;
    for (let o = apoio; o !== raiz && plano.visible; o = o.parent) {
      plano.visible = !!o?.visible && o.parent !== null;
    }
    if (!plano.visible) return;
    apoio.updateWorldMatrix(true, false);
    matrizSitio.copy(raiz.matrixWorld).invert().multiply(apoio.matrixWorld);
    medidas.copy(apoio.geometry.boundingBox).applyMatrix4(matrizSitio);
    plano.position.set((medidas.min.x + medidas.max.x) / 2, (medidas.min.y + medidas.max.y) / 2,
      medidas.min.z + 0.004);
    plano.scale.set(medidas.max.x - medidas.min.x + 2 * RAIO_CONTATO,
      medidas.max.y - medidas.min.y + 2 * RAIO_CONTATO, 1);
  }

  function atualizar(novo = {}) {
    const mudouPerfil = novo.qualidade && novo.qualidade !== estado.qualidade;
    Object.assign(estado, novo);
    if (mudouPerfil) {
      renderer.setPixelRatio(estado.qualidade === 'leve' ? 1 : anterior.dpr);
      cadeia?.composer.setSize(tamanho.x, tamanho.y, false);
      configurarSombras();
    }
    for (const cap of tampas.values()) cap.visible = !estado.telhado;
    ajustarCadeia();
  }

  function liberarComposicao() {
    const anterior = cadeia;
    cadeia = null;
    if (anterior) liberarCadeia(anterior);
  }

  function descartar() {
    if (encerrada) return;
    encerrada = true;
    liberarComposicao();
    for (const { plano } of contatos.values()) plano.removeFromParent();
    for (const cap of tampas.values()) {
      cap.removeFromParent();
      cap.geometry.dispose();
    }
    contatos.clear();
    tampas.clear();
    geoContato.dispose();
    matContato.dispose();
    matPoche.dispose();
    for (const [sol, inicial] of sombras) {
      ajustarMapa(sol, inicial.tamanho);
      sol.shadow.bias = inicial.bias;
      sol.shadow.normalBias = inicial.normalBias;
    }
    if (renderer.getPixelRatio() !== anterior.dpr) renderer.setPixelRatio(anterior.dpr);
    renderer.toneMapping = anterior.toneMapping;
    renderer.toneMappingExposure = anterior.exposicao;
    mudarFiltroSombras(anterior.sombras, anterior.tipoSombra);
    renderer.shadowMap.needsUpdate = true;
    if (ambienteWS3 && scene.environment === ambienteWS3) scene.environment = anterior.ambiente;
    donasDoRenderer.delete(renderer);
  }

  try {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = EXPOSICAO;
    mudarFiltroSombras(true, THREE.PCFSoftShadowMap);
    if (estado.qualidade === 'leve') renderer.setPixelRatio(1);
    if (ambienteWS3) scene.environment = ambienteWS3;
    configurarSombras();
    donasDoRenderer.add(renderer);
  } catch (erro) {
    descartar();
    throw erro;
  }

  return {
    disponivel: podeCompor,
    configuracao() {
      return {
        perfil: estado.qualidade,
        dpr: renderer.getPixelRatio(),
        msaa: cadeia?.composer.multisampling ?? 0,
        smaa: cadeia?.smaa.enabled ?? false,
        bloom: cadeia?.bloom.enabled ?? false,
      };
    },
    adicionar(apoios) {
      if (encerrada) return;
      for (const apoio of malhasDe(apoios)) {
        if (apoio.userData.apoio !== true || contatos.has(apoio)) continue;
        const raiz = raizDoSitio(apoio, scene);
        if (!raiz) continue;
        if (!apoio.geometry.boundingBox) apoio.geometry.computeBoundingBox();
        if (apoio.geometry.boundingBox.isEmpty()) continue;
        const plano = new THREE.Mesh(geoContato, matContato);
        marcarVisual(plano, 'contato_ws2', 'concreto');
        plano.renderOrder = -10;
        raiz.add(plano);
        contatos.set(apoio, { raiz, plano });
        atualizarContato(apoio, contatos.get(apoio));
      }
    },
    criarPoche(paredes) {
      if (encerrada) return;
      for (const parede of malhasDe(paredes)) {
        if (tampas.has(parede)) continue;
        const raiz = raizDoSitio(parede, scene);
        if (!raiz) continue;
        const geometria = geometriaPoche(parede, raiz);
        if (!geometria) continue;
        const cap = new THREE.Mesh(geometria, matPoche);
        marcarVisual(cap, 'poche_ws2', 'reboco');
        cap.visible = !estado.telhado;
        parede.add(cap);
        tampas.set(parede, cap);
      }
    },
    atualizar(novo) {
      if (!encerrada) atualizar(novo);
    },
    redimensionar(w, h) {
      if (encerrada || !(w > 0 && h > 0)) return;
      tamanho.set(w, h);
      renderer.setSize(w, h, false);
      cadeia?.composer.setSize(w, h, false);
    },
    render() {
      if (encerrada) return false;
      for (const [apoio, entrada] of contatos) atualizarContato(apoio, entrada);
      if (estado.interagindo || !podeCompor) {
        renderer.setRenderTarget(null);
        renderer.render(scene, camera);
        return false;
      }
      if (!cadeia) montarCadeia();
      ajustarCadeia();
      const autoClear = renderer.autoClear;
      const xr = renderer.xr.enabled;
      const toneMapping = renderer.toneMapping;
      try {
        renderer.autoClear = false;
        renderer.toneMapping = THREE.NoToneMapping;
        cadeia.composer.render();
      } finally {
        renderer.autoClear = autoClear;
        renderer.xr.enabled = xr;
        renderer.toneMapping = toneMapping;
        renderer.setRenderTarget(null);
      }
      return true;
    },
    liberarComposicao,
    descartar,
  };
}

