// Tour por ambiente: uma parada por nome de ambiente de cada casa (Quintal, que tem dois poligonos, vira uma parada).
import { centroide, areaPoligono } from './planta.js';

export function montarParadas(casas) {
  const paradas = [];
  for (const c of casas) {
    const porNome = new Map();
    for (const a of c.dados.ambientes) {
      const ar = areaPoligono(a.poligono);
      const atual = porNome.get(a.nome);
      if (!atual || ar > atual.ar) porNome.set(a.nome, { ar, a });
    }
    for (const [nome, { a }] of porNome) {
      const [cx, cy] = centroide(a.poligono);
      const xs = a.poligono.map((p) => p[0]), ys = a.poligono.map((p) => p[1]);
      paradas.push({ lote: c.lote, rotuloCasa: c.rotulo, nome, area: a.area_total ?? a.area, cx, cy, poligono: a.poligono, caixa: [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)] });
    }
  }
  return paradas;
}

const suave = (t) => t * t * (3 - 2 * t);

/**
 * ctx: { camera, controls, posicaoCamera(parada)->{pos:[x,y,z],alvo:[x,y,z]} (coordenadas do three),
 *        aoMostrar(parada, indice, total), renderizar(), duracao (ms por ambiente), aoTerminar() }
 */
export function iniciarTour(ctx, paradas) {
  const duracao = ctx.duracao ?? 3000;
  const voo = Math.min(1500, duracao * 0.5);
  let i = -1, ativo = true, raf = 0, timer = 0;

  function ir(n) {
    if (!ativo) return;
    clearTimeout(timer);
    cancelAnimationFrame(raf);
    i = (n + paradas.length) % paradas.length;
    const p = paradas[i];
    const dest = ctx.posicaoCamera(p);
    const ini = { pos: ctx.camera.position.toArray(), alvo: ctx.controls.target.toArray() };
    const t0 = performance.now();
    ctx.aoMostrar(p, i, paradas.length);
    const passo = (agora) => {
      if (!ativo) return;
      const t = suave(Math.min(1, (agora - t0) / voo));
      ctx.camera.position.set(...ini.pos.map((v, k) => v + (dest.pos[k] - v) * t));
      ctx.controls.target.set(...ini.alvo.map((v, k) => v + (dest.alvo[k] - v) * t));
      ctx.controls.update();
      ctx.renderizar();
      if (t < 1) raf = requestAnimationFrame(passo);
    };
    raf = requestAnimationFrame(passo);
    timer = setTimeout(() => {
      if (!ativo) return;
      if (i + 1 >= paradas.length) { parar(); ctx.aoTerminar && ctx.aoTerminar(); } else ir(i + 1);
    }, duracao);
  }
  function parar() {
    ativo = false;
    clearTimeout(timer);
    cancelAnimationFrame(raf);
  }
  ir(0);
  return {
    proximo: () => { if (ativo) ir(i + 1); },
    anterior: () => { if (ativo) ir(i - 1); },
    parar,
    get ativo() { return ativo; },
  };
}
