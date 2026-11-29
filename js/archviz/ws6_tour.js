import { iniciarTour } from '../tour.js';
import { centroide, fmtArea } from '../planta.js';
import { limites, paraThree } from './ws6_geometria.js';

const roteiros = [
  ['fachada', 'Implantação/Fachada', 'A fachada apresenta o acesso e a implantação junto à rua.', true],
  ['solar', 'Estudo Solar', 'Vista elevada para observar a incidência do sol e as sombras nos lotes.', true],
  ['garagem', 'Garagem', 'Área coberta de garagem.', true],
  ['sala-cozinha', 'Sala/Cozinha Integrada', 'Estar e cozinha compartilham o mesmo ambiente.', false],
  ['quartos', 'Área Íntima/Quartos', 'Vista de um dos quartos da residência.', false],
  ['cobertura', 'Engenharia de Cobertura/Calhas', 'Vista das águas da cobertura, calhas e arremates.', true],
];

function vistasExternas(casas, id) {
  const [x0, y0, x1, y1] = limites(casas.flatMap(({ dados }) => dados.lote_poly));
  const y = (y0 + y1) / 2;
  const cobertura = casas.map(({ dados }) => dados.cobertura);
  if (id === 'fachada') {
    return { alvo: [x1, y, 1.6], direcao: [1, -0.12, 0.17], caixa: [x1 - 1.7, y0, 0, x1, y1, 3.2] };
  }
  const topo = Math.max(...cobertura.map((c) => c.paredao.z_topo));
  if (id === 'solar') {
    return { alvo: [(x0 + x1) / 2, y, topo + 0.1], direcao: [0.65, -0.55, 1.25], caixa: [x0, y0, 0, x1, y1, topo] };
  }
  const calhas = cobertura.map((c) => c.calha_frontal);
  const minY = Math.min(...calhas.flatMap((c) => [c.y0, c.y1]));
  const maxY = Math.max(...calhas.flatMap((c) => [c.y0, c.y1]));
  const x = calhas.reduce((soma, calha) => soma + calha.x, 0) / calhas.length;
  const alturaCalhas = Math.max(...calhas.map((c) => c.z));
  return {
    alvo: [x, (minY + maxY) / 2, alturaCalhas + 0.55],
    direcao: [0.95, -0.45, 0.84],
    caixa: [x0, y0, Math.min(...calhas.map((c) => c.z)), x1, y1, topo],
  };
}

// Enquadra os oito cantos da caixa no aspecto e no campo correntes da câmera.
function enquadrar({ alvo, direcao, caixa }, { aspect = 1.5, fov = 42 } = {}) {
  const norma = (v) => v.map((n) => n / Math.hypot(...v));
  const dot = (a, b) => a.reduce((s, n, i) => s + n * b[i], 0);
  const fim = norma(direcao);
  const direita = norma([-fim[1], fim[0], 0]);
  const cima = [-fim[2] * direita[1], fim[2] * direita[0], fim[0] * direita[1] - fim[1] * direita[0]];
  const tv = Math.tan(fov * Math.PI / 360) * 0.86;
  const th = tv * aspect * (aspect < 1 ? 1.1 : 1);
  let distancia = 3;
  for (const x of [caixa[0], caixa[3]]) {
    for (const y of [caixa[1], caixa[4]]) {
      for (const z of [caixa[2], caixa[5]]) {
        const p = [x - alvo[0], y - alvo[1], z - alvo[2]];
        distancia = Math.max(distancia, dot(p, fim) + Math.max(Math.abs(dot(p, direita)) / th, Math.abs(dot(p, cima)) / tv));
      }
    }
  }
  return { pos: alvo.map((v, i) => v + distancia * fim[i]), alvo };
}

function vistaTema(id, ambiente, lote) {
  const [x0, , x1] = limites(ambiente.poligono);
  const espelhar = (y) => lote === '03' ? y : -y;
  const centro = centroide(ambiente.poligono);
  const pose = (x, y, az, piso = 0) => ({
    pos: [x, espelhar(y), 1.65 + piso], alvo: [...centro, az],
  });
  if (id === 'garagem') {
    return pose(x1 - 0.27, Math.abs(centro[1]) + 0.9, 1.38, -0.02);
  }
  if (id === 'sala-cozinha') {
    // As plantas são diferentes: a bancada fica na lateral de cada sala integrada.
    return lote === '03' ? pose(x0 + 0.38, 0.4, 1.12)
      : pose(x1 - 0.58, 0.42, 1.16);
  }
  return pose(x1 - 0.25, 3.42, 0.70);
}

export function montarParadasArchviz(casas) {
  if (!casas.length) return [];
  return roteiros.map(([id, titulo, legendaBase, telhado]) => {
    const externa = id === 'fachada' || id === 'solar' || id === 'cobertura';
    const casa = externa ? null : casas[(id === 'sala-cozinha' ? 1 : 0) % casas.length];
    const ambiente = casa?.dados.ambientes.find(({ nome }) => {
      if (id === 'garagem') return nome === 'Garagem';
      if (id === 'sala-cozinha') return nome === 'Cozinha/Sala';
      return nome === 'Quarto 1';
    });
    const area = id === 'garagem' ? (ambiente.area_total ?? ambiente.area) : null;
    const vista = externa ? vistasExternas(casas, id) : vistaTema(id, ambiente, casa.lote);
    const [cx, cy] = vista.alvo;
    const legenda = area == null ? legendaBase : `Área coberta de ${fmtArea(area)}${casas.length > 1 ? ' nesta casa' : ''}.`;
    const lotes = casa ? [casa.lote] : casas.map(({ lote }) => lote);
    return {
      id, nome: area == null ? titulo : `${titulo} ${fmtArea(area)}`, legenda, area, telhado,
      ambiente: ambiente?.nome ?? null, lote: casa?.lote ?? (casas.length === 1 ? casas[0].lote : 'ambas'),
      lotes, rotuloCasa: casa?.rotulo ?? casas.map(({ rotulo }) => rotulo).join(' e '),
      cx, cy, vista,
    };
  });
}

export function poseParada(parada, camera) {
  return parada.vista.caixa ? enquadrar(parada.vista, camera) : parada.vista;
}

/** Reutiliza a reprodução, pausa, avanço manual e voo amortecido do tour publicado. */
export function criarTourArchviz(ctx) {
  const paradas = montarParadasArchviz(ctx.casas);
  let controle;
  const api = {
    paradas,
    iniciar() {
      controle?.parar();
      controle = null;
      if (paradas.length) controle = iniciarTour({
        ...ctx,
        controls: { target: ctx.controls.target, update: () => ctx.camera.lookAt(ctx.controls.target) },
        posicaoCamera: (p) => {
          const { pos, alvo } = poseParada(p, ctx.camera);
          return { pos: paraThree(pos), alvo: paraThree(alvo) };
        },
        aoMostrar: (p, i, total) => ctx.aoMostrar?.(p, i, total),
      }, paradas);
      return api;
    },
    parar: () => controle?.parar(),
    proximo: () => controle?.proximo(),
    anterior: () => controle?.anterior(),
    pausar: () => controle?.pausar(),
    reproduzir: () => controle?.reproduzir(),
    get ativo() { return controle?.ativo ?? false; },
    get tocando() { return controle?.tocando ?? false; },
    get voando() { return controle?.voando ?? false; },
  };
  return api;
}

