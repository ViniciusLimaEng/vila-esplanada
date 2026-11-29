// Planta 2D desenhada a partir do JSON (coordenadas de sitio; SVG usa y = -y para o norte ficar em cima).
const NS = 'http://www.w3.org/2000/svg';
import { tipoPiso, COR_PISO, NOME_PISO } from './acabamento.js';

function el(nome, attrs, pai) {
  const e = document.createElementNS(NS, nome);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (pai) pai.appendChild(e);
  return e;
}
const pts = (poly) => poly.map(([x, y]) => `${x},${-y}`).join(' ');

export function centroide(poly) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i], [x1, y1] = poly[(i + 1) % poly.length];
    const c = x0 * y1 - x1 * y0;
    a += c; cx += (x0 + x1) * c; cy += (y0 + y1) * c;
  }
  a /= 2;
  if (Math.abs(a) < 1e-9) return poly[0];
  return [cx / (6 * a), cy / (6 * a)];
}

export function areaPoligono(poly) {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i], [x1, y1] = poly[(i + 1) % poly.length];
    a += x0 * y1 - x1 * y0;
  }
  return Math.abs(a) / 2;
}

// R01 27/11: so a exibicao ganha acento; os nomes dos dados seguem crus na logica
const ROTULOS = { Circulacao: 'Circulação', 'A. Servico': 'A. Serviço', 'Area descoberta': 'Área descoberta' };
export const rotulo = (nome) => ROTULOS[nome] ?? nome;
export const fmtArea = (v) => v.toFixed(2).replace('.', ',') + ' m²';

/** Desenha as casas em `svg`. casas: [{lote, dados}]. rotulos: mostra nome e area dos ambientes. */
export function desenharPlanta(svg, casas, { rotulos = true, rodar = false, acabamentos = null } = {}) {
  svg.replaceChildren();
  const acab = (acabamentos && acabamentos.ambientes) || {}; // R03: piso pelo acabamentos.json, a mesma regra do 3D
  const presentes = new Set();
  // T9 (G1): em retrato o desenho gira 90 graus (eixo longo na vertical); os textos giram de volta e seguem legiveis.
  const raiz = el('g', rodar ? { transform: 'rotate(90)' } : {}, svg);
  svg.dataset.rotacao = rodar ? '90' : '0';
  const fonte = rodar ? 0.36 : 0.3;
  const texto = (x, y, extra = {}) => el('text', { x, y, 'text-anchor': 'middle', 'font-size': fonte, fill: '#1d2b36', 'font-family': 'system-ui, sans-serif', ...(rodar ? { transform: `rotate(-90 ${x} ${y})` } : {}), ...extra }, raiz);
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  const alcance = (x, y) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, -y); y1 = Math.max(y1, -y); };
  for (const c of casas) {
    const d = c.dados;
    el('polygon', { points: pts(d.lote_poly), fill: '#f4f1ea', stroke: '#8a8a80', 'stroke-width': 0.04, 'stroke-dasharray': '0.3 0.15' }, raiz);
    d.lote_poly.forEach(([x, y]) => alcance(x, y));
    for (const a of d.ambientes) {
      const tp = tipoPiso(a, acab);
      presentes.add(tp);
      el('polygon', { points: pts(a.poligono), fill: COR_PISO[tp] || '#eee', stroke: 'none', 'data-lote': d.lote, 'data-amb': a.nome, 'data-piso': tp }, raiz);
    }
    for (const m of d.moveis) {
      const est = { fill: 'none', stroke: '#7b7468', 'stroke-width': 0.02 };
      if (m.geom === 'linha') el('polyline', { points: pts(m.pontos), ...est }, raiz);
      else if (m.geom === 'polilinha') el('polygon', { points: pts(m.pontos), ...est, fill: m.fechada ? 'rgba(160,140,110,0.18)' : 'none' }, raiz);
      else if (m.geom === 'circulo') el('circle', { cx: m.centro[0], cy: -m.centro[1], r: m.raio, ...est }, raiz);
      else if (m.geom === 'elipse') {
        const [ex, ey] = m.eixo, rx = Math.hypot(ex, ey), ang = -Math.atan2(ey, ex) * 180 / Math.PI;
        el('ellipse', { cx: m.centro[0], cy: -m.centro[1], rx, ry: rx * m.razao, transform: `rotate(${ang} ${m.centro[0]} ${-m.centro[1]})`, ...est }, raiz);
      }
    }
    for (const p of d.paredes) {
      el('polygon', { points: pts(p.poligono), fill: p.tipo === 'mureta' ? '#8c8c8c' : '#2f2f2f', stroke: 'none' }, raiz);
    }
    for (const a of d.aberturas) {
      const g = el('g', { transform: `translate(${a.centro[0]} ${-a.centro[1]}) rotate(${-a.angulo * 180 / Math.PI})` }, raiz);
      const w = a.largura;
      if (a.tipo === 'portao') {
        el('line', { x1: -w / 2, y1: 0, x2: w / 2, y2: 0, stroke: '#555', 'stroke-width': 0.08, 'stroke-dasharray': '0.25 0.12' }, g);
        continue;
      }
      el('rect', { x: -w / 2, y: -0.09, width: w, height: 0.18, fill: '#fff', stroke: 'none' }, g);
      if (a.tipo === 'porta') {
        el('line', { x1: -w / 2, y1: 0, x2: w / 2, y2: 0, stroke: a.material === 'madeira' ? '#8b5a2b' : '#3b8fb0', 'stroke-width': 0.05 }, g);
      } else {
        for (const dy of [-0.05, 0, 0.05]) el('line', { x1: -w / 2, y1: dy, x2: w / 2, y2: dy, stroke: '#3b8fb0', 'stroke-width': 0.02 }, g);
      }
    }
    if (rotulos) {
      const usados = new Set();
      const quantos = {};
      for (const a of d.ambientes) quantos[a.nome] = (quantos[a.nome] || 0) + 1;
      const ordem = d.ambientes.map((a) => ({ a, ar: areaPoligono(a.poligono) })).sort((p, q) => q.ar - p.ar);
      // R03: permeavel total = soma de todo ambiente de grama da casa, escrito uma vez, no maior deles
      const gramados = ordem.filter(({ a }) => tipoPiso(a, acab) === 'grama');
      const permeavel = gramados.reduce((s, { a }) => s + a.area, 0);
      for (const { a } of ordem) {
        const [cx, cy] = centroide(a.poligono);
        // T9 (G1): no giro, ambiente estreito na tela (extensao em y) reduz a fonte para nao invadir o vizinho
        const larg = Math.max(...a.poligono.map((p) => p[1])) - Math.min(...a.poligono.map((p) => p[1]));
        const fa = rodar ? Math.max(0.22, Math.min(fonte, larg / (a.nome.length * 0.62))) : fonte;
        const t = texto(cx, -cy, { 'font-size': fa });
        const l1 = el('tspan', { x: cx, dy: -0.05, 'font-weight': 600 }, t);
        l1.textContent = rotulo(a.nome);
        const dividido = quantos[a.nome] > 1; // T9 (P1): trechos separados mostram a area de cada trecho (campo area do JSON)
        if (dividido || !usados.has(a.nome)) {
          const l2 = el('tspan', { x: cx, dy: 0.36, fill: '#4a5a66' }, t);
          l2.textContent = fmtArea(dividido ? a.area : (a.area_total ?? a.area));
        }
        if (gramados.length && a === gramados[0].a) {
          const l3 = el('tspan', { x: cx, dy: 0.34, fill: '#2f6b2f', 'font-size': fonte * 0.85 }, t);
          l3.textContent = `permeável total ${fmtArea(permeavel)}`;
        }
        usados.add(a.nome);
      }
      // T9 (G1): identificacao da casa/lote diretamente no desenho, do lado da rua
      if (c.rotulo) {
        const xs = d.lote_poly.map((p) => p[0]), ys = d.lote_poly.map((p) => p[1]);
        const lx = Math.max(...xs) + 1.5, ly = -(Math.min(...ys) + Math.max(...ys)) / 2;
        // "para baixo" na tela e +y no desenho normal e +x no desenho girado
        const dn = (v) => (rodar ? [lx + v, ly] : [lx, ly + v]);
        const g1 = texto(...dn(-0.1), { 'font-size': fonte * 1.5, 'font-weight': 700 });
        g1.textContent = c.rotulo;
        const g2 = texto(...dn(0.5), { 'font-size': fonte * 1.3, fill: '#4a5a66' });
        g2.textContent = `Lote ${c.lote}`;
      }
    }
  }
  const m = 1;
  if (rotulos) x1 += 1.9; // folga do lado da rua para o rotulo da casa
  // coordenadas finais do viewBox (apos o giro, x' = -y e y' = x)
  const [ax0, ax1, ay0, ay1] = rodar ? [-y1, -y0, x0, x1] : [x0, x1, y0, y1];
  const vb = [ax0 - m, ay0 - m, ax1 - ax0 + 2 * m, ay1 - ay0 + 2 * m];
  svg.setAttribute('viewBox', vb.join(' '));
  svg.dataset.vbInicial = vb.join(' ');
  svg.dataset.pisos = [...presentes].join(',');
  return vb;
}

/** Zoom por gesto (pinca, roda do mouse), arrasto e botoes. Mexe so no viewBox. */
export function ativarZoom(svg, { mais, menos, reset } = {}) {
  const vb = () => svg.getAttribute('viewBox').split(' ').map(Number);
  const set = (v) => svg.setAttribute('viewBox', v.join(' '));
  const base = () => svg.dataset.vbInicial.split(' ').map(Number);
  const zoom = (f, cx, cy) => {
    const [x, y, w, h] = vb();
    const b = base();
    const nw = Math.min(b[2] * 1.5, Math.max(b[2] / 12, w / f)), nh = nw * h / w;
    const fx = cx === undefined ? 0.5 : (cx - x) / w, fy = cy === undefined ? 0.5 : (cy - y) / h;
    set([x + (w - nw) * fx, y + (h - nh) * fy, nw, nh]);
  };
  if (mais) mais.addEventListener('click', () => zoom(1.5));
  if (menos) menos.addEventListener('click', () => zoom(1 / 1.5));
  if (reset) reset.addEventListener('click', () => set(base()));
  const paraSvg = (ev) => {
    const r = svg.getBoundingClientRect(), [x, y, w, h] = vb();
    const esc = Math.max(w / r.width, h / r.height);
    return [x + w / 2 + (ev.clientX - r.left - r.width / 2) * esc, y + h / 2 + (ev.clientY - r.top - r.height / 2) * esc, esc];
  };
  svg.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    const [cx, cy] = paraSvg(ev);
    zoom(ev.deltaY < 0 ? 1.15 : 1 / 1.15, cx, cy);
  }, { passive: false });
  const ptrs = new Map();
  let dist0 = 0;
  svg.addEventListener('pointerdown', (ev) => { svg.setPointerCapture(ev.pointerId); ptrs.set(ev.pointerId, [ev.clientX, ev.clientY]); dist0 = 0; });
  svg.addEventListener('pointermove', (ev) => {
    if (!ptrs.has(ev.pointerId)) return;
    const ant = ptrs.get(ev.pointerId);
    ptrs.set(ev.pointerId, [ev.clientX, ev.clientY]);
    if (ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (dist0) {
        const c = paraSvg({ clientX: (a[0] + b[0]) / 2, clientY: (a[1] + b[1]) / 2 });
        zoom(d / dist0, c[0], c[1]);
      }
      dist0 = d;
    } else {
      const esc = paraSvg(ev)[2];
      const [x, y, w, h] = vb();
      set([x - (ev.clientX - ant[0]) * esc, y - (ev.clientY - ant[1]) * esc, w, h]);
    }
  });
  const fim = (ev) => { ptrs.delete(ev.pointerId); dist0 = 0; };
  svg.addEventListener('pointerup', fim);
  svg.addEventListener('pointercancel', fim);
}

/** Minimapa do tour: contorno das casas e um ponto na posicao atual. */
export function minimapa(svg, casas, acabamentos = null) {
  desenharPlanta(svg, casas, { rotulos: false, acabamentos });
  const ponto = el('circle', { r: 0.55, fill: '#e0342b', stroke: '#fff', 'stroke-width': 0.15, cx: -100, cy: -100 }, svg);
  return (x, y) => { ponto.setAttribute('cx', x); ponto.setAttribute('cy', -y); };
}

/** R03: legenda dos pisos presentes na planta (mesmas cores do desenho e do 3D). */
export function legendaPisos(caixa, svg) {
  caixa.replaceChildren();
  for (const tp of (svg.dataset.pisos || '').split(',').filter(Boolean)) {
    const cor = COR_PISO[tp] || '#eee';
    const item = document.createElement('span');
    item.dataset.piso = tp;
    item.dataset.cor = cor;
    const q = document.createElement('i');
    q.style.background = cor;
    item.append(q, NOME_PISO[tp] || tp);
    caixa.appendChild(item);
  }
}
