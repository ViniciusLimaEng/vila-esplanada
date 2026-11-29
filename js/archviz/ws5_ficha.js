import { centroide, fmtArea } from '../planta.js';

const LOTES = [
  { lote: '03', casa: 'Casa 1' },
  { lote: '03A', casa: 'Casa 2' },
];
const NOMES = {
  Circulacao: 'Circulação',
  'Cozinha/Sala': 'Cozinha / Sala',
  'A. Servico': 'Área de serviço',
  'Area descoberta': 'Área descoberta',
};
const MEMORIAL = [
  ['paleta', 'Acabamentos internos'],
  ['fachada', 'Fachada'],
  ['bancadas', 'Bancadas e tanque'],
  ['esquadrias', 'Esquadrias'],
  ['cobertura', 'Cobertura'],
  ['calhas', 'Calhas'],
];
function criar(tag, texto, atributos = {}) {
  const el = document.createElement(tag);
  if (texto) el.textContent = texto;
  for (const [nome, valor] of Object.entries(atributos)) el.setAttribute(nome, valor);
  return el;
}

export function montarFicha(gaveta, dadosCasas, acabamentos) {
  const secoes = new Map();
  const marcadores = [];
  gaveta.append(criar('h3', 'Quadro de áreas'));
  for (const { lote, casa } of LOTES) {
    const dados = dadosCasas.map((c) => c.dados ?? c).find((d) => d.lote === lote);
    if (!dados) continue;
    const secao = criar('section');
    secao.append(criar('h4', `${casa} - Lote ${lote}`));
    const tabela = criar('table', '', { 'aria-label': `Áreas de ${casa} - Lote ${lote}` });
    const corpo = criar('tbody');
    const linhas = new Set();
    for (const a of dados.ambientes) {
      const area = a.area_total ?? a.area;
      if (!Number.isFinite(area)) continue;
      const nome = NOMES[a.nome] ?? a.nome;
      const piso = acabamentos?.ambientes?.[a.nome]?.piso;
      if (!linhas.has(nome)) {
        const linha = criar('tr');
        linha.append(criar('th', nome, { scope: 'row' }), criar('td', fmtArea(area)));
        corpo.append(linha);
        linhas.add(nome);
      }
      marcadores.push({ lote, nome, area, piso, ponto: [...centroide(a.poligono), 0.85] });
    }
    tabela.append(corpo);
    secao.append(tabela);
    gaveta.append(secao);
    secoes.set(lote, secao);
  }
  const memorial = criar('section');
  memorial.append(criar('h3', 'Memorial descritivo'));
  const lista = criar('dl');
  for (const [chave, rotulo] of MEMORIAL) {
    const descricao = acabamentos?.elementos?.[chave];
    if (descricao) lista.append(criar('dt', rotulo), criar('dd', descricao));
  }
  memorial.append(lista);
  gaveta.append(memorial, criar('p', 'Vinícius Lima · Engenharia Civil', { class: 'ws5-assinatura' }));
  return { secoes, marcadores };
}


// O painel leve começa após o cabeçalho e termina antes dos controles da vista.
export function ajustarFichaLeve(corpo) {
  const cabecalho = corpo.closest('header');
  const quadro = document.getElementById('quadro3d');
  const planta = document.getElementById('svgPlanta');
  const sol = document.getElementById('painelSol');
  const joy = document.getElementById('joy');
  const ajustar = () => {
    const topo = cabecalho.getBoundingClientRect().bottom + 6;
    const fim = Math.min(...[quadro, planta, sol, joy].flatMap((el) => {
      const { top, bottom, height } = el.getBoundingClientRect();
      if (!height) return [];
      return el === sol || el === joy ? [top] : [bottom];
    }), document.documentElement.clientHeight);
    corpo.style.setProperty('--ws5-ficha-topo', `${topo}px`);
    corpo.style.setProperty('--ws5-ficha-altura', `${Math.max(0, fim - topo - 6)}px`);
  };
  const observar = new ResizeObserver(ajustar);
  for (const el of [cabecalho, quadro, planta, sol, joy]) observar.observe(el);
  ajustar();
  return () => observar.disconnect();
}
