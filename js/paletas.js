// R03: opcoes de acabamento. "Aprovado" e o que esta no acabamentos.json (cores lidas dos proprios materiais, nada
// repetido aqui); as outras sao PROPOSTAS de cor e so trocam a cor de piso (com o rodape do mesmo material), parede
// externa (com o detalhe tom sobre tom), tampo da bancada e portoes. Forma e posicao de tudo ficam como estao.
export const SUPERFICIES = ['piso', 'rodape', 'externo', 'externo_detalhe', 'bancada', 'portao', 'portao_nervura'];
export const PALETAS = [
  { id: 'aprovado', nome: 'Aprovado' },
  { id: 'areia', nome: 'Areia e grafite', proposta: true,
    cores: { piso: '#cfc6b8', rodape: '#c7beb0', externo: '#d8cfbe', externo_detalhe: '#8a7f70', bancada: '#2a2b2e', portao: '#2f3235', portao_nervura: '#474b4f' } },
  { id: 'branco', nome: 'Branco e cimento', proposta: true,
    cores: { piso: '#c4c5c1', rodape: '#bcbdb9', externo: '#ebe9e3', externo_detalhe: '#8b8e92', bancada: '#d3cfc6', portao: '#2b2d30', portao_nervura: '#44474b' } },
];
export const TROCA_MS = 450;

export function criarAcabamentos({ THREE, raiz, mats, matsMoveis, pedir }) {
  const alvos = {
    piso: [mats.piso_porcelanato, mats.piso_ceramica], rodape: [mats.rodape], externo: [mats.muro], externo_detalhe: [mats.fachada_faixa],
    bancada: [matsMoveis.granito], portao: [mats.portao], portao_nervura: [mats.portao_nervura],
  };
  const atual = {}, aprovado = {};
  for (const k of SUPERFICIES) { atual[k] = alvos[k][0].color.clone(); aprovado[k] = atual[k].clone(); }
  // as paredes da casa tem a cor por vertice: as faces externas (marcadas em casa3d.js) acompanham a cor externa
  const paredes = [];
  raiz.traverse((o) => { if (o.isMesh && o.geometry.userData.externas && !paredes.includes(o.geometry)) paredes.push(o.geometry); });
  const pintar = () => {
    for (const k of SUPERFICIES) for (const m of alvos[k]) m.color.copy(atual[k]);
    const e = atual.externo;
    for (const geo of paredes) {
      const cor = geo.getAttribute('color');
      for (const i of geo.userData.externas) cor.setXYZ(i, e.r, e.g, e.b);
      cor.needsUpdate = true;
    }
    pedir();
  };
  let id = 'aprovado', raf = 0, mudando = false;
  const definir = (novo, ms = TROCA_MS) => {
    const p = PALETAS.find((q) => q.id === novo);
    if (!p) return null;
    cancelAnimationFrame(raf);
    id = p.id;
    const de = {}, para = {};
    for (const k of SUPERFICIES) { de[k] = atual[k].clone(); para[k] = p.cores ? new THREE.Color(p.cores[k]) : aprovado[k]; }
    const t0 = performance.now();
    mudando = true;
    const passo = (agora) => {
      const t = ms > 0 ? Math.min(1, Math.max(0, (agora - t0) / ms)) : 1, s = t * t * (3 - 2 * t);
      for (const k of SUPERFICIES) atual[k].copy(de[k]).lerp(para[k], s);
      pintar();
      if (t < 1) raf = requestAnimationFrame(passo); else mudando = false;
    };
    if (ms > 0) raf = requestAnimationFrame(passo); else passo(t0);
    return p;
  };
  const hex = (c) => '#' + c.getHexString();
  const info = () => {
    const c = new THREE.Color(), faces = [];
    for (const geo of paredes) { const cor = geo.getAttribute('color'), i = geo.userData.externas[0]; faces.push(hex(c.setRGB(cor.getX(i), cor.getY(i), cor.getZ(i)))); }
    const p = PALETAS.find((q) => q.id === id);
    return { id, nome: p.nome, proposta: !!p.proposta, mudando, cores: Object.fromEntries(SUPERFICIES.map((k) => [k, hex(atual[k])])),
      materiais: Object.fromEntries(SUPERFICIES.map((k) => [k, alvos[k].map((m) => hex(m.color))])), paredes_externas: faces };
  };
  return { definir, info };
}
