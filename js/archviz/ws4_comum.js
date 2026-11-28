// ARCHVIZ WS4: utilitarios comuns do entorno e da noite. Sem efeito colateral ao importar; so three core.
import * as THREE from 'three';

export const DURACAO_NOITE = 0.8;      // s, transicao dia <-> noite
export const KELVIN_MIN = 2700, KELVIN_MAX = 3000;

/** PRNG deterministico (mulberry32): a mesma semente sempre gera o mesmo paisagismo. */
export function prng(semente) {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Temperatura de cor (K, aproximacao de corpo negro) -> THREE.Color. */
export function kelvinParaCor(k) {
  const t = k / 100;
  const r = 255;
  const g = Math.min(255, Math.max(0, 99.4708025861 * Math.log(t) - 161.1195681661));
  const b = t >= 66 ? 255 : t <= 19 ? 0 : Math.min(255, Math.max(0, 138.5177312231 * Math.log(t - 10) - 305.0447927307));
  return new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
}

/** Fonte quente das luminarias: 2800 K, dentro da faixa 2700-3000 K pedida. */
export const COR_QUENTE = kelvinParaCor(2800);

export const suave = (t) => t * t * (3 - 2 * t);
export const mistura = (a, b, t) => a + (b - a) * t;

/** Transicao com relogio proprio (a pagina so redesenha sob demanda): `valor` vai a `alvo` em `duracao` s. */
export function criarTransicao(inicial = 0, duracao = DURACAO_NOITE, relogio = () => performance.now()) {
  let de = inicial, para = inicial, t0 = 0, atual = inicial;
  return {
    alvo(v) { v = Number(v); if (v === para) return; de = atual; para = v; t0 = relogio(); },
    /** devolve o valor suavizado e se ainda anima */
    passo() {
      if (atual === para) return { valor: atual, animando: false };
      const f = Math.min(1, (relogio() - t0) / (duracao * 1000));
      atual = f >= 1 ? para : mistura(de, para, suave(f));
      return { valor: atual, animando: f < 1 };
    },
    valor: () => atual,
    forcar(v) { de = para = atual = Number(v); },
  };
}

export const semRaycast = (o) => { o.raycast = () => {}; return o; };

/** Poligono (lista de [x,y]) contem o ponto? */
export function dentroPoligono(x, y, pol) {
  let dentro = false;
  for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) {
    const [xi, yi] = pol[i], [xj, yj] = pol[j];
    if (((yi > y) !== (yj > y)) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

export function distSegmento(x, y, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)) : 0;
  return Math.hypot(x - (a[0] + t * dx), y - (a[1] + t * dy));
}

export function distBorda(x, y, pol, filtro = () => true) {
  let d = Infinity;
  for (let i = 0; i < pol.length; i++) {
    const a = pol[i], b = pol[(i + 1) % pol.length];
    if (filtro(a, b)) d = Math.min(d, distSegmento(x, y, a, b));
  }
  return d;
}

/** Aceita [{lote, dados}], [dados] ou {lote: dados}. Devolve [{lote, d}]. */
export function normalizarCasas(dadosCasas) {
  const lista = Array.isArray(dadosCasas) ? dadosCasas : Object.entries(dadosCasas || {}).map(([lote, dados]) => ({ lote, dados }));
  return lista.map((c) => {
    const d = c.dados || c;
    return { lote: String(c.lote ?? d.lote), d };
  });
}

/** Selo "ilustrativo" em sprite (so no navegador; sem document devolve null). */
export function criarSelo(texto, escala = 1) {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 128;
  const c = cv.getContext('2d');
  c.fillStyle = 'rgba(20,24,28,0.74)';
  c.beginPath(); c.roundRect(4, 4, 504, 120, 40); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.65)'; c.lineWidth = 3; c.stroke();
  c.fillStyle = '#ffffff'; c.font = '600 58px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(texto, 256, 66);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, fog: false, toneMapped: false, depthWrite: false }));
  s.scale.set(3.2 * escala, 0.8 * escala, 1);
  s.name = 'ws4_selo';
  s.userData = { selo: 'ilustrativo', superficie: 'plastico' };
  semRaycast(s);
  return s;
}
