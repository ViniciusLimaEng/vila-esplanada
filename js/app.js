import { desenharPlanta, ativarZoom, minimapa, fmtArea, rotulo, legendaPisos } from './planta.js';
import { montarParadas, iniciarTour } from './tour.js';
import { posicaoSol } from './sol.js';
import { criarCaminhada } from './caminhar.js';
import { criarNoite } from './noite.js';
import { luzDia, luzNoite, luzNoturnaLocal } from './luz-r04.js';
import { carregarSAO, criarPos, vigiarQuadros } from './pos-r04.js';
import { PALETAS, criarAcabamentos } from './paletas.js';
import { baixarArquivosPacote, montarBaixarDepois, pacoteCompleto } from './archviz/ws5_rede.js';
import { manifestoCompleto } from './archviz/ws5_manifesto.js';

const CASAS = [
  { lote: '03', rotulo: 'Casa 1', sub: 'Lote 03', chave: '1' },
  { lote: '03A', rotulo: 'Casa 2', sub: 'Lote 03A', chave: '2' },
];
const $ = (id) => document.getElementById(id);
const consulta = new URLSearchParams(location.search);
const HDR_PACOTE = 'tex/ceu_r04_2k.hdr';
const REFLEXO_NOITE = 0.02; // a noite o ceu quase nao reflete nos materiais lisos
const estado = {
  casa: 'ambas', lote: 'ambas', aba: '3d', modo: 'arquitetura',
  camadas: { cobertura: false, hidro: false, estrutural: false, eletrico: false },
  telhado: true, noite: false, data: '09-23', hora: 10, tem3d: false, tour: null, andar: null,
};
const app = (window.__app = { estado, tourNomes: [], renderizou: false, tem3d: false, grupos: {} });
let dados = [];
let acabamentos = null;
let parametros = null;
let hud, camadas, zoomPlanta, liberarFichaLeve;
let ws6, planta, navegacaoPlanta, restaurarTour;
let v3 = null; // { THREE, renderer, scene, camera, controls, casas3d, pedir }

const selecionadas = () => dados.filter((c) => estado.casa === 'ambas' || c.chave === estado.casa);

// ------------------------------------------------------------------ planta
const retrato = window.matchMedia('(max-width: 600px) and (orientation: portrait)');
function redesenhar() {
  const opcoes = { rodar: retrato.matches, acabamentos };
  if (planta) planta.desenhar(selecionadas(), opcoes);
  else desenharPlanta($('svgPlanta'), selecionadas(), opcoes);
  legendaPisos($('legendaPlanta'), $('svgPlanta'));
}

async function carregarWs6() {
  const [tour, caminhar, planta] = await Promise.all([
    import('./archviz/ws6_tour.js'),
    import('./archviz/ws6_caminhar.js'),
    import('./archviz/ws6_planta.js'),
  ]);
  return { ...tour, ...caminhar, ...planta };
}

function ligarWs6(modulos) {
  pararTour();
  pararCaminhar();
  const legendaDestino = document.createElement('div');
  legendaDestino.id = 'ws6-destino-3d';
  legendaDestino.className = 'tour';
  legendaDestino.setAttribute('role', 'status');
  legendaDestino.hidden = true;
  $('tourBox').before(legendaDestino);
  navegacaoPlanta = modulos.criarNavegacaoPlanta({
    aoDestino: (destino) => {
      legendaDestino.hidden = !destino;
      legendaDestino.textContent = destino ? `${rotulo(destino.ambiente)} · Lote ${destino.lote}` : '';
    },
    casas: dados, camera: v3?.camera, controls: v3?.controls, tem3D: () => app.tem3d,
    pararVisita: () => { pararTour(); pararCaminhar(); },
    escolherCasa: (lote) => escolherCasa(dados.find((c) => c.lote === lote).chave),
    mostrar3D: () => mostrarAba('3d'),
    nivel: criarLeitorDePiso(),
    renderizar: v3?.pedir, ajustarCampo,
  });
  planta = modulos.montarPlantaArchviz($('svgPlanta'), navegacaoPlanta);
  ws6 = modulos;
  redesenhar();
  app.archviz.ws6 = true;
}

window.addEventListener('pagehide', (evento) => {
  if (evento.persisted || !ws6) return;
  navegacaoPlanta.parar();
  planta.descartar();
  pararTour();
  pararCaminhar();
});

// ------------------------------------------------------------------ abas e selecao
function mostrarAba(aba) {
  navegacaoPlanta?.parar();
  if (aba !== '3d') { pararTour(); pararCaminhar(); }
  if (hud && !estado.tem3d) aba = 'planta';
  estado.aba = aba;
  document.body.dataset.aba = aba;
  $('vista3d').hidden = aba !== '3d';
  $('vistaPlanta').hidden = aba !== 'planta';
  for (const b of document.querySelectorAll('.abas button')) b.setAttribute('aria-selected', String(b.dataset.aba === aba));
  if (aba === '3d' && v3) { ajustarTamanho(); v3.pedir(); }
  hud?.atualizar();
}

function escolherCasa(chave) {
  navegacaoPlanta?.parar();
  estado.casa = chave;
  estado.lote = CASAS.find(c => c.chave === chave)?.lote ?? 'ambas';
  for (const b of document.querySelectorAll('#selCasa button')) {
    const on = b.dataset.casa === chave;
    b.classList.toggle('ativo', on);
    b.setAttribute('aria-pressed', String(on));
  }
  pararTour();
  pararCaminhar();
  redesenhar();
  if (v3) { aplicarVisibilidade(); enquadrar(); }
  hud?.atualizar();
}

// ------------------------------------------------------------------ 3D
function webglDisponivel() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}

function semWebgl(motivo) {
  app.tem3d = estado.tem3d = false;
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
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // R03: curva suave so nos claros (o que estourava em branco ganha gradacao); abaixo de 0,8 a cor sai identica
  const TOM = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
  if (THREE.ShaderChunk.tonemapping_pars_fragment.includes(TOM)) {
    THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(TOM,
      'vec3 CustomToneMapping( vec3 color ) { return min( color, vec3( 0.8 ) ) + 0.2 * ( 1.0 - exp( - max( color - 0.8, 0.0 ) / 0.2 ) ); }');
    renderer.toneMapping = THREE.CustomToneMapping;
  }
  app.tom = renderer.toneMapping === THREE.CustomToneMapping ? 'suave' : 'nenhum';
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xdde7f0);
  const hemi = new THREE.HemisphereLight(0xeaf2ff, 0xc9bfa9, 1.55); // R03: ceu levemente frio, rebatida do chao quente
  scene.add(hemi);
  const sol = new THREE.DirectionalLight(0xffffff, 1.1);
  sol.castShadow = true;
  sol.shadow.mapSize.set(2048, 2048);
  Object.assign(sol.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 120 });
  sol.shadow.bias = -0.0003;
  sol.shadow.normalBias = 0.03;
  sol.shadow.radius = 5.5;
  sol.target.position.set(...S(11.25, 0, 0));
  scene.add(sol, sol.target);
  const camera = new THREE.PerspectiveCamera(CAMPO, 1, 0.1, 200);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = false;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.minDistance = 2;
  controls.maxDistance = 55;
  controls.cursor.set(...S(15.5, 0, 0));
  controls.maxTargetRadius = 19;

  const raiz = new THREE.Group();
  raiz.rotation.x = -Math.PI / 2; // sitio (z para cima) -> three (y para cima), sem espelhar
  scene.add(raiz);
  const lista = dados.map((c) => c.dados);
  const roofZ = c3.criarRoofZ(lista);
  const xCorpo = Math.max(...lista.map((d) => Math.max(...d.cobertura.aguas.map((a) => Math.max(...a.poligono_3d.map((p) => p[0]))))));
  // fim do corpo fechado na divisa = maior x das paredes de divisa com ambiente fechado; usa o fim do paredao
  const xCorpoDivisa = Math.max(...lista.map((d) => d.cobertura.paredao.x1));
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
  const mats = c3.materiais();
  raiz.traverse((o) => {
    if (!o.isMesh) return;
    const vidro = o.material === mats.vidro;
    o.receiveShadow = !vidro;
    o.castShadow = !vidro && !['lote', 'calcada', 'rua'].includes(o.name);
    if (o.castShadow) nSombra++;
  });

  let precisa = true;
  const pedir = () => { precisa = true; };
  controls.addEventListener('change', pedir);
  v3 = { THREE, renderer, scene, camera, controls, casas3d, c3, pedir, raiz, divisa, enquadrarCaixa: (...a) => app.enquadrarCaixa(...a) };
  const vigia = vigiarQuadros();
  const diagnostico = app.pos = { ativo: false, motivo: null, modo: null, media_ms: 0, quadros: 0 };
  const avisoComposicao = document.createElement('p');
  avisoComposicao.id = 'avisoComposicao';
  avisoComposicao.className = 'aviso-composicao';
  avisoComposicao.setAttribute('role', 'status');
  avisoComposicao.textContent = 'Composição indisponível neste dispositivo.';
  avisoComposicao.hidden = true;
  canvas.after(avisoComposicao);
  let pos = null, ws2 = null, iniciandoPos = false, fimPos = null;
  let falhouWs2 = false, ws2Transferido = false, encerrado = false, gesto = false;
  const suportaComposicao = () => renderer.capabilities.isWebGL2 &&
    renderer.extensions.has('EXT_color_buffer_float');
  const perfilPos = () => innerWidth <= 900 || matchMedia('(pointer:coarse)').matches ? 'leve' : 'alta';
  let posPedido = consulta.get('pos') !== '0';
  if (!posPedido) diagnostico.motivo = 'manual';
  let paletaMudando = () => false;
  const ocupado = () => estado.tour ? 'tour' : estado.andar ? 'caminhada'
    : estado.aba !== '3d' ? 'planta' : paletaMudando() ? 'paleta' : null;
  const motivoPausa = () => ocupado() || (gesto ? 'gesto' : null)
    || (app.texturas?.estado === 'carregando' ? 'upload' : null);
  const querWs2 = () => app.archviz?.ws1 && ws2Transferido && !falhouWs2;
  const registrarApoiosPos = (grupo) => {
    if (!ws2) return;
    ws2.adicionar([grupo]);
    pedir();
  };
  // O carregador de um GLB tardio chama isto após anexá-lo ao grupo do lote.
  app.registrarApoiosPos = registrarApoiosPos;
  controls.addEventListener('start', () => { navegacaoPlanta?.parar(); gesto = true; pedir(); });
  controls.addEventListener('end', () => { gesto = false; pedir(); });

  const descartarWs2 = () => {
    canvas.removeEventListener('archviz-ws2-pronto', pedir);
    ws2?.descartar();
    ws2 = null;
  };
  const agendarPos = () => {
    if (iniciandoPos || ws2 || encerrado || motivoPausa()) return;
    if (!querWs2() && (!posPedido || pos)) return;
    iniciandoPos = true;
    setTimeout(async () => {
      try {
        if (encerrado || motivoPausa()) return;
        if (querWs2()) {
          const { criarPosArchviz } = await import('./archviz/ws2_pos.js');
          if (encerrado || motivoPausa() || !querWs2()) return;
          pos?.dispose();
          pos = null;
          vigia.reiniciar();
          ws2 = criarPosArchviz({ renderer, scene, camera, ambiente: app.archviz.ambiente, qualidade: perfilPos() });
          registrarApoiosPos(raiz);
          ws2.criarPoche(Object.values(casas3d).flatMap(casa =>
            casa.getObjectByName('paredes').children.filter(o =>
              ['parede', 'parede_interna', 'ceramica_parede'].includes(o.name))));
          canvas.addEventListener('archviz-ws2-pronto', pedir);
          diagnostico.modo = 'n8ao';
          definirHemiWs2();
          ajustarTamanho();
        } else {
          if (!posPedido || !suportaComposicao()) {
            if (posPedido) {
              fimPos = 'indisponivel';
              posPedido = false;
            }
            return;
          }
          const SAOPass = await carregarSAO();
          if (encerrado || motivoPausa() || !posPedido || querWs2()) return;
          pos = criarPos(THREE, renderer, scene, camera, SAOPass);
          diagnostico.modo = pos.modo;
          avisoComposicao.hidden = true;
        }
      } catch {
        if (querWs2()) {
          descartarWs2();
          falhouWs2 = true;
        } else {
          fimPos = 'indisponivel';
          posPedido = false;
        }
      } finally {
        iniciandoPos = false;
        pedir();
      }
    }, 300);
  };
  app.definirPos = (on) => {
    posPedido = !!on;
    fimPos = on ? null : 'manual';
    vigia.reiniciar();
    pedir();
  };
  v3.redimensionarPos = (w, h) => {
    if (!ws2) return false;
    ws2.atualizar({ qualidade: perfilPos() });
    ws2.redimensionar(w, h);
    return true;
  };
  const observadorTamanho = new ResizeObserver(() => {
    const vista = v3.vistaGeral;
    if (estado.aba === '3d' && !estado.tour && !estado.andar && !navegacaoPlanta?.destino &&
        vista?.posicao.equals(camera.position) && vista.alvo.equals(controls.target)) enquadrar();
    else ajustarTamanho();
    hud?.atualizarPontos();
    pedir();
  });
  observadorTamanho.observe($('quadro3d'));
  window.addEventListener('pagehide', (evento) => {
    if (evento.persisted || encerrado) return;
    encerrado = true;
    observadorTamanho.disconnect();
    hud?.descartar();
    hud = undefined;
    camadas?.descartar();
    camadas = undefined;
    mostrarTelhado3D(estado.telhado);
    descartarWs2();
    app.archviz?.ws4?.noite.descartar();
    app.archviz?.ws4?.entorno.descartar();
    scene.fog = null;
    pos?.dispose();
    pos = null;
  });
  const laco = (t) => {
    if (encerrado) return;
    requestAnimationFrame(laco);
    acab?.atualizar();
    agendarPos();
    if (!precisa) { vigia.reiniciar(); return; }
    precisa = false;
    seguirNoite();
    const ws4 = app.archviz?.ws4;
    if (ws4) {
      const qualidade = perfilPos();
      const transicaoLuzes = ws4.noite.atualizar();
      const tourTematico = Boolean(estado.tour?.paradas);
      const transicaoCeu = ws4.entorno.atualizar({
        hora: app.sol.hora, noite: app.noite, qualidade, alturaCamera: camera.position.y,
        camera: tourTematico ? undefined : camera,
        progressoNoite: ws4.noite.info().transicao,
      });
      // O selo do HUD identifica o entorno durante a visita. Os sprites podem carregar
      // sua textura pela primeira vez quando entram no campo do voo.
      if (tourTematico) for (const selo of ws4.selos) selo.visible = false;
      if (transicaoCeu || transicaoLuzes) pedir();
    }
    const pausa = ws2 ? motivoPausa() : ocupado();
    let permitido = posPedido && !pausa && app.texturas?.estado !== 'carregando'
      && (ws2 ? ws2.disponivel : !!pos);
    if (permitido && vigia.amostrar(t)) {
      diagnostico.media_ms = Math.round(vigia.media * 10) / 10;
      fimPos = 'tempo_de_quadro';
      posPedido = permitido = false;
      ws2?.liberarComposicao();
      pos?.dispose();
      pos = null;
    }
    let ativo = false, apresentou = false;
    try {
      if (ws2) {
        ws2.atualizar({ interagindo: !permitido, noite: app.noite, telhado: v3.telhadoVisivel, qualidade: perfilPos() });
        ativo = ws2.render();
        apresentou = true;
        Object.assign(diagnostico, ws2.configuracao());
      } else if (permitido) {
        pos.render();
        ativo = apresentou = true;
      }
    } catch {
      if (ws2) {
        descartarWs2();
        falhouWs2 = true;
        avisoComposicao.hidden = false;
      } else {
        pos?.dispose();
        pos = null;
        fimPos = 'indisponivel';
        posPedido = false;
      }
    }
    if (!apresentou) renderer.render(scene, camera);
    if (ativo) {
      diagnostico.quadros++;
      diagnostico.media_ms = Math.round(vigia.media * 10) / 10;
    } else {
      vigia.reiniciar();
    }
    if (ws2) avisoComposicao.hidden = ws2.disponivel;
    diagnostico.ativo = ativo;
    diagnostico.motivo = ws2 && !ws2.disponivel ? 'indisponivel' : fimPos || (posPedido ? pausa : 'manual');
    atualizarRotulos();
    hud?.atualizarPontos();
    app.renderizou = true;
  };
  // T9: projecao em tela, camera, rotulos sobre pontos 3D, titulo da vista e enquadramento de caixas
  const rotulosAtivos = [];
  const atualizarRotulos = () => {
    const el = $('quadro3d'), w = el.clientWidth, h = el.clientHeight;
    for (const r of rotulosAtivos) {
      const p = projetar(...r.ponto);
      r.el.style.left = `${(p.x * 0.5 + 0.5) * w}px`;
      r.el.style.top = `${(-p.y * 0.5 + 0.5) * h}px`;
      r.el.style.display = p.dentro ? '' : 'none';
      if (p.dentro) {
        const x = (p.x * 0.5 + 0.5) * w;
        const y = (-p.y * 0.5 + 0.5) * h;
        const metade = r.el.offsetWidth / 2;
        if (x < metade + 2 || x > w - metade - 2 || y < r.el.offsetHeight + 2 || y > h - 10) {
          r.el.style.display = 'none';
        }
      }
    }
  };
  const projetar = (x, y, z) => {
    camera.updateMatrixWorld(true);
    const v = raiz.localToWorld(new THREE.Vector3(x, y, z)).project(camera);
    return { x: v.x, y: v.y, dentro: v.z > -1 && v.z < 1 && Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 };
  };
  app.projetar = projetar;
  const projetarPonto = (ponto) => {
    const p = projetar(...ponto);
    const quadro = $('quadro3d').getBoundingClientRect();
    const main = document.querySelector('main').getBoundingClientRect();
    return {
      x: quadro.left - main.left + (p.x + 1) * quadro.width / 2,
      y: quadro.top - main.top + (1 - p.y) * quadro.height / 2,
      oculto: !p.dentro,
    };
  };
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
    navegacaoPlanta?.parar();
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
  // Posicionamento programado: a orbita manual limita a inclinacao abaixo do alvo.
  app.olhar = (pos, alvo) => {
    navegacaoPlanta?.parar();
    camera.position.set(...S(...pos));
    controls.target.set(...S(...alvo));
    camera.lookAt(controls.target);
    pedir();
  };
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
    renderer.shadowMap.needsUpdate = true;
    const p = posicaoSol(mes, dia, hora);
    Object.assign(app.sol, { mes, dia, hora, az: p.az, el: p.el });
    const r = Math.PI / 180, ce = Math.cos(p.el * r);
    const dir = [Math.cos(p.az * r) * ce, -Math.sin(p.az * r) * ce, Math.sin(p.el * r)];
    orientarCeu();
    const alvo = sol.target.position;
    sol.position.set(alvo.x + dir[0] * 60, alvo.y + dir[2] * 60, alvo.z - dir[1] * 60);
    luzDia.value = app.noite ? 0 : Math.max(0, Math.min(1, (p.el + 2) / 20));
    const f = Math.max(0, Math.min(1, p.el / 30)); // 0 = sol no horizonte, 1 = alto
    sol.intensity = p.el <= 0 ? 0 : 0.3 + 0.8 * f;
    hemi.intensity = 0.75 + 0.8 * f;
    sol.color.copy(COR_SOL_POENTE).lerp(COR_SOL_DIA, f);
    scene.background.copy(COR_CEU_POENTE).lerp(COR_CEU_DIA, Math.max(0, Math.min(1, (p.el - 4) / 26)));
    c3.acenderArandelas(casasLista(), p.el < 12);
    if (app.noite) aplicarNoite();
    const hh = Math.floor(hora), mm = Math.round((hora - hh) * 60);
    estado.solInfo = app.noite ? 'Noite · luzes acesas' : `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} · altura ${Math.round(p.el)}° · azimute ${Math.round(p.az)}°`;
    const val = `${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
    Object.assign(estado, { data: val, hora });
    if (hud) hud.atualizar();
    else {
      $('solData').value = val;
      $('solHora').value = String(hora);
      $('solInfo').textContent = estado.solInfo;
    }
    pedir();
  };
  // R03: noite = ceu escuro, sol apagado e os pontos de luz quente das luminarias (noite.js); de dia nada disso existe
  function orientarCeu() {
    // Centro do sol no HDR do WS3: coluna 1229 de 2048 na projeção equiretangular.
    const azimuteHdr = 2 * Math.PI * ((1229.5 / 2048) - 0.5);
    const rad = Math.PI / 180;
    app.archviz?.ws4?.entorno.definirRotacaoCeu(azimuteHdr - app.sol.az * rad, app.sol.el * rad);
  }
  const COR_CEU_NOITE = 0x0a1020, HEMI_NOITE = [0x7f93c2, 0x23252e];
  let HEMI_DIA = [hemi.color.getHex(), hemi.groundColor.getHex()];
  function definirHemiWs2() {
    HEMI_DIA = [0xdbeafe, 0xe7dccb];
    if (!app.noite) {
      hemi.color.set(HEMI_DIA[0]);
      hemi.groundColor.set(HEMI_DIA[1]);
    }
  }
  const noite = criarNoite({ THREE, raiz, casas: dados, casas3d, roofZ });
  const ref = new THREE.Vector3();
  function seguirNoite() { // as luzes acompanham o ponto de interesse: o alvo na orbita/tour, a propria camera ao caminhar
    if (!app.noite) return;
    ref.copy(camera.position.distanceTo(controls.target) > 6 ? controls.target : camera.position);
    noite.seguir([ref.x, -ref.z, ref.y]);
  }
  function aplicarNoite() {
    scene.background.set(COR_CEU_NOITE);
    sol.visible = false;
    sol.intensity = 0;
    hemi.color.set(HEMI_NOITE[0]);
    hemi.groundColor.set(HEMI_NOITE[1]);
    const completo = !!app.archviz?.ws4;
    hemi.intensity = completo ? 0.30 : 0.17;
    c3.acenderArandelas(casasLista(), true, completo ? 3.0 : 1.2);
  }
  app.noite = false;
  app.definirNoite = (on) => {
    app.noite = estado.noite = !!on;
    luzNoite.value = Number(app.noite);
    noite.definir(app.noite);
    app.archviz?.ws4?.noite.definir(app.noite);
    if (!hud) {
      $('solNoite').checked = app.noite;
      $('solData').disabled = $('solHora').disabled = app.noite;
    }
    if (app.texturas && app.texturas.reflexo) app.texturas.reflexo(app.noite ? REFLEXO_NOITE : app.texturas.reflexo_dia);
    if (!app.noite) { sol.visible = true; hemi.color.set(HEMI_DIA[0]); hemi.groundColor.set(HEMI_DIA[1]); }
    app.definirSol(app.sol.mes, app.sol.dia, app.sol.hora);
  };
  app.noiteInfo = () => ({ ...noite.info(), fundo: '#' + scene.background.getHexString(), sol_visivel: sol.visible, hemi: hemi.intensity });
  $('solNoite').addEventListener('change', (e) => app.definirNoite(e.target.checked));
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
  // REV01: a planta e a vista 3D abrem com o acabamento aprovado
  const matsMoveis = c3.materiaisMoveis();
  let acab;
  const obterAcabamentos = () => (acab ??= criarAcabamentos({
    THREE, raiz, mats, matsMoveis, coresFachada: acabamentos.cores_fachada, pedir,
  }));
  paletaMudando = () => !!acab?.mudando;
  const selAcab = $('selAcab');
  for (const p of PALETAS) selAcab.add(new Option(`${p.nome} (${p.proposta ? 'proposta' : 'aprovada'})`, p.id));
  let tNome = 0;
  app.definirAcabamento = (id, ms) => {
    camadas?.suspenderGhost();
    let p;
    try {
      p = obterAcabamentos().definir(id, ms);
    } finally {
      if (camadas) atualizarCamadas();
    }
    if (!p) return null;
    estado.acabamento = p.id;
    if (hud) hud.atualizar();
    else selAcab.value = p.id;
    const el = $('nomeOpcao');
    el.textContent = `Acabamento: ${p.nome}`;
    el.hidden = false;
    clearTimeout(tNome);
    tNome = setTimeout(() => { el.hidden = true; }, 2000); // o nome da opcao fica 2 s na tela
    return p.id;
  };
  app.acabamentoInfo = () => {
    const painel = obterAcabamentos();
    return { ...painel.info(), opcoes: PALETAS.map((p) => ({
      id: p.id, nome: p.nome, proposta: !!p.proposta, cores: painel.coresDaOpcao(p),
    })) };
  };
  selAcab.addEventListener('change', () => app.definirAcabamento(selAcab.value));
  app.definirSol(9, 23, 10);
  obterAcabamentos();
  requestAnimationFrame(laco);
  const qualidadePbr = perfilPos();
  const prepararWs1 = async () => {
    const [{ criarMoveisArchviz, acabarCaixa }, { criarGuarnicoes, criarRodapes }, { criarDecoracao }] =
      await Promise.all([
        import('./archviz/ws1_moveis.js'), import('./archviz/ws1_guarnicoes.js'),
        import('./archviz/ws1_decoracao.js'),
      ]);
    const qualidade = qualidadePbr;
    return Object.values(casas3d).map(casa => {
      const d = casa.userData.dados;
      const moveisAntigos = casa.getObjectByName('moveis');
      const rodapesAntigos = casa.getObjectByName('rodapes');
      const moveis = criarMoveisArchviz(d, { qualidade, base: moveisAntigos });
      moveis.name = 'moveis';
      const rodapes = criarRodapes(d, acabamentos, {
        qualidade, moveis, material: mats.rodape, vaoPassagem: casa.getObjectByName('porta_passagem')?.userData,
      });
      const guarnicoes = criarGuarnicoes(d, { qualidade });
      const caixa = casa.getObjectByName('caixa_dagua');
      return {
        removerAntigos: () => casa.remove(moveisAntigos, rodapesAntigos),
        instalar: (ambiente) => {
          const decoracao = criarDecoracao(d, { qualidade, moveis, ambiente });
          casa.add(moveis, rodapes, guarnicoes, decoracao);
          registrarApoiosPos(casa);
          acabarCaixa(caixa, { qualidade });
        },
      };
    });
  };
  const instalarWs1 = (casas) => {
    for (const casa of casas) casa.instalar(app.archviz.ambiente);
    app.archviz.ws1 = true;
    mostrarTelhado3D(estado.telhado || !!estado.andar);
  };

  const carregarWs4 = () => Promise.all([
    import('./archviz/ws4_entorno.js'), import('./archviz/ws4_noite.js'),
  ]);
  const instalarWs4 = ([{ criarEntorno }, { criarNoiteArchviz }]) => {
    if (encerrado) return;
    const qualidade = perfilPos();
    const entorno = criarEntorno({
      dadosCasas: dados, ambiente: app.archviz.ambiente, qualidade, acabamentos, parametros,
    });
    // Pintura grafite: a camada de tinta difunde a luz e preserva o contraste das nervuras.
    for (const mat of [mats.portao, mats.portao_nervura]) {
      mat.metalness = 0.18;
      mat.roughness = 0.72;
      const anterior = mat.onBeforeCompile;
      const chave = mat.customProgramCacheKey();
      mat.customProgramCacheKey = () => chave + '|ws4-portao';
      mat.onBeforeCompile = (shader, renderizador) => {
        anterior.call(mat, shader, renderizador);
        shader.uniforms.uWs4NoitePortao = luzNoite;
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform float uWs4NoitePortao;')
          .replace('#include <color_fragment>', `
            #include <color_fragment>
            diffuseColor.rgb *= mix(1.80, 1.0, uWs4NoitePortao);
          `);
      };
      mat.needsUpdate = true;
    }
    const noite = criarNoiteArchviz({ raiz, casas: dados, casas3d, roofZ, qualidade });
    raiz.add(entorno.grupo);
    scene.fog = entorno.fog;
    app.archviz.ws4 = { entorno, noite, selos: entorno.grupo.getObjectsByProperty('name', 'ws4_selo') };
    entorno.definirLotesVisiveis(new Set(selecionadas().map(c => c.lote)));
    luzNoturnaLocal.value = 1;
    orientarCeu();
    noite.definir(app.noite);
    if (app.noite) aplicarNoite();
    pedir();
    return entorno;
  };

  // Primeiro quadro chapado. Cada conjunto completo entra entre quadros, com a camera parada.
  app.texturas = { estado: 'desligado', mapas: {}, falhas: [] };
  const usarTexturas = consulta.get('tex') !== '0';
  {
    if (usarTexturas) app.texturas.estado = 'carregando';
    const cameraParada = () => new Promise((ok) => {
      const pos = new THREE.Vector3(), rot = new THREE.Quaternion();
      let observou = false;
      const livre = () => !precisa && !estado.tour && !estado.andar
        && pos.equals(camera.position) && rot.equals(camera.quaternion);
      const ver = () => {
        if (observou && livre()) {
          const ocioso = () => { if (livre()) ok(); else requestAnimationFrame(ver); };
          if (window.requestIdleCallback) requestIdleCallback(ocioso);
          else ocioso();
          return;
        }
        pos.copy(camera.position);
        rot.copy(camera.quaternion);
        observou = true;
        requestAnimationFrame(ver);
      };
      requestAnimationFrame(ver);
    });
    let texturasLeves;
    const carregarLeve = () => {
      app.archviz = { pacote: 'leve' };
      if (!usarTexturas) return;
      return texturasLeves ??= import('./texturas.js')
      .then((m) => m.carregarTexturas({ THREE, renderer, scene, raiz, mats: c3.materiais(), matsMoveis: c3.materiaisMoveis(),
        camera, pedir, quando: cameraParada,
        intensidadeReflexo: () => app.noite ? REFLEXO_NOITE : m.REFLEXO_DIA,
        progresso: (mapas, falhas) => Object.assign(app.texturas, { mapas, falhas }) }))
      .then((r) => {
        const estado = !r.falhas.length ? 'pronto' : Object.keys(r.mapas).length ? 'parcial' : 'falhou';
        Object.assign(app.texturas, r, { estado });
      })
      .catch((e) => {
        app.texturas.estado = Object.keys(app.texturas.mapas).length ? 'parcial' : 'falhou';
        app.texturas.erro = String(e);
        console.warn('texturas indisponiveis: fica a cor chapada');
      });
    };
    const carregarCompleto = async (hdr) => {
      const [{ montarHUD }, { criarCamadas }, casasWs1, modulosWs4, modulosWs6] = await Promise.all([
        import('./archviz/ws5_hud.js'), import('./archviz/ws5_camadas.js'), prepararWs1(), carregarWs4(), carregarWs6(),
      ]);
      if (encerrado) return;
      const ligarHud = () => {
        camadas = criarCamadas({ casas3d, dadosCasas: dados, divisa });
        atualizarCamadas();
        montarInterface(montarHUD, { projetarPonto });
        ligarWs6(modulosWs6);
      };
      if (!usarTexturas) {
        app.archviz = { pacote: 'completo', qualidade: qualidadePbr };
        for (const casa of casasWs1) casa.removerAntigos();
        instalarWs1(casasWs1);
        instalarWs4(modulosWs4);
        ligarHud();
        return;
      }
      const { carregarCatalogoPbr, resolverMateriais } = await import('./archviz/ws3_resolver.js');
      // O FileLoader do Three consome o HDR já transferido, com a mesma URL do WS3.
      let ambiente = null;
      if (hdr) {
        const { carregarAmbiente } = await import('./archviz/ws3_ambiente.js');
        const url = new URL('../' + HDR_PACOTE, import.meta.url).href;
        const cache = THREE.Cache;
        const ativo = cache.enabled;
        cache.enabled = true;
        cache.add(url, hdr);
        try {
          ambiente = await carregarAmbiente(renderer);
        } finally {
          cache.remove(url);
          cache.enabled = ativo;
        }
      }
      const catalogo = await carregarCatalogoPbr({
        renderer, fontes: { c: mats, m: matsMoveis }, qualidade: qualidadePbr,
        vidroModo: ambiente ? 'transmissao' : 'legado',
        buscar: (url) => fetch(url, { cache: 'force-cache' }),
      });
      if (!catalogo.man || encerrado) {
        ambiente?.descartar();
        if (encerrado) return;
        throw new Error('Catálogo do pacote completo indisponível.');
      }
      app.archviz = { pacote: 'completo', qualidade: qualidadePbr, catalogo };
      // Retira os grupos legados sem dar dispose: chuveiros podem compartilhar geometria.
      for (const casa of casasWs1) casa.removerAntigos();
      app.archviz.ambiente = ambiente;
      scene.environment = ambiente?.env ?? null;
      try {
        resolverMateriais(raiz, catalogo);
      } finally {
        instalarWs1(casasWs1);
      }
      const resumo = app.archviz.resumo = resolverMateriais(raiz, catalogo);
      mats.vidro.envMap = ambiente?.env ?? null;
      obterAcabamentos();
      instalarWs4(modulosWs4);

      const reflexoDia = 0.12;
      const vidroEPolidos = new Map([
        [mats.vidro, 1.8], [mats.granito, 1.5], [matsMoveis.granito, 4.4],
        [mats.caixa, 0.55], [mats.ceramica_parede, 0.75], [matsMoveis.louca, 1.3],
        [matsMoveis.louca_fundo, 1.3], [matsMoveis.inox, 2.7], [matsMoveis.cromado, 4],
      ]);
      const refletivos = new Set();
      raiz.traverse((o) => { if (o.isMesh && o.material?.isMeshStandardMaterial && o.name !== 'reflexo_espelho') refletivos.add(o.material); });
      const reflexo = (intensidade) => {
        for (const mat of refletivos) mat.envMapIntensity = intensidade * (vidroEPolidos.get(mat) ?? 1);
        pedir();
      };
      Object.assign(app.texturas, { reflexo, reflexo_dia: reflexoDia, com_reflexo: refletivos.size });
      ligarHud();
      reflexo(app.noite ? REFLEXO_NOITE : reflexoDia);

      let desenharDebug;
      const atualizar = () => {
        const mapas = {};
        for (const [nome, entrada] of catalogo.texturas) {
          if (entrada.estado !== 'pronto') continue;
          mapas[nome] = { origem: nome, cor: !!entrada.tex.cor, relevo: !!entrada.tex.normal,
            rugosidade: !!entrada.tex.rug };
        }
        const falhas = catalogo.falhas;
        const estado = catalogo.ativos || catalogo.fila.length ? 'carregando' :
          !falhas.length ? 'pronto' : Object.keys(mapas).length ? 'parcial' : 'falhou';
        Object.assign(app.texturas, { estado, mapas, falhas });
        desenharDebug?.();
        // Consolida o redesenho do PBR para não recompilar a cena a cada material recebido.
        if (estado !== 'carregando') pedir();
      };
      catalogo.aoMudar = atualizar;
      atualizar();
      if (consulta.get('debugMaterials') === '1') {
        import('./archviz/ws3_debug.js').then(({ montarPainelDebug }) => {
          desenharDebug = () => montarPainelDebug(raiz, catalogo, resumo);
          desenharDebug();
        }).catch((erro) => { app.archviz.erroDebug = String(erro); });
      }
    };
    const pedido = consulta.get('pacote');
    const manifesto = manifestoCompleto(qualidadePbr, {
      texturas: usarTexturas, ambiente: suportaComposicao(), debug: consulta.get('debugMaterials') === '1',
    });
    app.manifestoPacote = manifesto;
    const { arquivos, totalBytes } = manifesto;
    const arquivosBase = arquivos.filter(arquivo => !arquivo.pos);
    const arquivosPos = arquivos.filter(arquivo => arquivo.pos);
    const bytesBase = arquivosBase.reduce((total, arquivo) => total + arquivo.bytes, 0);
    const oferta = $('ws5-ficha-leve');
    if (pedido === 'leve') oferta.hidden = false;
    const abortar = new AbortController();
    window.addEventListener('pagehide', e => { if (!e.persisted) abortar.abort(); });
    let emCarga, controlesDownload;
    let baseCompleta = false;
    const baixarCompleto = ({ progresso }) => {
      const medir = (anteriores) => ({ recebidos }) => progresso({ recebidos: anteriores + recebidos, total: totalBytes });
      emCarga ??= (async () => {
        let estadoTexturas;
        try {
          if (!baseCompleta) {
            let hdr;
            await baixarArquivosPacote({
              arquivos: arquivosBase, progresso: medir(0), signal: abortar.signal,
              consumir: async (url, resposta, drenar) => {
                if (url === HDR_PACOTE) hdr = await resposta.arrayBuffer();
                else await drenar(url, resposta);
              },
            });
            await texturasLeves;
            if (encerrado) return;
            estadoTexturas = app.texturas.estado;
            if (usarTexturas) app.texturas.estado = 'carregando';
            await carregarCompleto(hdr);
            if (encerrado) return;
            baseCompleta = true;
            controlesDownload.moverPara($('ws5-gaveta'));
          }
          // A cena e o PBR já podem entrar enquanto os arquivos do pós são transferidos.
          await baixarArquivosPacote({ arquivos: arquivosPos, progresso: medir(bytesBase), signal: abortar.signal });
          ws2Transferido = true;
          delete app.texturas.erroPacote;
        } catch (erro) {
          if (!encerrado) {
            app.texturas.erroPacote = String(erro);
            if (!baseCompleta) {
              if (!texturasLeves) void carregarLeve();
              else if (estadoTexturas) app.texturas.estado = estadoTexturas;
            }
          }
          throw erro;
        }
      })().finally(() => { emCarga = undefined; });
      return emCarga;
    };
    const decidir = async () => {
      const automatico = pedido === 'completo'
        || (pedido !== 'leve' && await pacoteCompleto({ totalBytes: manifesto.totalBytes }));
      oferta.hidden = false;
      controlesDownload = montarBaixarDepois(oferta.querySelector('.ws5-ficha-leve-corpo'), baixarCompleto, { totalBytes, automatico });
      if (automatico) oferta.open = true;
      else void carregarLeve();
    };
    requestAnimationFrame(() => requestAnimationFrame(decidir));
  }
  app.tem3d = estado.tem3d = true;
  aplicarVisibilidade();
  enquadrar();
  mostrarTelhado3D(estado.telhado);
}

function ajustarTamanho() {
  if (!v3) return;
  const el = $('quadro3d');
  const w = el.clientWidth, h = el.clientHeight;
  if (!w || !h) return;
  v3.camera.aspect = w / h;
  ajustarCampo();
  if (!v3.redimensionarPos(w, h)) v3.renderer.setSize(w, h, false);
}

// R02 27/11: no tour em tela retrato (celular) o campo vertical de 42 graus da so ~25 graus de largura e a parada mostrava
// quase so piso e parede; durante o tour, em retrato, o campo abre. Fora do tour e em paisagem continua o campo padrao.
const CAMPO = 42, CAMPO_TOUR_RETRATO = 74, CAMPO_ANDAR = 62;
function ajustarCampo() {
  if (!v3) return;
  const retrato = matchMedia('(orientation: portrait)').matches;
  const visita = estado.tour || navegacaoPlanta?.destino;
  v3.camera.fov = estado.andar ? (retrato ? CAMPO_TOUR_RETRATO : CAMPO_ANDAR) : visita && retrato ? CAMPO_TOUR_RETRATO : CAMPO;
  v3.camera.updateProjectionMatrix();
  v3.pedir();
}

function aplicarVisibilidade() {
  v3.renderer.shadowMap.needsUpdate = true;
  const sel = new Set(selecionadas().map((c) => c.lote));
  for (const c of dados) v3.casas3d[c.lote].visible = sel.has(c.lote);
  app.archviz?.ws4?.entorno.definirLotesVisiveis(sel);
  v3.pedir();
}

// site (x,y,z) -> three (x, z, -y)
const S = (x, y, z) => [x, z, -y];

// A vista geral ajusta o alvo e a distância aos volumes da maquete.
function enquadrar() {
  const sel = selecionadas();
  const { THREE, camera, controls, casas3d, pedir } = v3;
  navegacaoPlanta?.parar();
  ajustarTamanho();
  const retrato = camera.aspect < 1;
  const [dx, dy] = retrato ? [1, -0.16] : [0.45, -1];
  const elevacao = THREE.MathUtils.degToRad(retrato ? 56 : 33);
  const recuo = new THREE.Vector3(...S(dx, dy, Math.hypot(dx, dy) * Math.tan(elevacao))).normalize();
  const direita = new THREE.Vector3().crossVectors(camera.up, recuo).normalize();
  const cima = new THREE.Vector3().crossVectors(recuo, direita);
  const cantos = [];
  for (const { lote } of sel) {
    for (const nome of ['lote', 'rua']) {
      const { geometry } = casas3d[lote].getObjectByName(nome);
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox;
      const topo = nome === 'lote' ? 5.1 : max.z;
      for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, topo]) {
        cantos.push(new THREE.Vector3(...S(x, y, z)));
      }
    }
  }
  const centro = new THREE.Box3().setFromPoints(cantos).getCenter(new THREE.Vector3());
  cantos.forEach(p => p.sub(centro));
  const meiaAltura = 0.9 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  // Em cada eixo, as duas bordas da projeção impõem limites ao deslocamento do alvo.
  const ajustarEixo = (eixo, abertura) => {
    const limiteA = Math.max(...cantos.map(p => p.dot(eixo) + abertura * p.dot(recuo)));
    const limiteB = Math.min(...cantos.map(p => p.dot(eixo) - abertura * p.dot(recuo)));
    return { alvo: (limiteA + limiteB) / 2, distancia: (limiteA - limiteB) / (2 * abertura) };
  };
  const h = ajustarEixo(direita, meiaAltura * camera.aspect);
  const v = ajustarEixo(cima, meiaAltura);
  controls.target.copy(centro).addScaledVector(direita, h.alvo).addScaledVector(cima, v.alvo);
  const distancia = Math.max(h.distancia, v.distancia);
  controls.maxDistance = Math.max(55, distancia + 4);
  camera.position.copy(controls.target).addScaledVector(recuo, distancia);
  controls.update();
  v3.vistaGeral = { posicao: camera.position.clone(), alvo: controls.target.clone() };
  pedir();
  app.titulo(sel.length > 1 ? 'Vista geral · Casa 1 e Casa 2' : `Vista geral · ${sel[0].rotulo}`);
  app.rotular([]);
}

function atualizarCamadas() {
  const { renderer, pedir } = v3;
  camadas.atualizar(estado);
  v3.telhadoVisivel = estado.modo === 'engenharia' ? estado.camadas.cobertura : estado.telhado;
  renderer.shadowMap.needsUpdate = true;
  pedir();
}

function definirCamada(nome, ativa) {
  estado.camadas[nome] = ativa;
  atualizarCamadas();
  hud.atualizar();
}

function mostrarTelhado3D(on) {
  if (camadas) { atualizarCamadas(); return; }
  if (!v3) return;
  const { renderer, c3, casas3d, divisa, pedir } = v3;
  c3.alternarTelhado([...Object.values(casas3d), divisa], on);
  v3.telhadoVisivel = on;
  if (app.archviz?.ws1) {
    const caixaVisivel = estado.telhado || (estado.modo === 'engenharia' &&
      !!(estado.camadas?.hidro || estado.camadas?.cobertura));
    for (const casa of Object.values(casas3d)) casa.getObjectByName('caixa').visible = caixaVisivel;
  }
  renderer.shadowMap.needsUpdate = true;
  pedir();
}

function definirTelhado(on) {
  estado.telhado = on;
  if (hud) hud.atualizar();
  else {
    const b = $('btnTelhado');
    b.setAttribute('aria-pressed', String(on));
    b.textContent = on ? 'Telhado: ligado' : 'Telhado: desligado';
  }
  mostrarTelhado3D(on);
}

// T9 (G4): vista elevada ao longo da divisa, da rua para o fundo, com o paredao da divisa (V27/11: sem calha central) e a calha frontal identificados
function vistaCalhas() {
  if (!v3) return;
  navegacaoPlanta?.parar();
  pararTour();
  pararCaminhar();
  if (camadas && estado.modo === 'engenharia') definirCamada('cobertura', true);
  else definirTelhado(true);
  const { paredao: pd, calha_frontal: cf } = selecionadas()[0].dados.cobertura;
  v3.enquadrarCaixa([0, -1.2, 2.0], [22.5, 1.2, 5.2], [1, 0.12], 28, 0.8);
  app.titulo('Vista ao longo da divisa · calhas');
  app.rotular([
    { texto: 'Paredão da divisa', ponto: [(pd.x0 + pd.x1) / 2, pd.y, pd.z_topo] },
    { texto: 'Calha frontal', ponto: [cf.x, (cf.y0 + cf.y1) / 2, cf.z] },
  ]);
}

// ------------------------------------------------------------------ tour
function pararTour() {
  if (estado.tour) { estado.tour.parar(); if (v3) app.titulo('Vista geral'); }
  estado.tour = null;
  restaurarTour?.();
  restaurarTour = undefined;
  ajustarCampo();
  $('tourBox').hidden = true;
}

// R03 27/11: o tour toca sozinho (4 s por ambiente); o botao alterna pausa/reproducao e qualquer toque na cena pausa
function mostrarEstadoTour(tocando) {
  const b = $('tourPlay');
  b.textContent = tocando ? 'Pausar' : 'Reproduzir';
  b.dataset.tocando = tocando ? '1' : '0';
}

function comecarTourArchviz(ms) {
  const anterior = { telhado: estado.telhado, cobertura: estado.camadas.cobertura, noite: estado.noite,
    sol: { ...app.sol } };
  let estudandoSol = false;
  const restaurarSol = () => {
    if (!estudandoSol) return;
    estudandoSol = false;
    const { mes, dia, hora } = anterior.sol;
    app.definirSol(mes, dia, hora);
    app.definirNoite(anterior.noite);
  };
  restaurarTour = () => {
    restaurarSol();
    if (camadas) definirCamada('cobertura', anterior.cobertura);
    definirTelhado(anterior.telhado);
    app.rotular([]);
  };
  const casas = selecionadas();
  const mapa = minimapa($('minimapa'), casas, acabamentos);
  const t = ws6.criarTourArchviz({
    casas, camera: v3.camera, controls: v3.controls, duracao: ms, renderizar: v3.pedir,
    aoEstado: mostrarEstadoTour,
    aoMostrar: (p) => {
      definirTelhado(p.telhado);
      if (camadas && estado.modo === 'engenharia') definirCamada('cobertura', p.telhado);
      if (p.id === 'solar') {
        estudandoSol = true;
        app.definirNoite(false);
      } else restaurarSol();
      const rotulos = p.id === 'cobertura' ? casas.filter((c) => p.lotes.includes(c.lote)).map((c) => {
        const cf = c.dados.cobertura.calha_frontal;
        const centro = (cf.y0 + cf.y1) / 2;
        const ladoExterno = centro < 0 ? Math.min(cf.y0, cf.y1) : Math.max(cf.y0, cf.y1);
        const y = p.lotes.length === 1 ? centro : centro + (ladoExterno - centro) * 0.7;
        return { texto: 'Calha · ' + c.lote, ponto: [cf.x, y, cf.z] };
      }) : [];
      app.rotular(rotulos);
      $('tourCasa').textContent = p.lote === 'ambas' ? p.rotuloCasa : p.rotuloCasa + ' · Lote ' + p.lote;
      $('tourNome').textContent = p.nome;
      $('tourArea').textContent = p.legenda;
      app.titulo('Tour · ' + p.nome);
      mapa(p.cx, p.cy);
      app.tourNomes.push(p.lote + '|' + p.nome);
    },
    aoTerminar: pararTour,
  });
  estado.tour = t;
  $('tourBox').hidden = false;
  ajustarTamanho();
  t.iniciar();
}

function comecarTour() {
  if (!v3) return;
  navegacaoPlanta?.parar();
  pararTour();
  pararCaminhar();
  const ms = Number(consulta.get('tour_ms')) || 4000;
  app.tourDuracao = ms;
  app.tourNomes = [];
  mostrarEstadoTour(true);
  if (ws6) { comecarTourArchviz(ms); return; }
  const paradas = montarParadas(selecionadas());
  if (camadas && estado.modo === 'engenharia') definirCamada('cobertura', false);
  else definirTelhado(false);
  const mapa = minimapa($('minimapa'), selecionadas(), acabamentos);
  $('tourBox').hidden = false;
  estado.tour = iniciarTour({
    camera: v3.camera,
    controls: v3.controls,
    duracao: ms,
    renderizar: v3.pedir,
    aoEstado: mostrarEstadoTour,
    posicaoCamera: (p) => {
      if (p.nome === 'W.C.') { // T9 (P2): camera dentro do W.C., sob a estrutura, voltada para as loucas e o box
        const s = p.cy < 0 ? -1 : 1, [x0, x1, y0, y1] = p.caixa, lo = s > 0 ? y0 : -y1, hi = s > 0 ? y1 : -y0;
        return { pos: S(x0 + 0.12, s * (lo + 0.09), 2.49), alvo: S(x1 - 0.33, s * (lo + (hi - lo) * 0.285), 0.55) };
      }
      // R01 27/11: camera DENTRO do ambiente anunciado, abaixo do topo das paredes, mirando o centro dele. Candidatos: os cantos
      // e o meio dos lados da caixa (recuados da parede); fica o de vista mais livre ate o alvo. No celular (retrato, campo
      // estreito) a preferencia e olhar ao longo do lado maior. O alvo desce nos ambientes pequenos para manter a distancia
      // minima do OrbitControls (2 m) sem empurrar a camera para fora.
      const [x0, x1, y0, y1] = p.caixa, Z = 2.3;
      if (p.nome === 'Cozinha/Sala') {
        const bancada = app.grupos[p.lote].getObjectByName('moveis').getObjectByName('bancada');
        if (bancada) {
          // Põe centro e cuba na mesma direção, a partir do lado oposto da bancada.
          const x = p.cx + (p.cx - bancada.position.x) * 1.2;
          const y = bancada.position.y > p.cy ? y0 + 0.26 : y1 - 0.26;
          return { pos: S(x, y, Z), alvo: S(p.cx, p.cy, 1.02) };
        }
      }
      const mx = Math.min(0.3, (x1 - x0) * 0.3), my = Math.min(0.3, (y1 - y0) * 0.3);
      const cantos = [[x0 + mx, y0 + my], [x0 + mx, y1 - my], [x1 - mx, y0 + my], [x1 - mx, y1 - my]];
      const pontas = x1 - x0 >= y1 - y0 ? [[x0 + mx, p.cy], [x1 - mx, p.cy]] : [[p.cx, y0 + my], [p.cx, y1 - my]];
      const dentro = ([x, y]) => { let d = false; const q = p.poligono;
        for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][1] > y) !== (q[j][1] > y) && x < ((q[j][0] - q[i][0]) * (y - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0]) d = !d;
        return d; };
      const retrato = matchMedia('(orientation: portrait)').matches;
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

// ------------------------------------------------------------------ caminhar (R03 27/11)
// Primeira pessoa dentro da casa escolhida (em "Ambas", a Casa 1): olho a 1,60 m do piso do ambiente, colisao pelo dado
// (caminhar.js). O telhado fica ligado enquanto caminha, sem mexer no botao Telhado; ao sair volta o estado do botao.
const teclas = new Set();
const TECLAS = { w: [1, 0, 0], arrowup: [1, 0, 0], s: [-1, 0, 0], arrowdown: [-1, 0, 0], a: [0, -1, 0], d: [0, 1, 0], arrowleft: [0, 0, 1], arrowright: [0, 0, -1] };
const joy = { x: 0, y: 0, id: null };
const temToque = () => 'ontouchstart' in window || navigator.maxTouchPoints > 0;

function pararCaminhar() {
  if (!estado.andar) return;
  cancelAnimationFrame(estado.andar.raf);
  estado.andar.ctl.descartar?.();
  estado.andar = null;
  teclas.clear();
  joy.x = joy.y = 0; joy.id = null;
  delete document.body.dataset.andando;
  $('andarBox').hidden = true;
  $('joy').hidden = true;
  if (!v3) return;
  v3.controls.enabled = true;
  mostrarTelhado3D(estado.telhado);
  ajustarCampo();
  enquadrar();
}

function criarLeitorDePiso() {
  if (!v3) return undefined;
  const { THREE, casas3d, raiz } = v3;
  const pisos = Object.fromEntries(Object.entries(casas3d).map(([lote, casa]) =>
    [lote, casa.getObjectByName('pisos').children.filter((o) => o.name === 'piso')]));
  const raio = new THREE.Raycaster(), baixo = new THREE.Vector3(0, -1, 0), de = new THREE.Vector3();
  raio.far = 3;
  raiz.updateMatrixWorld(true);
  return (lote, x, y) => {
    raio.set(de.set(...S(x, y, 1.5)), baixo);
    return raio.intersectObjects(pisos[lote], false)[0]?.object.userData.nivel ?? null;
  };
}

function comecarCaminhar() {
  if (!v3) return;
  navegacaoPlanta?.parar();
  pararTour();
  pararCaminhar();
  const { camera, controls, raiz, casas3d, divisa } = v3;
  const c = selecionadas()[0];
  const nivel = criarLeitorDePiso();
  const contexto = {
    dados: c.dados,
    entradaObliqua: c.lote === '03A',
    nivel: (x, y) => nivel(c.lote, x, y),
    aoMover: (p) => {
      const ci = Math.cos(p.inclina);
      camera.position.set(...S(p.x, p.y, p.z));
      controls.target.set(...S(p.x + Math.cos(p.rumo) * ci * 2, p.y + Math.sin(p.rumo) * ci * 2, p.z + Math.sin(p.inclina) * 2));
      camera.lookAt(controls.target);
      v3.pedir();
    },
    aoAmbiente: (a) => {
      $('andarNome').textContent = rotulo(a.nome);
      $('andarArea').textContent = fmtArea(a.area_total ?? a.area);
    },
  };
  const ctl = ws6 ? ws6.criarCaminhadaArchviz({
    ...contexto, raiz, malhas: ws6.malhasDeColisao(casas3d[c.lote], divisa),
  }) : criarCaminhada(contexto);
  controls.enabled = false;
  mostrarTelhado3D(true);
  $('andarCasa').textContent = `${c.rotulo} · Lote ${c.lote}`;
  $('andarDica').textContent = temToque() ? 'Arraste para olhar · controle redondo para andar' : 'Setas ou W A S D para andar · arraste para olhar';
  $('andarBox').hidden = false;
  $('joy').hidden = !temToque();
  document.body.dataset.andando = '1';
  app.titulo(`Caminhar · ${c.rotulo}`);
  app.rotular([]);
  const andar = (estado.andar = { ctl, lote: c.lote, raf: 0 });
  ajustarCampo();
  ctl.olhar(0, 0);
  let antes = performance.now();
  const quadro = (agora) => {
    if (estado.andar !== andar) return;
    andar.raf = requestAnimationFrame(quadro);
    const dt = Math.min(0.25, (agora - antes) / 1000);
    antes = agora;
    let frente = -joy.y, lado = 0, giro = -joy.x;
    for (const k of teclas) { const t = TECLAS[k]; frente += t[0]; lado += t[1]; giro += t[2]; }
    if (frente || lado || giro) ctl.passo(dt, { frente: Math.max(-1, Math.min(1, frente)), lado, giro: Math.max(-1, Math.min(1, giro)) });
  };
  andar.raf = requestAnimationFrame(quadro);
}

function ligarCaminhar() {
  const tela = $('tela3d'), j = $('joy');
  $('btnCaminhar').addEventListener('click', comecarCaminhar);
  $('andarSair').addEventListener('click', pararCaminhar);
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (!estado.andar || !TECLAS[k] || e.ctrlKey || e.metaKey || e.altKey) return;
    teclas.add(k);
    e.preventDefault();
  });
  window.addEventListener('keyup', (e) => teclas.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => teclas.clear());
  // arrastar olha: a cena acompanha o dedo (arrastar para a direita gira a vista para a esquerda)
  let arrasto = null;
  for (const evento of ['pointerdown', 'wheel', 'keydown']) {
    tela.addEventListener(evento, () => navegacaoPlanta?.parar(), { capture: true, passive: true });
  }
  tela.addEventListener('pointerdown', (e) => {
    if (estado.tour) estado.tour.pausar();
    if (!estado.andar) return;
    arrasto = { id: e.pointerId, x: e.clientX, y: e.clientY };
    tela.setPointerCapture(e.pointerId);
  });
  tela.addEventListener('pointermove', (e) => {
    if (!estado.andar || !arrasto || arrasto.id !== e.pointerId) return;
    const k = (v3.camera.fov * Math.PI / 180) / tela.clientHeight;
    estado.andar.ctl.olhar((e.clientX - arrasto.x) * k, (e.clientY - arrasto.y) * k);
    arrasto.x = e.clientX; arrasto.y = e.clientY;
  });
  const solta = (e) => { if (arrasto && arrasto.id === e.pointerId) arrasto = null; };
  tela.addEventListener('pointerup', solta);
  tela.addEventListener('pointercancel', solta);
  // controle de toque: para a frente/para tras anda, para os lados gira
  const pino = $('joyPino');
  const mover = (e) => {
    const r = j.getBoundingClientRect(), R = r.width / 2;
    let x = (e.clientX - r.left - R) / R, y = (e.clientY - r.top - R) / R;
    const n = Math.hypot(x, y);
    if (n > 1) { x /= n; y /= n; }
    joy.x = Math.abs(x) < 0.15 ? 0 : x; joy.y = Math.abs(y) < 0.15 ? 0 : y;
    pino.style.transform = `translate(${x * R * 0.55}px, ${y * R * 0.55}px)`;
  };
  j.addEventListener('pointerdown', (e) => { joy.id = e.pointerId; j.setPointerCapture(e.pointerId); mover(e); e.preventDefault(); });
  j.addEventListener('pointermove', (e) => { if (joy.id === e.pointerId) mover(e); });
  const fim = (e) => { if (joy.id !== e.pointerId) return; joy.id = null; joy.x = joy.y = 0; pino.style.transform = ''; };
  j.addEventListener('pointerup', fim);
  j.addEventListener('pointercancel', fim);
  app.caminhar = { comecar: comecarCaminhar, sair: pararCaminhar, ctl: () => (estado.andar ? estado.andar.ctl : null) };
}

// ------------------------------------------------------------------ inicio
function montarInterface(montarHUD, opcoes = {}) {
  const cabecalho = document.querySelector('.cabecalho-pagina');
  cabecalho.classList.add('ws5-cabecalho');
  cabecalho.append(document.querySelector('.estado-vista'));
  for (const el of [$('selCasa'), document.querySelector('.cabecalho-3d'),
    document.querySelector('.abas'), $('painelSol'), document.querySelector('.ferramentas.zoom'),
    $('ws5-ficha-leve')]) el.remove();
  liberarFichaLeve?.();
  liberarFichaLeve = undefined;

  const definirSol = (data, hora) => app.definirSol(...data.split('-').map(Number), hora);
  hud = montarHUD(document.querySelector('main'), estado, {
    dadosCasas: dados, acabamentos,
    opcoesAcabamentos: PALETAS.map(({ id, nome, proposta }) =>
      ({ id, nome: nome + (proposta ? ' (proposta)' : ' (aprovada)') })),
    escolherCasa: (lote) => escolherCasa(CASAS.find(c => c.lote === lote)?.chave ?? 'ambas'),
    mostrarAba, definirTelhado, vistaCalhas, comecarTour, ligarCaminhar: comecarCaminhar,
    definirAcabamento: (id) => app.definirAcabamento(id),
    definirDataSolar: (data) => definirSol(data, estado.hora),
    definirHoraSolar: (hora) => definirSol(estado.data, hora),
    aplicarNoite: (ativa) => app.definirNoite(ativa),
    zoom3d: Boolean(v3),
    zoom: (acao) => {
      if (estado.aba === 'planta') { zoomPlanta[acao].click(); return; }
      if (!v3 || estado.tour || estado.andar) return;
      navegacaoPlanta?.parar();
      if (acao === 'reset') { enquadrar(); return; }
      const { camera, controls, pedir } = v3;
      const direcao = camera.position.clone().sub(controls.target);
      const distancia = direcao.length() * (acao === 'mais' ? 0.8 : 1.25);
      direcao.setLength(Math.max(controls.minDistance, Math.min(controls.maxDistance, distancia)));
      camera.position.copy(controls.target).add(direcao);
      controls.update();
      pedir();
    },
    definirCamada,
    definirModo: (modo) => {
      estado.modo = modo;
      atualizarCamadas();
      hud.atualizar();
    },
    mostrarSeloEntorno: Boolean(app.archviz?.ws4),
    ...opcoes,
  });
  if (v3) { ajustarTamanho(); v3.pedir(); }
}

async function main() {
  if (consulta.has('limpo')) document.body.classList.add('limpo');
  acabamentos = await (await fetch('data/acabamentos.json')).json();
  parametros = await (await fetch('data/parametros.json')).json();
  dados = await Promise.all(CASAS.map(async (c) => ({ ...c, dados: await (await fetch(`data/casa_${c.lote}.json`)).json() })));
  const fichaLeve = $('ws5-ficha-leve');
  fichaLeve.addEventListener('toggle', async function preencherFicha() {
    if (!fichaLeve.open) return;
    fichaLeve.removeEventListener('toggle', preencherFicha);
    const { ajustarFichaLeve, montarFicha } = await import('./archviz/ws5_ficha.js');
    if (!fichaLeve.isConnected) return;
    const secao = document.createElement('section');
    montarFicha(secao, dados, acabamentos);
    const corpo = fichaLeve.querySelector('.ws5-ficha-leve-corpo');
    corpo.tabIndex = 0;
    if (corpo.querySelector('.ws5-download progress:not([hidden])')) corpo.append(secao);
    else corpo.prepend(secao);
    liberarFichaLeve = ajustarFichaLeve(corpo);
  });
  redesenhar();
  zoomPlanta = { mais: $('zMais'), menos: $('zMenos'), reset: $('zReset') };
  ativarZoom($('svgPlanta'), zoomPlanta);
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
  $('tourPlay').addEventListener('click', () => { const t = estado.tour; if (t) (t.tocando ? t.pausar : t.reproduzir)(); });
  ligarCaminhar();
  app.pronto = true;
  try {
    await iniciar3D();
  } catch (e) {
    console.info('3D indisponivel:', e && e.message);
    semWebgl(String(e && e.message));
    if (consulta.get('pacote') === 'completo') {
      try {
        const [{ montarHUD }, modulosWs6] = await Promise.all([
          import('./archviz/ws5_hud.js'), carregarWs6(),
        ]);
        montarInterface(montarHUD);
        app.archviz = { pacote: 'completo' };
        ligarWs6(modulosWs6);
      } catch {
        fichaLeve.hidden = false;
      }
    } else fichaLeve.hidden = false;
  }
  document.body.dataset.pronto = '1';
}

main().catch((e) => { console.error(e); });
