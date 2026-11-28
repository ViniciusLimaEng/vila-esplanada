// REV01: a fachada aprovada vem de acabamentos.json. Alternativas podem trocar as cores na vista 3D.
export const SUPERFICIES = ['piso', 'rodape', 'externo', 'externo_detalhe', 'bancada', 'portao', 'portao_nervura'];
export const PALETAS = [
  { id: 'aprovado', nome: 'Areia e grafite' },
  { id: 'cinza', nome: 'Cinza tom sobre tom', proposta: true,
    cores: { externo: '#a9a9a5', externo_detalhe: '#62666b', portao: '#3d4650', portao_nervura: '#59636b' } },
  { id: 'branco', nome: 'Branco e cimento', proposta: true,
    cores: { piso: '#c4c5c1', rodape: '#bcbdb9', externo: '#ebe9e3', externo_detalhe: '#8b8e92', bancada: '#d3cfc6', portao: '#2b2d30', portao_nervura: '#44474b' } },
];
export const TROCA_MS = 450;

export function criarAcabamentos({ THREE, raiz, mats, matsMoveis, coresFachada, pedir }) {
  const alvos = () => ({
    piso: [mats.piso_porcelanato, mats.piso_ceramica], rodape: [mats.rodape], externo: [mats.muro], externo_detalhe: [mats.fachada_faixa],
    bancada: [matsMoveis.granito], portao: [mats.portao], portao_nervura: [mats.portao_nervura],
  });
  const atual = {}, aprovado = {};
  const iniciais = alvos();
  for (const k of SUPERFICIES) {
    atual[k] = iniciais[k][0].color.clone();
    aprovado[k] = coresFachada[k] ? new THREE.Color(coresFachada[k]) : atual[k].clone();
  }
  // as paredes da casa tem a cor por vertice: as faces externas (marcadas em casa3d.js) acompanham a cor externa
  const paredes = [];
  raiz.traverse((o) => { if (o.isMesh && o.geometry.userData.externas && !paredes.includes(o.geometry)) paredes.push(o.geometry); });
  const pintar = () => {
    const materiais = alvos();
    for (const k of SUPERFICIES) for (const m of materiais[k]) m.color.copy(atual[k]);
    const e = atual.externo;
    for (const geo of paredes) {
      const cor = geo.getAttribute('color');
      for (const i of geo.userData.externas) cor.setXYZ(i, e.r, e.g, e.b);
      cor.needsUpdate = true;
    }
    pedir();
  };
  let id = 'aprovado', transicao = null;
  function atualizar() {
    if (!transicao) return;
    const { inicio, ms, de, para } = transicao;
    const t = ms > 0 ? Math.min(1, (performance.now() - inicio) / ms) : 1;
    const suave = t * t * (3 - 2 * t);
    for (const k of SUPERFICIES) atual[k].copy(de[k]).lerp(para[k], suave);
    if (t === 1) transicao = null;
    pintar();
  }

  const definir = (novo, ms = TROCA_MS) => {
    const p = PALETAS.find((q) => q.id === novo);
    if (!p) return null;
    atualizar();
    id = p.id;
    const de = {}, para = {};
    for (const k of SUPERFICIES) { de[k] = atual[k].clone(); para[k] = p.cores?.[k] ? new THREE.Color(p.cores[k]) : aprovado[k]; }
    transicao = { inicio: performance.now(), ms, de, para };
    atualizar();
    return p;
  };
  definir('aprovado', 0);
  const hex = (c) => '#' + c.getHexString();
  const info = () => {
    atualizar();
    const c = new THREE.Color(), faces = [], materiais = alvos();
    for (const geo of paredes) { const cor = geo.getAttribute('color'), i = geo.userData.externas[0]; faces.push(hex(c.setRGB(cor.getX(i), cor.getY(i), cor.getZ(i)))); }
    const p = PALETAS.find((q) => q.id === id);
    return { id, nome: p.nome, proposta: !!p.proposta, mudando: !!transicao, cores: Object.fromEntries(SUPERFICIES.map((k) => [k, hex(atual[k])])),
      materiais: Object.fromEntries(SUPERFICIES.map((k) => [k, materiais[k].map((m) => hex(m.color))])), paredes_externas: faces };
  };
  const coresDaOpcao = (p) => p.cores ? Object.fromEntries(SUPERFICIES.map((k) => [k, p.cores[k] ?? hex(aprovado[k])])) : null;
  return { atualizar, definir, info, coresDaOpcao, get mudando() { return !!transicao; } };
}
