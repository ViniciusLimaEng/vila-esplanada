// Mobilia procedural a partir dos simbolos 2D do DWG (polilinhas, linhas, circulos, elipses). Nada e movido:
// cada peca ocupa exatamente a pegada (bbox) do simbolo; as alturas e os detalhes sao proposta de projeto (G 26/11).
// Geometria three.js pura (sem assets, sem rede). Coordenadas de sitio (z para cima); quem usa rotaciona o grupo raiz.
import * as THREE from 'three';
import { reflexoGranito } from './luz-r04.js';

let _m = null;
export function mats() {
  if (_m) return _m;
  const S = (color, rough = 0.7, metal = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, side: THREE.DoubleSide, ...extra });
  const F = (color, roughness, extra) => new THREE.MeshPhysicalMaterial({ color, roughness, side: THREE.DoubleSide, ...extra });
  _m = {
    tecido_sofa: S(0x6d7a86, 0.95), tecido_almofada: S(0xc7a35c, 0.95), tecido_almofada2: S(0xe7e1d2, 0.95),
    roupa_cama: S(0xf4f1ea, 0.92), edredom: S(0x5f7384, 0.95), cabeceira: S(0x7a5638, 0.65), estrado: S(0x8b6a4a, 0.7),
    mdf: S(0xd9d2c3, 0.62), mdf_escuro: S(0xc6bda9, 0.66), madeira: S(0x9a6034, 0.6), madeira_clara: S(0xc99a64, 0.6),
    inox: F(0xc9ccd0, 0.36, { metalness: 0.78, anisotropy: 0.42 }), preto: S(0x1b1d20, 0.35, 0.1), vidro_preto: S(0x0d0f12, 0.12, 0.2),
    branco: S(0xf3f4f2, 0.38), louca: F(0xfafaf8, 0.25, { clearcoat: 0.55, clearcoatRoughness: 0.18 }),
    louca_fundo: F(0xfafaf8, 0.33, { clearcoat: 0.38, clearcoatRoughness: 0.24 }),
    granito: F(0x1f3a2e, 0.27, { clearcoat: 0.9, clearcoatRoughness: 0.13 }),
    cromado: F(0xd5d9dc, 0.2, { metalness: 0.92 }), agua: S(0x2a3238, 0.1, 0.2), tampo_claro: S(0xc9c4b8, 0.45),
    fallback: S(0xb8a58a, 0.8),
  };
  reflexoGranito(_m.granito);
  return _m;
}

// ---------------------------------------------------------------- helpers de forma (eixo z para cima)
function caixa(g, m, w, d, h, x, y, z0) {
  const me = new THREE.Mesh(new THREE.BoxGeometry(w, d, h), m);
  me.position.set(x, y, z0 + h / 2);
  g.add(me);
  return me;
}
function cil(g, m, rt, rb, h, x, y, z0, seg = 18) {
  const geo = new THREE.CylinderGeometry(rt, rb, h, seg);
  geo.rotateX(Math.PI / 2);
  const me = new THREE.Mesh(geo, m);
  me.position.set(x, y, z0 + h / 2);
  g.add(me);
  return me;
}
function elipse(g, m, a, b, h, x, y, z0, rt = 1, seg = 28) { // cilindro elipitico: semi-eixos a (x), b (y)
  const me = cil(g, m, rt, 1, h, x, y, z0, seg);
  me.scale.set(a, b, 1);
  return me;
}
function esfera(g, m, rx, ry, rz, x, y, z) {
  const me = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), m);
  me.scale.set(rx, ry, rz);
  me.position.set(x, y, z);
  g.add(me);
  return me;
}
// tampo retangular W x D com furo retangular (cuba) -> 4 placas
function tampoComFuro(g, m, W, D, z0, t, f) {
  const x0 = -W / 2, x1 = W / 2, y0 = -D / 2, y1 = D / 2;
  const fx0 = f.cx - f.w / 2, fx1 = f.cx + f.w / 2, fy0 = f.cy - f.d / 2, fy1 = f.cy + f.d / 2;
  caixa(g, m, W, fy0 - y0, t, 0, (y0 + fy0) / 2, z0);
  caixa(g, m, W, y1 - fy1, t, 0, (fy1 + y1) / 2, z0);
  caixa(g, m, fx0 - x0, f.d, t, (x0 + fx0) / 2, f.cy, z0);
  caixa(g, m, x1 - fx1, f.d, t, (fx1 + x1) / 2, f.cy, z0);
}
function torneira(g, M, x, y, z0, alcance = 0.12) { // base + corpo + bico voltado para +y
  cil(g, M.cromado, 0.018, 0.022, 0.03, x, y, z0);
  cil(g, M.cromado, 0.012, 0.012, 0.12, x, y, z0 + 0.03);
  caixa(g, M.cromado, 0.022, alcance, 0.022, x, y + alcance / 2, z0 + 0.14);
  cil(g, M.cromado, 0.014, 0.014, 0.03, x, y + alcance, z0 + 0.11);
}
function puxador(g, M, x, y, z0, h, horizontal = false, w = 0.012, prof = 0.022) {
  if (horizontal) caixa(g, M.inox, h, prof, w, x, y, z0);
  else caixa(g, M.inox, w, prof, h, x, y, z0);
}

// ---------------------------------------------------------------- pecas (quadro local: x ao longo do encosto, y do encosto (-D/2) para a frente (+D/2))
const PECAS = {
  cama(g, W, D, M, ex) {
    caixa(g, M.estrado, W, D, 0.28, 0, 0, 0.02);
    caixa(g, M.roupa_cama, W - 0.04, D - 0.1, 0.2, 0, 0.03, 0.3);
    caixa(g, M.cabeceira, W, 0.07, 0.95, 0, -D / 2 + 0.035, 0.02);
    // edredom: da linha de dobra (ex.fold, em y local) ate o pe da cama
    const y0 = ex.fold ?? -D / 2 + 0.55;
    caixa(g, M.edredom, W - 0.0, D / 2 - y0 - 0.0, 0.07, 0, (y0 + D / 2) / 2, 0.5);
    caixa(g, M.edredom, 0.03, D / 2 - y0, 0.2, W / 2 - 0.015, (y0 + D / 2) / 2, 0.3);
    caixa(g, M.edredom, 0.03, D / 2 - y0, 0.2, -W / 2 + 0.015, (y0 + D / 2) / 2, 0.3);
  },
  travesseiro(g, W, D, M) { // W ao longo da cama (largura da cama), D ao longo do comprimento
    esfera(g, M.roupa_cama, W / 2, D / 2, 0.075, 0, 0, 0.075);
  },
  armario(g, W, D, M) {
    const H = 2.2;
    caixa(g, M.mdf_escuro, W, D, H, 0, 0, 0);
    const n = Math.max(2, Math.round(W / 0.5)), pw = W / n;
    for (let k = 0; k < n; k++) {
      const x = -W / 2 + pw * (k + 0.5);
      caixa(g, M.mdf, pw - 0.008, 0.02, H - 0.1, x, D / 2 - 0.01, 0.05);
      puxador(g, M, x + (k % 2 ? -1 : 1) * (pw / 2 - 0.05), D / 2 + 0.005, 1.0, 0.18);
    }
    caixa(g, M.preto, W, D, 0.04, 0, 0, 0); // rodape recuado visualmente
  },
  criado_mudo(g, W, D, M) {
    caixa(g, M.mdf_escuro, W, D, 0.04, 0, 0, 0.41);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) caixa(g, M.madeira, 0.03, 0.03, 0.12, sx * (W / 2 - 0.03), sy * (D / 2 - 0.03), 0);
    caixa(g, M.mdf, W, D, 0.25, 0, 0, 0.16);
    caixa(g, M.mdf_escuro, W - 0.05, 0.018, 0.17, 0, D / 2 - 0.006, 0.2);
    puxador(g, M, 0, D / 2 + 0.01, 0.285, 0.1, true);
  },
  mesa(g, W, D, M) {
    caixa(g, M.mdf_escuro, W, D, 0.04, 0, 0, 0.72);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) caixa(g, M.mdf_escuro, 0.06, 0.06, 0.72, sx * (W / 2 - 0.06), sy * (D / 2 - 0.06), 0);
    caixa(g, M.mdf_escuro, W - 0.18, 0.04, 0.06, 0, D / 2 - 0.06, 0.64);
    caixa(g, M.mdf_escuro, W - 0.18, 0.04, 0.06, 0, -D / 2 + 0.06, 0.64);
  },
  cadeira(g, W, D, M) { // encosto em y = -D/2
    caixa(g, M.mdf_escuro, W, D, 0.035, 0, 0, 0.43);
    caixa(g, M.tecido_almofada2, W - 0.06, D - 0.1, 0.04, 0, 0.02, 0.465);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) caixa(g, M.mdf_escuro, 0.035, 0.035, 0.43, sx * (W / 2 - 0.03), sy * (D / 2 - 0.03), 0);
    for (const sx of [-1, 1]) caixa(g, M.mdf_escuro, 0.035, 0.035, 0.45, sx * (W / 2 - 0.03), -D / 2 + 0.03, 0.465);
    caixa(g, M.mdf_escuro, W - 0.04, 0.03, 0.12, 0, -D / 2 + 0.03, 0.8);
    caixa(g, M.mdf_escuro, W - 0.04, 0.03, 0.1, 0, -D / 2 + 0.03, 0.62);
  },
  sofa(g, W, D, M, ex) {
    const braco = ex.braco ?? 0.15, enc = ex.encosto ?? 0.2;
    caixa(g, M.preto, W - 0.1, D - 0.1, 0.06, 0, 0, 0);
    caixa(g, M.tecido_sofa, W, D, 0.26, 0, 0, 0.06);
    for (const s of [-1, 1]) caixa(g, M.tecido_sofa, braco, D, 0.62, s * (W / 2 - braco / 2), 0, 0.06);
    caixa(g, M.tecido_sofa, W - 2 * braco, enc, 0.8, 0, -D / 2 + enc / 2, 0.06);
    const iw = W - 2 * braco, n = iw > 1.1 ? 3 : 2, cw = iw / n;
    for (let k = 0; k < n; k++) {
      const x = -iw / 2 + cw * (k + 0.5);
      caixa(g, M.tecido_sofa, cw - 0.012, D - enc - 0.02, 0.13, x, enc / 2, 0.32);
      esfera(g, M.tecido_sofa, (cw - 0.02) / 2, 0.075, 0.2, x, -D / 2 + enc + 0.07, 0.62); // almofada de encosto
    }
    esfera(g, M.tecido_almofada, 0.19, 0.06, 0.19, -iw / 2 + 0.2, -D / 2 + enc + 0.2, 0.52); // almofadas decorativas
    esfera(g, M.tecido_almofada2, 0.17, 0.055, 0.17, iw / 2 - 0.2, -D / 2 + enc + 0.19, 0.5);
  },
  rack(g, W, D, M, ex) {
    caixa(g, M.mdf_escuro, W, D, 0.45, 0, 0, 0.08);
    for (const sx of [-1, 1]) caixa(g, M.madeira, 0.04, 0.04, 0.08, sx * (W / 2 - 0.05), 0, 0);
    const n = 3, pw = W / n;
    for (let k = 0; k < n; k++) {
      caixa(g, M.mdf, pw - 0.01, 0.018, 0.4, -W / 2 + pw * (k + 0.5), D / 2 - 0.006, 0.1);
      puxador(g, M, -W / 2 + pw * (k + 0.5), D / 2 + 0.008, 0.3, 0.1);
    }
    if (ex.tv) { // TV sobre o rack, centrada na linha do DWG
      const w = ex.tv.largura, x = ex.tv.x;
      const tv = new THREE.Group(); tv.name = 'tv'; tv.userData = { tipo: 'tv', largura: w, altura: w * 0.56, z0: 0.53 };
      caixa(tv, M.preto, 0.2, 0.1, 0.012, x, 0, 0.53);
      caixa(tv, M.preto, 0.05, 0.03, 0.08, x, 0, 0.53);
      caixa(tv, M.vidro_preto, w, 0.035, w * 0.56, x, 0, 0.61).name = 'tela';
      caixa(tv, M.preto, w + 0.01, 0.03, w * 0.56 + 0.01, x, -0.003, 0.605);
      g.add(tv);
    }
  },
  geladeira(g, W, D, M) {
    caixa(g, M.branco, W, D, 1.78, 0, 0, 0.02);
    caixa(g, M.preto, W - 0.06, D - 0.06, 0.02, 0, 0, 0);
    caixa(g, M.preto, W - 0.02, 0.01, 0.012, 0, D / 2 + 0.002, 0.58); // vinco entre as portas
    for (const z of [1.15, 0.9]) caixa(g, M.inox, 0.025, 0.03, 0.34, W / 2 - 0.07, D / 2 + 0.012, z - 0.17 + (z > 1 ? 0.12 : 0.0) + 0.08);
    caixa(g, M.inox, W - 0.0, 0.004, 0.02, 0, D / 2 + 0.002, 1.79);
  },
  fogao(g, W, D, M, ex) {
    caixa(g, M.branco, W, D, 0.82, 0, 0.0, 0.04);
    for (const sx of [-1, 1]) caixa(g, M.preto, 0.04, 0.04, 0.04, sx * (W / 2 - 0.04), D / 2 - 0.04, 0);
    caixa(g, M.vidro_preto, W - 0.02, D - 0.02, 0.012, 0, 0, 0.86);
    for (const [bx, by, r] of ex.bocas) {
      cil(g, M.inox, r, r, 0.012, bx, by, 0.872);
      cil(g, M.preto, r * 0.55, r * 0.55, 0.018, bx, by, 0.872);
      caixa(g, M.preto, r * 2.1, 0.012, 0.012, bx, by, 0.885);
      caixa(g, M.preto, 0.012, r * 2.1, 0.012, bx, by, 0.885);
    }
    caixa(g, M.vidro_preto, W - 0.1, 0.012, 0.42, 0, D / 2 + 0.002, 0.2);
    puxador(g, M, 0, D / 2 + 0.03, 0.66, W - 0.16, true, 0.014, 0.014);
    for (const k of [-1.5, -0.5, 0.5, 1.5]) cil(g, M.preto, 0.018, 0.018, 0.02, k * 0.1, D / 2 + 0.002, 0.74).rotation.x = 0;
  },
  bancada(g, W, D, M, ex) { // balcao com tampo (e cuba, se ex.cuba) e portas
    caixa(g, M.preto, W - 0.04, D - 0.04, 0.08, 0, 0, 0);
    // O volume do gabinete termina abaixo da cuba e contorna o bojo na parte alta.
    if (ex.cuba) {
      caixa(g, M.mdf, W, D, 0.54, 0, 0, 0.08);
      tampoComFuro(g, M.mdf, W, D, 0.62, 0.18, ex.cuba);
    } else caixa(g, M.mdf, W, D, 0.72, 0, 0, 0.08);
    const n = Math.max(1, Math.round(W / 0.45)), pw = W / n;
    for (let k = 0; k < n; k++) {
      caixa(g, M.mdf_escuro, pw - 0.01, 0.02, 0.66, -W / 2 + pw * (k + 0.5), D / 2 - 0.005, 0.11);
      puxador(g, M, -W / 2 + pw * (k + 0.5) + (k % 2 ? -1 : 1) * (pw / 2 - 0.05), D / 2 + 0.01, 0.55, 0.14);
    }
    const t = 0.04;
    if (ex.cuba) {
      const f = ex.cuba;
      tampoComFuro(g, M.granito, W, D, 0.8, t, f);
      caixa(g, M.inox, f.w, f.d, 0.006, f.cx, f.cy, 0.62).name = 'cuba_inox';
      for (const [w, d, x, y] of [[f.w, 0.008, f.cx, f.cy - f.d / 2 + 0.004], [f.w, 0.008, f.cx, f.cy + f.d / 2 - 0.004], [0.008, f.d, f.cx - f.w / 2 + 0.004, f.cy], [0.008, f.d, f.cx + f.w / 2 - 0.004, f.cy]]) caixa(g, M.inox, w, d, 0.18, x, y, 0.62).name = 'cuba_inox';
      torneira(g, M, f.cx, f.cy - f.d / 2 - 0.05, 0.84, 0.16);
    } else caixa(g, M.granito, W, D, t, 0, 0, 0.8);
  },
  maquina(g, W, D, M, ex) {
    caixa(g, M.branco, W, D, 0.9, 0, 0, 0);
    caixa(g, M.branco, W, 0.07, 0.12, 0, -D / 2 + 0.035, 0.9);
    cil(g, M.preto, 0.018, 0.018, 0.012, -W / 2 + 0.1, -D / 2 + 0.05, 1.02);
    caixa(g, M.vidro_preto, 0.1, 0.012, 0.03, W / 2 - 0.12, -D / 2 + 0.071, 0.95);
    const r = ex.raio ?? 0.2;
    cil(g, M.louca_fundo, r + 0.02, r + 0.02, 0.012, ex.cx ?? 0, ex.cy ?? 0.04, 0.9);
    cil(g, M.agua, r, r, 0.014, ex.cx ?? 0, ex.cy ?? 0.04, 0.903);
    cil(g, M.inox, r * 0.22, r * 0.22, 0.02, ex.cx ?? 0, ex.cy ?? 0.04, 0.913);
  },
  tanque(g, W, D, M, ex) {
    caixa(g, M.louca, W, D, 0.8, 0, 0, 0);
    for (const sx of [-1, 1]) caixa(g, M.louca, 0.03, D, 0.1, sx * (W / 2 - 0.015), 0, 0.8);
    caixa(g, M.louca, W, 0.04, 0.1, 0, -D / 2 + 0.02, 0.8);
    caixa(g, M.louca, W, 0.04, 0.1, 0, D / 2 - 0.02, 0.8);
    const f = ex.cuba;
    if (f) {
      caixa(g, M.louca, f.w, f.d, 0.01, f.cx, f.cy, 0.6);
      tampoComFuro(g, M.louca, W, D, 0.78, 0.03, f);
      for (const [w, d, x, y] of [[f.w, 0.01, f.cx, f.cy - f.d / 2], [f.w, 0.01, f.cx, f.cy + f.d / 2], [0.01, f.d, f.cx - f.w / 2, f.cy], [0.01, f.d, f.cx + f.w / 2, f.cy]]) caixa(g, M.louca, w, d, 0.2, x, y, 0.6);
    }
    torneira(g, M, 0, -D / 2 + 0.04, 0.93, 0.14);
    // tabua de lavar inclinada ao lado direito
    const tab = caixa(g, M.louca_fundo, W * 0.0 + 0.02, D - 0.1, 0.0, 0, 0, 0);
    tab.visible = false;
  },
  vaso(g, W, D, M, ex) { // caixa acoplada no encosto, bacia na frente
    const tD = 0.18;
    caixa(g, M.louca, W, tD, 0.4, 0, -D / 2 + tD / 2, 0.38);
    caixa(g, M.louca_fundo, W - 0.12, tD - 0.06, 0.01, 0, -D / 2 + tD / 2, 0.78);
    cil(g, M.cromado, 0.022, 0.022, 0.015, 0, -D / 2 + tD / 2, 0.788);
    const a = W / 2, b = (D - tD) / 2, cy = -D / 2 + tD + b;
    elipse(g, M.louca, a * 0.82, b * 0.82, 0.3, 0, cy, 0.0, 0.62); // pe afunilado
    elipse(g, M.louca, a, b, 0.14, 0, cy, 0.3, 1);
    elipse(g, M.louca, a * 0.96, b * 0.96, 0.03, 0, cy, 0.42, 1); // assento
    elipse(g, M.louca_fundo, (ex.ia ?? 0.12), (ex.ib ?? 0.2), 0.032, 0, cy + 0.0, 0.425, 1);
  },
  lavatorio(g, W, D, M, ex) { // W ao longo da parede; D para fora; costas = parede; encosto de 0.18 + bacia oval
    const e = ex.encosto ?? 0.18;
    caixa(g, M.louca, e, W, 0.13, 0, 0, 0); // placeholder substituido abaixo
  },
  chuveiro(g, W, D, M, ex) { // W: nao usado; desenha em coordenadas locais ja resolvidas
    const m = M.cromado;
    caixa(g, m, ex.arco, 0.02, 0.02, ex.arco / 2 - 0.0, 0, 0); // substituido por construcao especifica
  },
  armario_baixo(g, W, D, M) { PECAS.bancada(g, W, D, M, {}); },
};

// lavatorio e chuveiro tem construcao propria em quadro local especifico
PECAS.lavatorio = (g, W, D, M, ex) => {
  // tampo W x D (pegada do desenho, costas em y=-D/2) com cuba oval na posicao da elipse; coluna e torneira no encosto
  const cy = ex.cy ?? 0, cx = ex.cx ?? 0;
  caixa(g, M.louca, W, D, 0.04, 0, 0, 0.8);
  caixa(g, M.louca, W - 0.04, 0.05, 0.13, 0, -D / 2 + 0.05, 0.84); // espelho/encosto baixo
  elipse(g, M.louca_fundo, ex.a ?? 0.2, ex.b ?? 0.12, 0.004, cx, cy, 0.84, 1);
  cil(g, M.cromado, 0.02, 0.02, 0.012, cx, cy, 0.844);
  torneira(g, M, cx, -D / 2 + 0.06, 0.84, 0.1);
  caixa(g, M.louca, 0.12, 0.12, 0.8, 0, -D / 2 + 0.12, 0);
};
PECAS.chuveiro = (g, W, D, M, ex) => {
  // ex.rosa [x,y] local, ex.parede [x,y] local (ponto na parede); z do cano 2,1 m
  const [rx, ry] = ex.rosa, [px, py] = ex.parede;
  const L = Math.hypot(rx - px, ry - py) || 0.01;
  const cano = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, L, 8), M.cromado);
  cano.position.set((rx + px) / 2, (ry + py) / 2, 2.1);
  cano.rotation.z = Math.atan2(ry - py, rx - px) + Math.PI / 2; // eixo y do cilindro vira o vetor parede->rosa
  cano.name = 'braco';
  g.add(cano);
  cil(g, M.cromado, 0.016, 0.016, 0.08, rx, ry, 2.02);
  const r = ex.raio ?? 0.09; // ducha redonda horizontal, face para baixo, presa na ponta do braco
  const du = cil(g, M.cromado, r, r, 0.02, rx, ry, 1.99);
  if (du) du.name = 'ducha';
  cil(g, M.preto, r - 0.015, r - 0.015, 0.005, rx, ry, 1.988);
};

// ---------------------------------------------------------------- analise dos simbolos
const bbPoly = (pts) => {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};
function pip(x, y, poly) {
  let dentro = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}
function distSegmento(x, y, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L2));
  return Math.hypot(x - (a[0] + dx * t), y - (a[1] + dy * t));
}
const distPoligono = (x, y, poly) => Math.min(...poly.map((p, i) => distSegmento(x, y, p, poly[(i + 1) % poly.length])));
const dentroBB = (p, bb, tol) => p[0] >= bb[0] - tol && p[0] <= bb[2] + tol && p[1] >= bb[1] - tol && p[1] <= bb[3] + tol;
const tam = (bb) => [bb[2] - bb[0], bb[3] - bb[1]];

/** Lado do "encosto" (vetor unitario do centro para a parede) entre os candidatos. */
function ladoEncosto(bb, poly, candidatos) {
  const [w, h] = tam(bb);
  const lados = { '-x': [-1, 0, bb[0], (bb[1] + bb[3]) / 2], '+x': [1, 0, bb[2], (bb[1] + bb[3]) / 2], '-y': [0, -1, (bb[0] + bb[2]) / 2, bb[1]], '+y': [0, 1, (bb[0] + bb[2]) / 2, bb[3]] };
  let nomes = Object.keys(lados);
  if (candidatos === 'curto') nomes = w <= h ? ['-y', '+y'] : ['-x', '+x'];
  if (candidatos === 'longo') nomes = w >= h ? ['-y', '+y'] : ['-x', '+x'];
  let melhor = null;
  for (const n of nomes) {
    const [vx, vy, px, py] = lados[n];
    const d = distPoligono(px, py, poly);
    if (!melhor || d < melhor.d - 1e-6) melhor = { d, v: [vx, vy] };
  }
  return melhor.v;
}

/**
 * Constroi a mobilia da casa. amb: ambientes (poligono, nome); niveis(nome) -> z base. Devolve {grupo, lista}.
 * Cada peca: Group com name = tipo e userData {tipo, ambiente, bbox:[x0,y0,x1,y1]}.
 */
export function construirMoveis(d, nivelDe) {
  const M = mats();
  const grupo = new THREE.Group();
  const polis = [], linhas = [], circulos = [], elipses = [];
  d.moveis.forEach((m, i) => {
    if (m.geom === 'polilinha' && m.fechada) polis.push({ i, pts: m.pontos, bb: bbPoly(m.pontos), filhos: [], lin: [], cir: [], eli: [], pai: null });
    else if (m.geom === 'linha') linhas.push({ i, a: m.pontos[0], b: m.pontos[1], uso: false });
    else if (m.geom === 'circulo') circulos.push({ i, c: m.centro, r: m.raio, uso: false });
    else if (m.geom === 'elipse') elipses.push({ i, c: m.centro, eixo: m.eixo, razao: m.razao, uso: false });
  });
  const area = (p) => (p.bb[2] - p.bb[0]) * (p.bb[3] - p.bb[1]);
  const contem = (A, B) => B.bb[0] >= A.bb[0] - 0.02 && B.bb[1] >= A.bb[1] - 0.02 && B.bb[2] <= A.bb[2] + 0.02 && B.bb[3] <= A.bb[3] + 0.02 && area(A) > area(B) * 1.2;
  for (const p of polis) {
    const pais = polis.filter((q) => q !== p && contem(q, p)).sort((a, b) => area(a) - area(b));
    if (pais.length) { p.pai = pais[0]; pais[0].filhos.push(p); }
  }
  const menorQue = (arr, ok) => arr.filter(ok).sort((a, b) => area(a) - area(b))[0];
  for (const l of linhas) {
    const p = menorQue(polis, (q) => !q.pai && dentroBB(l.a, q.bb, 0.03) && dentroBB(l.b, q.bb, 0.03));
    if (p) { p.lin.push(l); l.uso = true; }
  }
  for (const c of circulos) {
    const p = menorQue(polis, (q) => !q.pai && dentroBB(c.c, q.bb, 0.03));
    if (p) { p.cir.push(c); c.uso = true; }
  }
  for (const e of elipses) {
    const a = Math.hypot(...e.eixo);
    const bb = [e.c[0] - a, e.c[1] - a, e.c[0] + a, e.c[1] + a];
    const cand = polis.filter((q) => !q.pai && bb[0] <= q.bb[2] + 0.03 && bb[2] >= q.bb[0] - 0.03 && bb[1] <= q.bb[3] + 0.03 && bb[3] >= q.bb[1] - 0.03);
    cand.sort((p, q) => Math.hypot(p.bb[0] / 2 + p.bb[2] / 2 - e.c[0], p.bb[1] / 2 + p.bb[3] / 2 - e.c[1]) - Math.hypot(q.bb[0] / 2 + q.bb[2] / 2 - e.c[0], q.bb[1] / 2 + q.bb[3] / 2 - e.c[1]));
    if (cand.length) { cand[0].eli.push(e); e.uso = true; }
  }
  const ambDe = (x, y) => d.ambientes.find((a) => pip(x, y, a.poligono));

  const pecas = []; // {tipo, bb, amb, back, ex, grupoFilhos}
  const classificar = (p) => {
    const [w, h] = tam(p.bb), mn = Math.min(w, h), mx = Math.max(w, h);
    const cx = (p.bb[0] + p.bb[2]) / 2, cy = (p.bb[1] + p.bb[3]) / 2;
    const amb = ambDe(cx, cy);
    const nome = amb ? amb.nome : '';
    if (p.pai) return null; // peca interna: tratada pela mae
    if (/^Quarto/.test(nome)) {
      if (mn >= 0.8 && mx >= 1.6) return 'cama';
      if (mn <= 0.6 && mx >= 1.2) return 'armario';
      if (mx <= 0.5) return 'criado_mudo';
    }
    if (nome === 'W.C.') {
      // elipse dentro da pegada = lavatorio (tampo com cuba oval); elipse fora = bacia do vaso e a pegada e a caixa acoplada
      if (p.eli.length) { const e = p.eli[0]; return dentroBB(e.c, p.bb, 0.02) ? 'lavatorio' : 'vaso'; }
    }
    if (nome === 'A. Servico') {
      if (p.filhos.length) return 'tanque';
      if (p.cir.length) return 'maquina';
    }
    if (nome === 'Cozinha/Sala') {
      if (p.cir.length >= 4) return 'fogao';
      if (p.filhos.length) return 'bancada';
      if (p.lin.length >= 2 && mx >= 1.5 && mn >= 0.7) return 'sofa';
      if (mx / mn >= 3 && mn <= 0.45) return 'rack';
      if (mn >= 0.65 && mx <= 0.75 && p.lin.length >= 1) return 'geladeira';
      if (mn >= 0.75 && mx <= 0.9) return 'mesa';
      if (mx <= 0.45) return 'cadeira';
    }
    return null;
  };
  // TV: linha do DWG fora da pegada do rack por ate 6 cm (a tolerancia geral de 3 cm a deixava orfa)
  for (const p of polis) {
    if (p.pai || classificar(p) !== 'rack') continue;
    for (const l of linhas) {
      if (l.uso || !dentroBB(l.a, p.bb, 0.06) || !dentroBB(l.b, p.bb, 0.06)) continue;
      p.lin.push(l); l.uso = true;
    }
  }
  const filhasDeCama = new Set();
  for (const p of polis) {
    if (!p.pai) {
      const t = classificar(p);
      if (t) pecas.push({ tipo: t, p });
      else pecas.push({ tipo: 'fallback', p });
    } else if (p.pai) {
      const pai = p.pai;
      const [w, h] = tam(pai.bb);
      if (/^Quarto/.test((ambDe((pai.bb[0] + pai.bb[2]) / 2, (pai.bb[1] + pai.bb[3]) / 2) || {}).nome || '') && Math.min(w, h) >= 0.8) filhasDeCama.add(p);
    }
  }
  // mesas -> cadeiras olham para a mesa mais proxima
  const mesas = pecas.filter((q) => q.tipo === 'mesa');
  const add = (tipo, bb, nome, z0, back, W, D, ex, extraBB) => {
    const g = new THREE.Group();
    g.name = tipo;
    const cx = (bb[0] + bb[2]) / 2, cy = (bb[1] + bb[3]) / 2;
    g.position.set(cx, cy, z0);
    g.rotation.z = Math.atan2(back[0], -back[1]);
    g.userData = { tipo, ambiente: nome, bbox: extraBB || bb };
    return g;
  };
  const aLocal = (g, x, y) => { // mundo -> quadro local da peca
    const c = g.position, t = -g.rotation.z, dx = x - c.x, dy = y - c.y;
    return [dx * Math.cos(t) - dy * Math.sin(t), dx * Math.sin(t) + dy * Math.cos(t)];
  };
  const vetLocal = (g, vx, vy) => { const t = -g.rotation.z; return [vx * Math.cos(t) - vy * Math.sin(t), vx * Math.sin(t) + vy * Math.cos(t)]; };
  const dimsLocais = (bb, back) => { const [w, h] = tam(bb); return Math.abs(back[0]) > 0.5 ? { W: h, D: w } : { W: w, D: h }; };
  const construir = (tipo, bb, ambNome, poly, back, ex, bbSaida) => {
    const { W, D } = dimsLocais(bb, back);
    const z0 = nivelDe(ambNome);
    const g = add(tipo, bb, ambNome, z0, back, W, D, ex, bbSaida);
    PECAS[tipo](g, W, D, M, ex(g, W, D));
    grupo.add(g);
    return g;
  };

  for (const q of pecas) {
    const p = q.p, bb = p.bb, cx = (bb[0] + bb[2]) / 2, cy = (bb[1] + bb[3]) / 2;
    const amb = ambDe(cx, cy), poly = amb ? amb.poligono : [], nome = amb ? amb.nome : '';
    const tipo = q.tipo;
    if (tipo === 'fallback') { // sem classificacao: volume simples na pegada (nunca some)
      const g = new THREE.Group(); g.name = 'fallback'; g.userData = { tipo: 'fallback', ambiente: nome, bbox: bb };
      g.position.set(cx, cy, nivelDe(nome));
      caixa(g, M.fallback, bb[2] - bb[0], bb[3] - bb[1], 0.5, 0, 0, 0);
      grupo.add(g);
      continue;
    }
    let back;
    if (tipo === 'cama') back = ladoEncosto(bb, poly, 'curto');
    else if (tipo === 'lavatorio') back = ladoEncosto(bb, poly, 'longo');
    else if (tipo === 'armario' || tipo === 'rack' || tipo === 'bancada' || tipo === 'armario_baixo') back = ladoEncosto(bb, poly, 'longo');
    else if (tipo === 'sofa') {
      // encosto: lado paralelo ao eixo maior onde passa a linha interna paralela mais proxima da borda
      const [w, h] = tam(bb);
      const longoX = w >= h;
      let melhor = null;
      for (const l of p.lin) {
        const par = longoX ? Math.abs(l.a[1] - l.b[1]) < 1e-6 : Math.abs(l.a[0] - l.b[0]) < 1e-6;
        if (!par) continue;
        const pos = longoX ? l.a[1] : l.a[0], lo = longoX ? bb[1] : bb[0], hi = longoX ? bb[3] : bb[2];
        const dd = Math.min(pos - lo, hi - pos);
        if (!melhor || dd < melhor.dd) melhor = { dd, lado: pos - lo < hi - pos ? -1 : 1 };
      }
      back = longoX ? [0, melhor ? melhor.lado : -1] : [melhor ? melhor.lado : -1, 0];
    } else if (tipo === 'cadeira') {
      const m = mesas.map((t) => t.p).sort((a, b) => Math.hypot((a.bb[0] + a.bb[2]) / 2 - cx, (a.bb[1] + a.bb[3]) / 2 - cy) - Math.hypot((b.bb[0] + b.bb[2]) / 2 - cx, (b.bb[1] + b.bb[3]) / 2 - cy))[0];
      if (m) {
        const dx = (m.bb[0] + m.bb[2]) / 2 - cx, dy = (m.bb[1] + m.bb[3]) / 2 - cy;
        back = Math.abs(dx) > Math.abs(dy) ? [-Math.sign(dx), 0] : [0, -Math.sign(dy)];
      } else back = ladoEncosto(bb, poly, 'todos');
    } else back = ladoEncosto(bb, poly, 'todos');

    const exFn = (g, W, D) => {
      const ex = {};
      if (tipo === 'cama') {
        const f = p.lin.find((l) => l.a[0] === l.b[0] ? bb[2] - bb[0] > bb[3] - bb[1] : l.a[1] === l.b[1]);
        if (f) ex.fold = aLocal(g, f.a[0], f.a[1])[Math.abs(back[0]) > 0.5 ? 0 : 1] * 0 + (Math.abs(back[0]) > 0.5 ? aLocal(g, f.a[0], f.a[1])[1] : aLocal(g, f.a[0], f.a[1])[1]);
        if (f) ex.fold = aLocal(g, f.a[0], f.a[1])[1];
      } else if (tipo === 'sofa') {
        const lin = p.lin.map((l) => ({ l, a: aLocal(g, ...l.a), b: aLocal(g, ...l.b) }));
        const paralela = lin.find((o) => Math.abs(o.a[1] - o.b[1]) < 1e-6);
        ex.encosto = paralela ? paralela.a[1] + D / 2 : 0.2;
        const perp = lin.filter((o) => Math.abs(o.a[0] - o.b[0]) < 1e-6).map((o) => Math.abs(o.a[0]));
        ex.braco = perp.length ? W / 2 - Math.min(...perp) : 0.15;
      } else if (tipo === 'rack') {
        const tv = p.lin.find((l) => Math.abs((l.a[0] - l.b[0]) * (l.a[1] - l.b[1])) < 1e-9);
        // linhas ja anexadas a pegada do rack: a de maior comprimento paralela ao eixo maior e a TV
        const [w, h] = tam(bb);
        const par = p.lin.filter((l) => (w >= h ? Math.abs(l.a[1] - l.b[1]) < 1e-6 : Math.abs(l.a[0] - l.b[0]) < 1e-6));
        if (par.length) { const l = par[0]; ex.tv = { largura: Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]), x: aLocal(g, (l.a[0] + l.b[0]) / 2, (l.a[1] + l.b[1]) / 2)[0] }; }
        void tv;
      } else if (tipo === 'fogao') {
        ex.bocas = p.cir.map((c) => { const l = aLocal(g, ...c.c); return [l[0], l[1], c.r]; });
      } else if (tipo === 'bancada') {
        const f = p.filhos[0];
        if (f) { const l = aLocal(g, (f.bb[0] + f.bb[2]) / 2, (f.bb[1] + f.bb[3]) / 2); const [fw, fh] = tam(f.bb); ex.cuba = Math.abs(back[0]) > 0.5 ? { cx: l[0], cy: l[1], w: fh, d: fw } : { cx: l[0], cy: l[1], w: fw, d: fh }; }
      } else if (tipo === 'tanque') {
        const f = p.filhos[0];
        if (f) { const l = aLocal(g, (f.bb[0] + f.bb[2]) / 2, (f.bb[1] + f.bb[3]) / 2); const [fw, fh] = tam(f.bb); ex.cuba = Math.abs(back[0]) > 0.5 ? { cx: l[0], cy: l[1], w: fh, d: fw } : { cx: l[0], cy: l[1], w: fw, d: fh }; }
      } else if (tipo === 'maquina') {
        const c = p.cir[0];
        if (c) { const l = aLocal(g, ...c.c); ex.raio = c.r; ex.cx = l[0]; ex.cy = l[1]; }
      } else if (tipo === 'lavatorio') {
        const e = p.eli[0], a = Math.hypot(...e.eixo), b = a * e.razao;
        const l = aLocal(g, e.c[0], e.c[1]), va = vetLocal(g, e.eixo[0] / a, e.eixo[1] / a);
        ex.cx = l[0]; ex.cy = l[1];
        if (Math.abs(va[0]) > Math.abs(va[1])) { ex.a = a; ex.b = b; } else { ex.a = b; ex.b = a; }
      }
      return ex;
    };

    if (tipo === 'vaso') {
      // pegada = caixa acoplada (poligono) + bacia (elipse); a peca ocupa a uniao, com a caixa no encosto
      const e = p.eli[0], a = Math.hypot(...e.eixo), b = a * e.razao;
      const ax = Math.abs(e.eixo[0]) >= Math.abs(e.eixo[1]), sa = ax ? a : b, sb = ax ? b : a;
      const bbu = [Math.min(bb[0], e.c[0] - sa), Math.min(bb[1], e.c[1] - sb), Math.max(bb[2], e.c[0] + sa), Math.max(bb[3], e.c[1] + sb)];
      const back2 = ladoEncosto(bbu, poly, 'curto');
      const { W, D } = dimsLocais(bbu, back2);
      const g = add('vaso', bbu, nome, nivelDe(nome), back2, W, D, null, bbu);
      PECAS.vaso(g, W, D, M, { ia: Math.min(sa, sb) * 0.7, ib: Math.max(sa, sb) * 0.75 });
      grupo.add(g);
      continue;
    }
    construir(tipo, bb, nome, poly, back, exFn, bb);
  }

  // travesseiros (polilinhas dentro da cama)
  for (const p of filhasDeCama) {
    const cx = (p.bb[0] + p.bb[2]) / 2, cy = (p.bb[1] + p.bb[3]) / 2, nome = (ambDe(cx, cy) || {}).nome || '';
    const pai = pecas.find((q) => q.p === p.pai);
    const g = new THREE.Group();
    g.name = 'travesseiro';
    g.userData = { tipo: 'travesseiro', ambiente: nome, bbox: p.bb };
    g.position.set(cx, cy, nivelDe(nome) + 0.5);
    const [w, h] = tam(p.bb);
    PECAS.travesseiro(g, w, h, M);
    void pai;
    grupo.add(g);
  }
  // cuba de tanque/bancada e demais filhos ja tratados pelas maes

  // orfaos: linhas soltas formando um balcao (3+ linhas ligadas) na cozinha; circulos soltos no W.C. = chuveiro (ralo e ignorado)
  const orfas = linhas.filter((l) => !l.uso);
  const grupos = [];
  for (const l of orfas) {
    const alvo = grupos.find((gr) => gr.some((o) => [l.a, l.b].some((q) => [o.a, o.b].some((r) => Math.hypot(q[0] - r[0], q[1] - r[1]) < 0.02))));
    if (alvo) alvo.push(l); else grupos.push([l]);
  }
  for (const gr of grupos) {
    const bb = bbPoly(gr.flatMap((l) => [l.a, l.b]));
    const [w, h] = tam(bb), amb = ambDe((bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2);
    if (amb && amb.nome === 'Cozinha/Sala' && gr.length >= 3 && w >= 0.3 && h >= 0.3) {
      // gabinete da pia encostado na geladeira: vao do desenho menor que 8 cm e fechado (o gabinete cresce ate a geladeira)
      for (const q of pecas) {
        if (q.tipo !== 'geladeira') continue;
        const gb = q.p.bb, yIn = Math.min(bb[3], gb[3]) - Math.max(bb[1], gb[1]);
        if (yIn < 0.3) continue;
        if (gb[0] >= bb[2] && gb[0] - bb[2] < 0.08) bb[2] = gb[0];
        else if (bb[0] >= gb[2] && bb[0] - gb[2] < 0.08) bb[0] = gb[2];
      }
      const back = ladoEncosto(bb, amb.poligono, 'longo');
      construir('armario_baixo', bb, amb.nome, amb.poligono, back, () => ({}), bb);
    }
  }
  for (const c of circulos.filter((x) => !x.uso)) {
    const amb = ambDe(c.c[0], c.c[1]);
    if (!amb || amb.nome !== 'W.C.') continue;
    const prox = orfas.filter((l) => dentroBB(l.a, [c.c[0] - c.r - 0.01, c.c[1] - c.r - 0.01, c.c[0] + c.r + 0.01, c.c[1] + c.r + 0.01], 0.0) && dentroBB(l.b, [c.c[0] - c.r - 0.01, c.c[1] - c.r - 0.01, c.c[0] + c.r + 0.01, c.c[1] + c.r + 0.01], 0.0));
    if (prox.length >= 2 && prox.length <= 3) continue; // simbolo de ralo (circulo + cruz)
    // parede mais proxima ao longo de x ou y
    let melhor = null;
    for (const [i, p] of amb.poligono.entries()) {
      const q = amb.poligono[(i + 1) % amb.poligono.length];
      const dd = distSegmento(c.c[0], c.c[1], p, q);
      if (!melhor || dd < melhor.d) {
        const dx = q[0] - p[0], dy = q[1] - p[1], L2 = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((c.c[0] - p[0]) * dx + (c.c[1] - p[1]) * dy) / L2));
        melhor = { d: dd, pt: [p[0] + dx * t, p[1] + dy * t] };
      }
    }
    // ramal do desenho: linhas soltas que saem do chuveiro ate a parede (o ponto da parede e a media das pontas distantes)
    const ramal = orfas.filter((l) => [l.a, l.b].some((q) => Math.hypot(q[0] - c.c[0], q[1] - c.c[1]) <= c.r + 0.03));
    if (ramal.length) {
      const pts = ramal.map((l) => [l.a, l.b].sort((q1, q2) => Math.hypot(q2[0] - c.c[0], q2[1] - c.c[1]) - Math.hypot(q1[0] - c.c[0], q1[1] - c.c[1]))[0]);
      melhor = { d: 0, pt: [pts.reduce((t, q) => t + q[0], 0) / pts.length, pts.reduce((t, q) => t + q[1], 0) / pts.length] };
    }
    const g = new THREE.Group();
    g.name = 'chuveiro';
    const bb = [Math.min(c.c[0] - c.r, melhor.pt[0]), Math.min(c.c[1] - c.r, melhor.pt[1]), Math.max(c.c[0] + c.r, melhor.pt[0]), Math.max(c.c[1] + c.r, melhor.pt[1])];
    g.userData = { tipo: 'chuveiro', ambiente: amb.nome, bbox: bb };
    g.position.set(0, 0, nivelDe(amb.nome) - 0.0);
    PECAS.chuveiro(g, 0, 0, M, { rosa: c.c, parede: melhor.pt, raio: c.r });
    // um unico registro na parede hidraulica, a 1,10 m do piso, abaixo do eixo do braco (o desenho mostra dois simbolos laterais; vale um so)
    {
      const dx = c.c[0] - melhor.pt[0], dy = c.c[1] - melhor.pt[1], dl = Math.hypot(dx, dy) || 1, ux = dx / dl, uy = dy / dl; // da parede para dentro do box
      const reg = new THREE.Group();
      reg.name = 'registro';
      reg.userData = { parede: melhor.pt, normal: [ux, uy], z: 1.1 };
      const ang = Math.atan2(uy, ux) - Math.PI / 2; // eixo y do cilindro vira o vetor da parede para dentro
      const corpo = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.045, 16), M.cromado);
      corpo.position.set(melhor.pt[0] + ux * 0.0225, melhor.pt[1] + uy * 0.0225, 1.1);
      corpo.rotation.z = ang;
      const manopla = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.05, 0.012), M.cromado);
      manopla.position.set(melhor.pt[0] + ux * 0.051, melhor.pt[1] + uy * 0.051, 1.1);
      manopla.rotation.z = ang + Math.PI / 2;
      reg.add(corpo, manopla);
      g.add(reg);
    }
    grupo.add(g);
  }
  return grupo;
}
