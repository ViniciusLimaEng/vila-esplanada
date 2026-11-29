import { fmtArea } from '../planta.js';
import { montarFicha } from './ws5_ficha.js';
import { SELO_ILUSTRATIVO, visibilidadeCobertura } from './ws5_camadas.js';
import { montarBaixarDepois } from './ws5_rede.js';

const LOTES = [
  { lote: '03', casa: 'Casa 1' },
  { lote: '03A', casa: 'Casa 2' },
];
const CAMADAS = [
  ['cobertura', 'Cobertura & Calhas'],
  ['hidro', 'Hidro'],
  ['estrutural', 'Estrutural'],
  ['eletrico', 'Elétrico'],
];
const ICONES = {
  cubo: 'M12 2 3 7v10l9 5 9-5V7l-9-5ZM3 7l9 5 9-5m-9 5v10',
  planta: 'M3 3h18v18H3zM3 11h8V3m0 18v-5h10m-5 0v-5h5',
  controles: 'M4 7h16M4 17h16M8 4v6m8 4v6',
  ficha: 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h7m-7 4h7',
  fechar: 'm5 5 14 14M19 5 5 19',
  ponto: 'M12 22s7-7.2 7-13a7 7 0 1 0-14 0c0 5.8 7 13 7 13Zm0-10a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
};
const SVG = 'http://www.w3.org/2000/svg';

function criar(tag, texto, atributos = {}) {
  const el = document.createElement(tag);
  if (texto) el.textContent = texto;
  for (const [nome, valor] of Object.entries(atributos)) el.setAttribute(nome, valor);
  return el;
}

function botao(texto, id, acao, icone) {
  const b = criar('button', '', { type: 'button', id });
  if (icone) {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', ICONES[icone]);
    svg.append(path);
    b.append(svg);
  }
  b.append(texto);
  b.addEventListener('click', acao);
  return b;
}

function selecao(id, rotulo, opcoes, acao) {
  const select = criar('select', '', { id, 'aria-label': rotulo });
  for (const [valor, texto] of opcoes) select.append(criar('option', texto, { value: valor }));
  select.addEventListener('change', () => acao(select.value));
  return select;
}

/**
 * estado: {lote, modo, camadas, telhado, noite, data, aba} + campos opcionais de UI.
 * comandos: ações do integrador e dadosCasas/acabamentos já carregados.
 */
export function montarHUD(elemento, estado, comandos) {
  elemento.classList.add('ws5-cena');
  const hud = criar('div', '', { class: 'ws5-hud' });
  const barra = criar('nav', '', { class: 'ws5-barra ws5-vidro', 'aria-label': 'Visualizador' });
  const aba3d = botao('3D', 'abaPlanta3d', () => comandos.mostrarAba('3d'), 'cubo');
  const abaPlanta = botao('Planta', 'abaPlanta', () => comandos.mostrarAba('planta'), 'planta');
  const mais = botao('Controles', 'ws5-controles', () => alternarPainel(painel), 'controles');
  const ficha = botao('Ficha', 'ws5-ficha', () => alternarPainel(gaveta), 'ficha');
  const painel = criar('section', '', { id: 'ws5-painel', class: 'ws5-painel ws5-vidro', 'aria-label': 'Controles do visualizador', hidden: '' });
  const gaveta = criar('aside', '', { id: 'ws5-gaveta', class: 'ws5-gaveta ws5-vidro', 'aria-labelledby': 'ws5-gaveta-titulo', tabindex: '0', hidden: '' });
  const legenda = criar('div', '', { class: 'ws5-legenda ws5-vidro', role: 'status', hidden: '' });
  const camadaPontos = criar('div', '', { class: 'ws5-pontos' });
  const detalhes = criar('div', '', { class: 'ws5-detalhes', tabindex: '-1', role: 'status', hidden: '' });
  mais.setAttribute('aria-controls', painel.id);
  ficha.setAttribute('aria-controls', gaveta.id);
  mais.setAttribute('aria-expanded', 'false');
  ficha.setAttribute('aria-expanded', 'false');
  const abas = criar('div', '', { class: 'ws5-abas', role: 'tablist', 'aria-label': 'Vista' });
  for (const [aba, b, vista] of [['3d', aba3d, 'vista3d'], ['planta', abaPlanta, 'vistaPlanta']]) {
    b.dataset.aba = aba;
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-controls', vista);
    b.addEventListener('keydown', (evento) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(evento.key)) return;
      const destino = { Home: aba3d, End: abaPlanta }[evento.key] ?? (b === aba3d ? abaPlanta : aba3d);
      if (destino.disabled) return;
      evento.preventDefault();
      destino.click();
      destino.focus();
    });
  }
  abas.append(aba3d, abaPlanta);
  barra.append(abas, mais, ficha);
  hud.append(camadaPontos, legenda, barra, painel, gaveta);
  elemento.append(hud);
  const quadro = elemento.querySelector('#quadro3d');
  const joy = elemento.querySelector('#joy');
  const planta = elemento.querySelector('#svgPlanta');
  const limites = new ResizeObserver(() => {
    const cena = elemento.getBoundingClientRect();
    const canvas = (estado.aba === '3d' ? quadro : planta)?.getBoundingClientRect();
    const joystick = joy?.getBoundingClientRect();
    const limite = joystick?.height ? Math.min(canvas.bottom, joystick.top) : canvas?.bottom;
    if (canvas?.height) {
      hud.style.setProperty('--ws5-limite', `${Math.max(0, cena.bottom - limite)}px`);
    }
    atualizarPontos();
  });
  for (const observado of [elemento, quadro, planta, joy]) {
    if (observado) limites.observe(observado);
  }

  let aberto;
  let focoAnterior;
  let mostraPontos = false;
  const fechePainel = botao('Fechar', 'ws5-fechar-painel', () => abrirPainel(null), 'fechar');
  const fecheFicha = botao('Fechar', 'ws5-fechar-ficha', () => abrirPainel(null), 'fechar');
  const tituloGaveta = criar('h2', 'Ficha técnica', { id: 'ws5-gaveta-titulo' });
  gaveta.append(tituloComBotao(tituloGaveta, fecheFicha), detalhes);
  painel.append(tituloComBotao(criar('h2', 'Controles'), fechePainel));

  function tituloComBotao(titulo, b) {
    const cabecalho = criar('div', '', { class: 'ws5-painel-topo' });
    cabecalho.append(titulo, b);
    return cabecalho;
  }

  function abrirPainel(alvo, origem) {
    if (alvo && origem) focoAnterior = origem;
    if (alvo !== gaveta) {
      detalhes.hidden = true;
      detalhes.textContent = '';
    }
    aberto = alvo;
    painel.hidden = alvo !== painel;
    gaveta.hidden = alvo !== gaveta;
    mais.setAttribute('aria-expanded', String(alvo === painel));
    ficha.setAttribute('aria-expanded', String(alvo === gaveta));
    atualizar();
    if (alvo) {
      alvo.scrollTop = 0;
      (alvo === gaveta ? fecheFicha : fechePainel).focus();
    } else if (focoAnterior?.isConnected && !focoAnterior.hidden) {
      focoAnterior.focus();
    }
  }

  function alternarPainel(alvo) {
    abrirPainel(aberto === alvo ? null : alvo, alvo === painel ? mais : ficha);
  }

  hud.addEventListener('keydown', (evento) => {
    if (evento.key === 'Escape' && aberto) {
      evento.preventDefault();
      abrirPainel(null);
    }
  });

  const casas = criar('div', '', { id: 'selCasa', class: 'ws5-grade', role: 'group', 'aria-label': 'Casa' });
  const botoesCasa = [...LOTES.map(({ lote, casa }) => [lote, casa]), ['ambas', 'Ambas']].map(([lote, rotulo]) => {
    const b = botao(rotulo, `ws5-casa-${lote}`, () => comandos.escolherCasa(lote));
    b.dataset.casa = lote === 'ambas' ? lote : lote === '03' ? '1' : '2';
    casas.append(b);
    return [lote, b];
  });

  const grade3d = criar('div', '', { id: 'ferramentas3d', class: 'ws5-grade' });
  const telhado = botao('Telhado', 'btnTelhado', () => {
    const visivel = !visibilidadeCobertura(estado);
    if (estado.modo === 'engenharia') comandos.definirCamada('cobertura', visivel);
    else comandos.definirTelhado(visivel);
  });
  function iniciar3d(acao) {
    abrirPainel(null);
    comandos[acao]();
  }
  const calhas = botao('Calhas', 'btnCalhas', () => iniciar3d('vistaCalhas'));
  const tour = botao('Tour', 'btnTour', () => iniciar3d('comecarTour'));
  const caminhar = botao('Caminhar', 'btnCaminhar', () => iniciar3d('ligarCaminhar'));
  const pontos = botao('Hotspots 3D', 'ws5-botao-pontos', () => {
    mostraPontos = !mostraPontos;
    atualizar();
    if (mostraPontos) abrirPainel(null);
  });
  grade3d.append(telhado, calhas, tour, caminhar, pontos);
  const opcoesAcab = comandos.opcoesAcabamentos;
  const acabamento = opcoesAcab?.length
    ? selecao('selAcab', 'Opção de acabamento', opcoesAcab.map(({ id, nome }) => [id, nome]), comandos.definirAcabamento)
    : null;

  const zoom = criar('div', '', { class: 'ws5-grade', role: 'group', 'aria-label': 'Zoom' });
  for (const [id, rotulo, acao] of [['zMais', '+', 'mais'], ['zMenos', '−', 'menos'], ['zReset', 'Tudo', 'reset']]) {
    const b = botao(rotulo, id, () => comandos.zoom(acao));
    b.setAttribute('aria-label', { mais: 'Aproximar', menos: 'Afastar', reset: 'Ver tudo' }[acao]);
    zoom.append(b);
  }

  const btnSol = botao('Sol', 'btnSol', () => {
    sol.hidden = !sol.hidden;
    btnSol.setAttribute('aria-expanded', String(!sol.hidden));
  });
  btnSol.setAttribute('aria-controls', 'solCorpo');
  btnSol.setAttribute('aria-expanded', 'false');
  const sol = criar('div', '', { id: 'solCorpo', class: 'ws5-sol', hidden: '' });
  const data = selecao('solData', 'Data solar', [
    ['12-21', '21/12 · solstício de verão'], ['06-21', '21/06 · solstício de inverno'],
    ['03-20', '20/03 · equinócio'], ['09-23', '23/09 · equinócio'],
  ], comandos.definirDataSolar);
  const hora = criar('input', '', { id: 'solHora', type: 'range', min: 6, max: 18, step: 0.25, 'aria-label': 'Hora do dia' });
  hora.addEventListener('input', () => comandos.definirHoraSolar(Number(hora.value)));
  const info = criar('output', '', { id: 'solInfo', for: 'solHora' });
  const noite = botao('Noite', 'solNoite', () => comandos.aplicarNoite(!estado.noite));
  sol.append(data, hora, info, noite);

  const modo = selecao('ws5-modo', 'Modo de visualização', [
    ['arquitetura', 'Arquitetura'], ['engenharia', 'Engenharia'],
  ], comandos.definirModo);
  const engenharia = criar('div', '', { class: 'ws5-camadas', role: 'group', 'aria-label': 'Camadas de engenharia' });
  const botoesCamadas = CAMADAS.map(([chave, rotulo]) => {
    const b = botao(rotulo, `ws5-camada-${chave}`, () => comandos.definirCamada(chave, !estado.camadas?.[chave]));
    if (chave !== 'cobertura') b.append(criar('small', SELO_ILUSTRATIVO));
    engenharia.append(b);
    return [chave, b];
  });
  painel.append(casas, grade3d);
  if (acabamento) painel.append(acabamento);
  painel.append(zoom, btnSol, sol, modo, engenharia);
  const { secoes, marcadores } = montarFicha(gaveta, comandos.dadosCasas ?? [], comandos.acabamentos);
  if (comandos.baixarCompleto) montarBaixarDepois(gaveta, comandos.baixarCompleto, { totalBytes: comandos.totalBytes });

  const hotspots = marcadores.map((marcador, i) => {
    const { nome, lote, area, piso } = marcador;
    const medida = fmtArea(area);
    const b = botao('', `ws5-ponto-${i}`, () => {
      abrirPainel(gaveta, b);
      detalhes.textContent = [nome, `Lote ${lote}`, medida, piso].filter(Boolean).join(' · ');
      detalhes.hidden = false;
      detalhes.focus();
    }, 'ponto');
    const rotulo = `${nome} · Lote ${lote} · ${medida}`;
    b.setAttribute('aria-label', rotulo);
    b.title = rotulo;
    b.className = 'ws5-hotspot';
    camadaPontos.append(b);
    return { ...marcador, b };
  });

  function atualizarPontos() {
    camadaPontos.hidden = aberto != null || estado.aba !== '3d' || estado.tem3d === false || !mostraPontos;
    if (camadaPontos.hidden) return;
    const largura = quadro?.clientWidth || elemento.clientWidth;
    const altura = quadro?.clientHeight || elemento.clientHeight;
    const fim = Math.min(altura, barra.offsetTop);
    const reservaSuperior = legenda.hidden ? 0 : legenda.offsetTop + legenda.offsetHeight;
    const areaHUD = barra.offsetWidth * barra.offsetHeight
      + (legenda.hidden ? 0 : legenda.offsetWidth * legenda.offsetHeight);
    const maxPontos = Math.min(8, Math.max(0, Math.floor((largura * altura * 0.1 - areaHUD) / (44 * 44))));
    const ocupados = [];
    for (const { ponto, lote, b } of hotspots) {
      const pos = (estado.lote === 'ambas' || estado.lote === lote) && comandos.projetarPonto?.(ponto);
      const cabe = ocupados.length < maxPontos && pos && !pos.oculto && pos.x >= 24 && pos.x <= largura - 24
        && pos.y >= reservaSuperior + 24 && pos.y <= fim - 24
        && !ocupados.some(({ x, y }) => Math.hypot(pos.x - x, pos.y - y) < 66);
      b.hidden = !cabe;
      if (cabe) {
        b.style.left = `${pos.x}px`;
        b.style.top = `${pos.y}px`;
        ocupados.push(pos);
      }
    }
  }

  function atualizar() {
    const em3d = estado.aba === '3d' && estado.tem3d !== false;
    const emEngenharia = em3d && estado.modo === 'engenharia';
    const pressionado = (b, valor) => b.setAttribute('aria-pressed', String(Boolean(valor)));
    for (const [lote, b] of botoesCasa) pressionado(b, estado.lote === lote);
    aba3d.disabled = estado.tem3d === false;
    for (const [nome, b] of [['3d', aba3d], ['planta', abaPlanta]]) {
      b.setAttribute('aria-selected', String(estado.aba === nome));
      b.tabIndex = estado.aba === nome ? 0 : -1;
    }
    grade3d.hidden = !em3d;
    pontos.hidden = !comandos.projetarPonto || !hotspots.length;
    pressionado(pontos, mostraPontos);
    zoom.hidden = em3d && (!comandos.zoom3d || Boolean(estado.andar || estado.tour));
    if (acabamento) {
      acabamento.hidden = !em3d;
      acabamento.value = estado.acabamento ?? acabamento.options[0].value;
    }
    btnSol.hidden = !em3d;
    if (!em3d) {
      sol.hidden = true;
      btnSol.setAttribute('aria-expanded', 'false');
    }
    modo.hidden = !em3d;
    engenharia.hidden = !emEngenharia;
    modo.value = estado.modo ?? 'arquitetura';
    data.value = estado.data ?? '09-23';
    hora.value = estado.hora ?? 10;
    data.disabled = hora.disabled = Boolean(estado.noite);
    info.value = estado.solInfo ?? `${new Intl.NumberFormat('pt-BR').format(Number(hora.value))} h`;
    pressionado(noite, estado.noite);
    pressionado(telhado, visibilidadeCobertura(estado));
    for (const [chave, b] of botoesCamadas) pressionado(b, estado.camadas?.[chave]);
    const ativas = CAMADAS.slice(1).filter(([chave]) => estado.camadas?.[chave]).map(([, nome]) => nome);
    const selos = [];
    if (comandos.mostrarSeloEntorno) selos.push('Entorno');
    if (emEngenharia && ativas.length) selos.push(ativas.length === 1 ? ativas[0] : 'Camadas');
    legenda.hidden = !em3d || !selos.length;
    const textoLegenda = legenda.hidden ? '' : `${selos.join(' e ')} · ${SELO_ILUSTRATIVO}`;
    if (legenda.textContent !== textoLegenda) legenda.textContent = textoLegenda;
    for (const [lote, secao] of secoes) secao.hidden = estado.lote !== 'ambas' && estado.lote !== lote;
    atualizarPontos();
  }

  atualizar();
  return {
    atualizar, atualizarPontos,
    descartar() {
      limites.disconnect();
      hud.remove();
      elemento.classList.remove('ws5-cena');
    },
  };
}
