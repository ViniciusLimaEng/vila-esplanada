import { centroide } from '../planta.js';

export const paraThree = ([x, y, z]) => [x, z, -y];

export function limites(poligono) {
  const xs = poligono.map(([x]) => x), ys = poligono.map(([, y]) => y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

export function dentro([x, y], poligono) {
  let contido = false;
  for (let i = 0, j = poligono.length - 1; i < poligono.length; j = i++) {
    const [ax, ay] = poligono[j], [bx, by] = poligono[i];
    if ((ay > y) !== (by > y) && x < ax + (y - ay) * (bx - ax) / (by - ay)) contido = !contido;
  }
  return contido;
}

function distanciaBorda([x, y], poligono) {
  return Math.min(...poligono.map(([ax, ay], i) => {
    const [bx, by] = poligono[(i + 1) % poligono.length];
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - ax - t * dx, y - ay - t * dy);
  }));
}

export function vistaInterior(ambiente, lote, nivel = 0, alturaAlvo = 0.8) {
  const pol = ambiente.poligono;
  const [x0, y0, x1, y1] = limites(pol);
  const candidatos = [centroide(pol)];
  for (const fx of [0.08, 0.2, 0.35, 0.5, 0.65, 0.8, 0.92]) {
    for (const fy of [0.08, 0.2, 0.35, 0.5, 0.65, 0.8, 0.92]) {
      candidatos.push([x0 + (x1 - x0) * fx, y0 + (y1 - y0) * fy]);
    }
  }
  const validos = candidatos.filter((p) => dentro(p, pol) && dentro(p, lote))
    .map((p) => ({ p, folga: Math.min(distanciaBorda(p, pol), distanciaBorda(p, lote)) }))
    .sort((a, b) => b.folga - a.folga);
  const centro = validos[0]?.p;
  if (!centro) return null;
  const livres = validos.filter(({ p, folga }) => {
    const dist = Math.hypot(p[0] - centro[0], p[1] - centro[1]);
    if (folga < Math.min(0.22, validos[0].folga)) return false;
    const passos = Math.ceil(dist / 0.08);
    for (let i = 1; i < passos; i++) {
      const meio = centro.map((v, k) => v + (p[k] - v) * i / passos);
      if (!dentro(meio, pol) || !dentro(meio, lote)) return false;
    }
    return true;
  }).map(({ p }) => ({ p, dist: Math.hypot(p[0] - centro[0], p[1] - centro[1]) }))
    .sort((a, b) => b.dist - a.dist);
  const de = livres[0]?.p ?? centro;
  const pos = [...de, nivel + 1.65];
  const alvo = [...centro, nivel + alturaAlvo];
  return { pos, alvo };
}


export function vistaBanheiro(ambiente) {
  const [x0, y0, x1, y1] = limites(ambiente.poligono);
  const s = y0 < 0 ? -1 : 1;
  const inicio = s > 0 ? y0 : -y1;
  const largura = y1 - y0;
  return {
    pos: [x0 + 0.12, s * (inicio + 0.09), 2.49],
    alvo: [x1 - 0.33, s * (inicio + largura * 0.285), 0.55],
  };
}
