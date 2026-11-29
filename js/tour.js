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
 *        aoMostrar(parada, indice, total), renderizar(), duracao (ms por ambiente), aoTerminar(),
 *        aoEstado(tocando) (R03: reproducao automatica com pausa) }
 */
export function iniciarTour(ctx, paradas) {
  const duracao = ctx.duracao ?? 4000;
  const voo = Math.min(1500, duracao * 0.5);
  let i = -1, ativo = true, raf = 0, timer = 0, chegada = 0, tocando = true, voando = false;

  function ir(n) {
    if (!ativo) return;
    clearTimeout(timer);
    clearTimeout(chegada);
    cancelAnimationFrame(raf);
    i = (n + paradas.length) % paradas.length;
    const p = paradas[i];
    const dest = ctx.posicaoCamera(p);
    const ini = { pos: ctx.camera.position.toArray(), alvo: ctx.controls.target.toArray() };
    const t0 = performance.now();
    voando = true;
    ctx.aoMostrar(p, i, paradas.length);
    const aplicar = (t) => {
      ctx.camera.position.set(...ini.pos.map((v, k) => v + (dest.pos[k] - v) * t));
      ctx.controls.target.set(...ini.alvo.map((v, k) => v + (dest.alvo[k] - v) * t));
      ctx.controls.update();
      ctx.renderizar();
    };
    const concluir = () => {
      clearTimeout(chegada);
      cancelAnimationFrame(raf);
      voando = false;
      aplicar(1);
    };
    const passo = () => {
      const t = (performance.now() - t0) / voo;
      if (t >= 1) { concluir(); return; }
      aplicar(suave(t));
      raf = requestAnimationFrame(passo);
    };
    // O prazo do voo também vale quando o navegador demora a entregar o próximo quadro.
    chegada = setTimeout(concluir, Math.max(0, voo - (performance.now() - t0)));
    raf = requestAnimationFrame(passo);
    agendar();
  }
  // R03 27/11: a troca automatica so corre com a reproducao ligada; em pausa a parada fica ate o usuario navegar ou retomar
  function agendar() {
    clearTimeout(timer);
    if (!tocando) return;
    timer = setTimeout(() => {
      if (!ativo) return;
      if (i + 1 >= paradas.length) { parar(); ctx.aoTerminar && ctx.aoTerminar(); } else ir(i + 1);
    }, duracao);
  }
  function tocar(on) {
    if (!ativo || tocando === on) return;
    tocando = on;
    agendar();
    ctx.aoEstado && ctx.aoEstado(tocando);
  }
  function parar() {
    ativo = false;
    clearTimeout(timer);
    clearTimeout(chegada);
    cancelAnimationFrame(raf);
  }
  ir(0);
  return {
    proximo: () => { if (ativo) ir(i + 1); },
    anterior: () => { if (ativo) ir(i - 1); },
    parar,
    pausar: () => tocar(false),
    reproduzir: () => tocar(true),
    get tocando() { return ativo && tocando; },
    get voando() { return ativo && voando; }, // R03: camera em movimento entre duas paradas
    get ativo() { return ativo; },
  };
}
