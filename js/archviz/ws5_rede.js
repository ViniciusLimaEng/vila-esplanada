const CHAVE = 'archviz.pacote.ws5';
const MB = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
let consultaPendente;

function tamanhoMB(bytes) {
  return bytes > 0 && bytes < 10000 ? '< 0,01 MB' : `${MB.format(bytes / 1e6)} MB`;
}

function lerEscolha() {
  try {
    return globalThis.localStorage.getItem(CHAVE);
  } catch {
    return null;
  }
}

function lembrarEscolha(completo) {
  try {
    globalThis.localStorage.setItem(CHAVE, completo ? 'completo' : 'leve');
  } catch {
    // Navegação privada, política do navegador ou armazenamento indisponível.
  }
}

function criar(tag, texto, classe) {
  const el = document.createElement(tag);
  if (texto) el.textContent = texto;
  if (classe) el.className = classe;
  return el;
}

function perguntarRede(totalBytes) {
  const cartao = criar('dialog', '', 'ws5-cartao ws5-vidro');
  const titulo = criar('h2', 'Pacote completo');
  titulo.id = 'ws5-rede-titulo';
  cartao.setAttribute('aria-labelledby', titulo.id);
  const texto = criar('p', `Tamanho do download: ${tamanhoMB(totalBytes)}.`);
  const acoes = criar('div', '', 'ws5-rede-acoes');
  const completo = criar('button', 'Baixar completo');
  const leve = criar('button', 'Continuar leve');
  completo.type = leve.type = 'button';
  acoes.append(completo, leve);
  cartao.append(titulo, texto, acoes);
  const foco = document.activeElement;
  document.body.append(cartao);
  return new Promise((resolve) => {
    const decidir = (escolha) => {
      cartao.close();
      cartao.remove();
      if (foco?.isConnected) foco.focus();
      resolve(escolha);
    };
    completo.addEventListener('click', () => decidir(true));
    leve.addEventListener('click', () => decidir(false));
    cartao.addEventListener('cancel', (evento) => {
      evento.preventDefault();
      decidir(false);
    });
    cartao.showModal();
    leve.focus();
  });
}

export async function pacoteCompleto({ totalBytes, perguntar = perguntarRede }) {
  const conexao = globalThis.navigator?.connection;
  if (!conexao?.saveData && ['wifi', 'ethernet'].includes(conexao?.type)) return true;
  const escolha = lerEscolha();
  if (escolha === 'completo' || escolha === 'leve') return escolha === 'completo';
  if (!consultaPendente) {
    consultaPendente = Promise.resolve().then(() => perguntar(totalBytes)).then((resposta) => {
      lembrarEscolha(Boolean(resposta));
      return Boolean(resposta);
    }).finally(() => { consultaPendente = undefined; });
  }
  return consultaPendente;
}

/** O integrador pode usar o mesmo carregador para consumir cada Response e relatar bytes. */
export async function baixarArquivosPacote({ arquivos, progresso, signal, consumir = descartarCorpo }) {
  const total = arquivos.reduce((soma, arquivo) => soma + arquivo.bytes, 0);
  let recebidos = 0;
  progresso({ recebidos, total });
  for (const { url, bytes } of arquivos) {
    for (const cache of ['force-cache', 'reload']) {
      const resposta = await fetch(url, { cache, signal });
      if (!resposta.ok) throw new Error(`Falha no download do pacote (HTTP ${resposta.status}).`);
      let doArquivo = 0;
      const corpo = resposta.body?.pipeThrough(new TransformStream({
        transform(bloco, controller) {
          doArquivo += bloco.byteLength;
          progresso({ recebidos: recebidos + Math.min(doArquivo, bytes), total });
          controller.enqueue(bloco);
        },
      }));
      const lida = corpo ? new Response(corpo, { headers: resposta.headers }) : resposta;
      await consumir(url, lida, descartarCorpo);
      if (doArquivo === bytes) break;
      if (cache === 'reload') throw new Error('O manifesto do pacote está desatualizado.');
      progresso({ recebidos, total });
    }
    recebidos += bytes;
    progresso({ recebidos, total });
  }
}

async function descartarCorpo(_url, resposta) {
  if (!resposta.body) {
    await resposta.arrayBuffer();
    return;
  }
  const leitor = resposta.body.getReader();
  try {
    while (!(await leitor.read()).done) { /* O cache HTTP recebe o corpo completo. */ }
  } finally {
    leitor.releaseLock();
  }
}

/** Componente compartilhado pela gaveta e pelo ponto de entrada na versão leve. */
export function montarBaixarDepois(elemento, iniciar, { totalBytes, automatico = false } = {}) {
  const botao = criar('button', 'Baixar completo');
  botao.type = 'button';
  const barra = criar('progress');
  barra.setAttribute('aria-label', 'Progresso do download do pacote completo');
  barra.hidden = true;
  const status = criar('p');
  status.setAttribute('role', 'status');
  const controles = criar('div', '', 'ws5-download');
  if (Number.isFinite(totalBytes)) controles.append(criar('p', `Pacote completo: ${tamanhoMB(totalBytes)}`));
  controles.append(botao, barra, status);
  elemento.append(controles);
  let ativo = false;
  let concluido = false;

  botao.addEventListener('click', executar);
  async function executar() {
    if (ativo || concluido) return;
    ativo = botao.disabled = true;
    barra.hidden = false;
    barra.removeAttribute('value');
    const progresso = ({ recebidos, total }) => {
      if (total > 0) {
        barra.max = total;
        barra.value = Math.min(recebidos, total);
      }
    };
    status.textContent = 'Baixando pacote completo…';
    try {
      await iniciar({ progresso });
      concluido = true;
      lembrarEscolha(true);
      barra.value = barra.max;
      status.textContent = 'Pacote completo disponível.';
    } catch {
      botao.textContent = 'Tentar baixar novamente';
      status.textContent = 'O download falhou. A cena continua disponível.';
    } finally {
      ativo = false;
      botao.disabled = concluido;
      barra.hidden = true;
    }
  }
  if (automatico) void executar();
  return { executar, moverPara: (destino) => destino.append(controles), descartar: () => controles.remove() };
}
