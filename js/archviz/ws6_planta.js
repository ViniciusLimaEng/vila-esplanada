import { desenharPlanta, rotulo, fmtArea } from '../planta.js';
import { limites, paraThree, vistaBanheiro, vistaInterior } from './ws6_geometria.js';

const NS = 'http://www.w3.org/2000/svg';
const metro = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const suave = (t) => t * t * (3 - 2 * t);

export function criarNavegacaoPlanta(ctx) {
  let quadro = 0;
  let destino = null;
  function parar() {
    cancelAnimationFrame(quadro);
    quadro = 0;
    if (destino) {
      destino = null;
      ctx.aoDestino?.(null);
      ctx.ajustarCampo?.();
    }
  }

  function navegarPara({ lote, ambiente }) {
    const casa = ctx.casas.find((c) => c.lote === lote);
    const trechos = casa?.dados.ambientes.filter((a) => a.nome === ambiente) ?? [];
    trechos.sort((a, b) => b.area - a.area);
    if (!trechos.length || ctx.tem3D?.() === false) return false;
    const trecho = trechos[0];
    const vista = ambiente === 'W.C.' ? vistaBanheiro(trecho) : vistaInterior(trecho, casa.dados.lote_poly);
    if (!vista) return false;

    parar();
    ctx.pararVisita?.();
    ctx.escolherCasa(lote);
    ctx.mostrar3D();
    destino = ambiente;
    ctx.aoDestino?.({ lote, ambiente });
    ctx.ajustarCampo?.();
    const { camera, controls } = ctx;
    const nivel = ctx.nivel?.(lote, ...vista.pos.slice(0, 2)) ?? 0;
    const final = paraThree([vista.pos[0], vista.pos[1], vista.pos[2] + nivel]);
    const alvo = paraThree([vista.alvo[0], vista.alvo[1], vista.alvo[2] + nivel]);
    const p0 = camera.position.toArray(), a0 = controls.target.toArray();
    const inicio = performance.now();
    const duracao = Math.max(0, ctx.duracao ?? 950);
    const interpolar = (de, para, t) => de.map((v, i) => v + (para[i] - v) * t);

    function voar(agora) {
      const t = duracao ? Math.min(1, (agora - inicio) / duracao) : 1;
      camera.position.set(...interpolar(p0, final, suave(t)));
      controls.target.set(...interpolar(a0, alvo, suave(t)));
      // A distância mínima da órbita não deve mover a câmera para fora de cômodos pequenos.
      camera.lookAt(controls.target);
      quadro = t < 1 ? requestAnimationFrame(voar) : 0;
      ctx.renderizar();
    }

    quadro = requestAnimationFrame(voar);
    return true;
  }

  return { navegarPara, parar, get destino() { return destino; } };
}

function elemento(pai, nome, attrs) {
  const el = document.createElementNS(NS, nome);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  pai.append(el);
  return el;
}

function cota(pai, a, b, desloc, rodar, exibirTexto = true) {
  const comprimento = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (comprimento < 0.05) return;
  const g = elemento(pai, 'g', { 'data-cota': comprimento.toFixed(3), 'pointer-events': 'none' });
  const p = a.map((v, i) => v + desloc[i]), q = b.map((v, i) => v + desloc[i]);
  const linha = (de, ate) => elemento(g, 'line', {
    x1: de[0], y1: de[1], x2: ate[0], y2: ate[1], stroke: '#526373', 'stroke-width': 0.025,
  });
  linha(a, p);
  linha(b, q);
  linha(p, q);
  if (!exibirTexto) return comprimento;
  const x = (p[0] + q[0]) / 2;
  const y = (p[1] + q[1]) / 2 - (rodar && desloc[1] ? 0.21 * Math.sign(desloc[1]) : 0.10);
  elemento(g, 'text', {
    x, y, 'text-anchor': 'middle', 'font-size': 0.29, fill: '#213e54', stroke: '#fff',
    'stroke-width': 0.075, 'paint-order': 'stroke',
    ...(rodar ? { transform: `rotate(-90 ${x} ${y})` } : {}),
  }).textContent = `${metro.format(comprimento)} m`;
  return comprimento;
}

function arestas(poligono) {
  return poligono.map(([x, y], i) => [[x, -y], [poligono[(i + 1) % poligono.length][0], -poligono[(i + 1) % poligono.length][1]]]);
}

/** Use uma vez por SVG. O zoom legado captura o ponteiro, portanto o toque é lido no SVG. */
export function montarPlantaArchviz(svg, { navegarPara }) {
  const listeners = new AbortController();
  const { signal } = listeners;
  const ptrs = new Set();
  let toque = null;
  let ultimo;
  const medidas = document.createElement('output');
  medidas.className = 'ws6-medidas';
  medidas.hidden = true;
  svg.before(medidas);

  const botao = (alvo) => alvo.closest('[role="button"][data-amb][data-lote]');
  const ativar = (el) => {
    if (!el) return;
    const { lote, amb: ambiente } = el.dataset;
    const anterior = ultimo;
    ultimo = { lote, ambiente };
    if (!navegarPara(ultimo)) ultimo = anterior;
  };
  svg.addEventListener('pointerdown', (e) => {
    ptrs.add(e.pointerId);
    toque = ptrs.size === 1 && e.button === 0
      ? { el: botao(e.target), id: e.pointerId, x: e.clientX, y: e.clientY }
      : null;
  }, { signal });
  svg.addEventListener('pointermove', (e) => {
    if (toque?.id === e.pointerId && Math.hypot(e.clientX - toque.x, e.clientY - toque.y) > 8) toque = null;
  }, { signal });
  svg.addEventListener('pointerup', (e) => {
    ptrs.delete(e.pointerId);
    if (toque?.id !== e.pointerId) return;
    const { el } = toque;
    toque = null;
    if (el?.isConnected && botao(document.elementFromPoint(e.clientX, e.clientY) ?? svg) === el) ativar(el);
  }, { signal });
  const cancelar = (e) => {
    ptrs.delete(e.pointerId);
    if (toque?.id === e.pointerId) toque = null;
  };
  for (const evento of ['pointercancel', 'lostpointercapture', 'pointerleave']) {
    svg.addEventListener(evento, cancelar, { signal });
  }
  svg.addEventListener('click', (e) => { if (e.detail === 0) ativar(botao(e.target)); }, { signal });
  svg.addEventListener('keydown', (e) => {
    if (!['Enter', ' '].includes(e.key) || e.repeat || !botao(e.target)) return;
    e.preventDefault();
    ativar(botao(e.target));
  }, { signal });
  svg.setAttribute('role', 'group');
  svg.setAttribute('aria-label', 'Planta baixa interativa');

  function desenhar(casas, opcoes = {}) {
    const { rodar = false } = opcoes;
    const vb = desenharPlanta(svg, casas, opcoes);
    const raiz = svg.firstElementChild;
    medidas.hidden = true;
    if (rodar) {
      for (const texto of raiz.querySelectorAll('text:has(tspan)')) {
        texto.setAttribute('font-size', '0.44');
        texto.setAttribute('paint-order', 'stroke');
        texto.setAttribute('stroke', '#fffc');
        texto.setAttribute('stroke-width', '0.075');
        const nome = texto.firstElementChild;
        if (nome.textContent === 'Circulação') texto.children[1]?.remove();
        nome.textContent = {
          'Circulação': 'Circ.',
          'Cozinha/Sala': 'Sala / Coz.',
          'A. Serviço': 'Serviço',
          'Área descoberta': 'Descoberta',
        }[nome.textContent] ?? nome.textContent;
      }
    }
    for (const filho of raiz.children) filho.setAttribute('pointer-events', 'none');
    const cotas = elemento(raiz, 'g', { 'aria-hidden': 'true' });
    const detalhes = elemento(raiz, 'g', { 'aria-hidden': 'true' });
    const ambientes = new Map(casas.map((c) => [c.lote, [...c.dados.ambientes]]));
    for (const el of raiz.querySelectorAll('polygon[data-lote][data-amb]')) {
      const lista = ambientes.get(el.dataset.lote);
      const ordem = lista.findIndex((a) => a.nome === el.dataset.amb);
      const [a] = lista.splice(ordem, 1);
      el.setAttribute('role', 'button');
      el.setAttribute('tabindex', '0');
      el.setAttribute('aria-label', `${rotulo(a.nome)}, ${fmtArea(a.area)}, lote ${el.dataset.lote}. Abrir na vista 3D`);
      el.setAttribute('pointer-events', 'all');
      el.style.cursor = 'pointer';
      el.style.outline = 'none'; // o contorno de foco usa stroke em unidades SVG
      const focar = () => {
        el.setAttribute('stroke', '#093c68');
        el.setAttribute('stroke-width', '0.09');
        detalhes.replaceChildren();
        const [x0, y0, x1, y1] = limites(a.poligono);
        const px = (x0 + x1) / 2 + (rodar ? Math.min(0.85, (x1 - x0) / 3) : 0);
        const py = -(y0 + y1) / 2 + (rodar ? 0 : Math.min(0.85, (y1 - y0) / 3));
        elemento(detalhes, 'circle', { 'data-destino': '', cx: px, cy: py, r: 0.18, fill: '#17649a',
          stroke: '#fff', 'stroke-width': 0.065, 'pointer-events': 'none' });
        const comprimentos = [];
        const lados = arestas(a.poligono);
        for (const eixo of [0, 1]) {
          const medida = ([p, q]) => Math.abs(q[eixo] - p[eixo]);
          const [p, q] = [...lados].sort((m, n) => medida(n) - medida(m))[0];
          // A cota entra no polígono; o texto fica acima do desenho.
          const dx = (p[0] + q[0]) / 2 < (x0 + x1) / 2 ? 0.22 : -0.22;
          const dy = (p[1] + q[1]) / 2 < -(y0 + y1) / 2 ? 0.22 : -0.22;
          comprimentos.push(cota(detalhes, p, q, eixo === 0 ? [0, dy] : [dx, 0], rodar, false));
        }
        medidas.textContent = `${rotulo(a.nome)} · ${comprimentos.map(v => metro.format(v) + ' m').join(' × ')}`;
        medidas.hidden = false;
      };
      el.onfocus = focar;
      el.onblur = () => {
        el.setAttribute('stroke', 'none');
        detalhes.replaceChildren();
        medidas.hidden = true;
      };
      if (ultimo?.lote === el.dataset.lote && ultimo.ambiente === a.nome &&
          !detalhes.querySelector('[data-destino]')) focar();
    }

    for (const { dados } of casas) {
      const [x0, y0, , y1] = limites(dados.lote_poly);
      const lado = (y0 + y1) < 0 ? 1 : -1;
      const lados = arestas(dados.lote_poly);
      for (const [a, b] of lados) {
        if (Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[0] - x0) < 1e-6) cota(cotas, a, b, [-0.55, 0], rodar);
        if (Math.abs(a[1] - b[1]) < 1e-6 && Math.abs(a[1] + (lado > 0 ? y0 : y1)) < 1e-6) {
          cota(cotas, a, b, [0, lado * 0.55], rodar);
        }
      }
    }
    return vb;
  }
  return { desenhar, descartar() { listeners.abort(); medidas.remove(); } };
}

