// ARCHVIZ WS1 - mobiliario com chanfro, torno, extrusao com bevel e estofado subdividido.
// Contrato (COMUM): criarMoveisArchviz(dadosCasa, opcoes) -> THREE.Group ; acabarCaixa(malha).
// Nada liga sozinho: quem chama e o integrador. moveis3d.js fica intocado; aqui ele so fornece a posicao/orientacao/bbox
// de cada peca (construirMoveis) e as medidas lidas das malhas antigas (cuba, bocas, TV, dobra...). Pecas novas ocupam a
// MESMA pegada (W x D locais) e mantem userData.tipo/ambiente/bbox; acrescentam userData.lote e, por malha, superficie/apoio.
import * as THREE from 'three';
import { construirMoveis } from '../moveis3d.js';
import { criarCtx, marcarArvore, furoRetangulo, furoElipse } from './ws1_base.js';

const par = (m) => m.geometry.parameters || {};
const malhas = (o) => o.children.filter((m) => m.isMesh);

// ---------------------------------------------------------------- pecas (quadro local: x ao longo do encosto, y do encosto (-D/2) para a frente (+D/2))
function torneira(c, g, x, y, z0, alcance, gourmet = false) {
  const { M } = c;
  c.torno(g, M.cromado, [[0, 0], [0.024, 0], [0.024, 0.01], [0.016, 0.022], [0.012, 0.035], [0, 0.035]], x, y, z0, 1, 1, 24);
  if (!gourmet) {
    c.cil(g, M.cromado, 0.012, 0.012, 0.12, x, y, z0 + 0.03, 16);
    c.rb(g, M.cromado, 0.022, alcance, 0.022, x, y + alcance / 2, z0 + 0.14, 0.008);
    c.cil(g, M.cromado, 0.014, 0.014, 0.03, x, y + alcance, z0 + 0.11, 16);
    return;
  }
  const k = Math.min(0.17, alcance); // gourmet: haste alta, arco sobre a cuba e bico para baixo
  const curva = new THREE.CatmullRomCurve3([[0, 0, 0.03], [0, 0, 0.24], [0, 0.03 * k / 0.17, 0.30], [0, 0.6 * k, 0.31], [0, k, 0.26], [0, k + 0.01, 0.2]].map((p) => new THREE.Vector3(...p)));
  c.colocar(g, new THREE.TubeGeometry(curva, c.leve ? 12 : 28, 0.011, c.leve ? 6 : 10), M.cromado, x, y, z0);
  c.rb(g, M.cromado, 0.012, 0.07, 0.012, x, y - 0.03, z0 + 0.10, 0.005);
}
function puxadorV(c, g, x, y, z0, h) { // barra vertical sobre dois calcos (sai ~2,3 cm da face)
  const { M } = c;
  c.rb(g, M.inox, 0.012, 0.012, h, x, y + 0.022, z0, 0.005);
  for (const dz of [0.02, h - 0.032]) c.rb(g, M.inox, 0.01, 0.022, 0.012, x, y + 0.011, z0 + dz, 0.003);
}
function painelXZ(c, g, m, w, h, t, x, yFundo, z0, raio) { // encosto: contorno arredondado extrudado com bevel (eixo y = espessura)
  const sh = new THREE.Shape(), r = Math.min(raio, w / 2 - 1e-3, h / 2 - 1e-3);
  sh.moveTo(-w / 2 + r, -h / 2); sh.lineTo(w / 2 - r, -h / 2); sh.absarc(w / 2 - r, -h / 2 + r, r, -Math.PI / 2, 0, false);
  sh.lineTo(w / 2, h / 2 - r); sh.absarc(w / 2 - r, h / 2 - r, r, 0, Math.PI / 2, false);
  sh.lineTo(-w / 2 + r, h / 2); sh.absarc(-w / 2 + r, h / 2 - r, r, Math.PI / 2, Math.PI, false);
  sh.lineTo(-w / 2, -h / 2 + r); sh.absarc(-w / 2 + r, -h / 2 + r, r, Math.PI, Math.PI * 1.5, false);
  const b = Math.min(0.005, t / 2 - 1e-4);
  const geo = new THREE.ExtrudeGeometry(sh, { depth: t - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 2, curveSegments: c.leve ? 4 : 10 });
  geo.rotateX(Math.PI / 2); // forma (x,z); extrusao vira -y
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  geo.translate(0, -(bb.min.y + bb.max.y) / 2, 0);
  return c.colocar(g, geo, m, x, yFundo + t / 2, z0 + h / 2);
}

const PECAS = {
  cama(c, g, W, D, ex) {
    const { M } = c;
    c.rb(g, M.estrado, W, D, 0.28, 0, 0, 0.02, 0.025, true);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) c.cil(g, M.madeira, 0.03, 0.022, 0.02, sx * (W / 2 - 0.06), sy * (D / 2 - 0.06), 0, 14);
    c.rb(g, M.roupa_cama, W - 0.04, D - 0.1, 0.2, 0, 0.03, 0.3, 0.04, true);
    c.rb(g, M.cabeceira, W, 0.07, 0.95, 0, -D / 2 + 0.035, 0.02, 0.02);
    c.almofada(g, M.tecido_almofada2, W - 0.14, 0.05, 0.5, 0, -D / 2 + 0.095, 0.5, 3);
    const y0 = ex.fold ?? -D / 2 + 0.55, L = D / 2 - y0;
    c.almofada(g, M.edredom, W, L, 0.09, 0, (y0 + D / 2) / 2, 0.48, 5); // edredom com dobras
    for (const s of [-1, 1]) c.rb(g, M.edredom, 0.035, L, 0.22, s * (W / 2 - 0.0175), (y0 + D / 2) / 2, 0.3, 0.015);
    c.almofada(g, M.roupa_cama, W - 0.06, 0.14, 0.05, 0, y0 - 0.06, 0.49, 9); // lencol dobrado sobre o edredom
  },
  travesseiro(c, g, W, D) { c.almofada(g, c.M.roupa_cama, W, D, 0.15, 0, 0, 0, 11); },
  armario(c, g, W, D) {
    const { M } = c, H = 2.2;
    c.rb(g, M.preto, W - 0.04, D - 0.06, 0.07, 0, -0.01, 0, 0.005);
    c.rb(g, M.mdf_escuro, W, D, H - 0.07, 0, 0, 0.07, 0.012, true);
    const n = Math.max(2, Math.round(W / 0.5)), pw = W / n;
    for (let k = 0; k < n; k++) {
      const x = -W / 2 + pw * (k + 0.5);
      c.rb(g, M.mdf, pw - 0.008, 0.02, H - 0.14, x, D / 2 - 0.01, 0.09, 0.006); // porta
      if (!c.leve) c.rb(g, M.mdf_escuro, pw - 0.1, 0.006, H - 0.34, x, D / 2 + 0.002, 0.19, 0.003); // friso em relevo
      puxadorV(c, g, x + (k % 2 ? -1 : 1) * (pw / 2 - 0.05), D / 2, 0.95, 0.2);
    }
  },
  criado_mudo(c, g, W, D) {
    const { M } = c;
    c.rb(g, M.mdf_escuro, W, D, 0.04, 0, 0, 0.41, 0.015);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) c.cil(g, M.madeira, 0.02, 0.012, 0.12, sx * (W / 2 - 0.03), sy * (D / 2 - 0.03), 0, 14);
    c.rb(g, M.mdf, W - 0.02, D - 0.02, 0.25, 0, 0, 0.16, 0.01, true);
    c.rb(g, M.mdf_escuro, W - 0.06, 0.018, 0.17, 0, D / 2 - 0.007, 0.2, 0.008);
    c.colocar(g, new THREE.SphereGeometry(0.014, c.leve ? 8 : 14, c.leve ? 6 : 10), M.inox, 0, D / 2 + 0.014, 0.285);
  },
  mesa(c, g, W, D) {
    const { M } = c;
    c.rb(g, M.mdf_escuro, W, D, 0.04, 0, 0, 0.72, 0.018, true);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) c.cil(g, M.mdf_escuro, 0.034, 0.022, 0.72, sx * (W / 2 - 0.06), sy * (D / 2 - 0.06), 0, 16);
    for (const sy of [-1, 1]) c.rb(g, M.mdf_escuro, W - 0.18, 0.04, 0.06, 0, sy * (D / 2 - 0.06), 0.64, 0.008);
  },
  cadeira(c, g, W, D) { // encosto em y = -D/2
    const { M } = c;
    c.rb(g, M.mdf_escuro, W, D, 0.035, 0, 0, 0.43, 0.012);
    c.almofada(g, M.tecido_almofada2, W - 0.06, D - 0.1, 0.05, 0, 0.02, 0.455, 2);
    for (const sx of [-1, 1]) c.cil(g, M.mdf_escuro, 0.02, 0.014, 0.43, sx * (W / 2 - 0.03), D / 2 - 0.03, 0, 12);
    for (const sx of [-1, 1]) {
      c.cil(g, M.mdf_escuro, 0.02, 0.014, 0.43, sx * (W / 2 - 0.03), -D / 2 + 0.03, 0, 12);
      c.rb(g, M.mdf_escuro, 0.035, 0.035, 0.45, sx * (W / 2 - 0.03), -D / 2 + 0.03, 0.465, 0.012);
    }
    painelXZ(c, g, M.mdf_escuro, W - 0.04, 0.3, 0.025, 0, -D / 2 + 0.0175, 0.6, 0.03);
  },
  sofa(c, g, W, D, ex) {
    const { M } = c, braco = ex.braco ?? 0.15, enc = ex.encosto ?? 0.2;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) c.cil(g, M.madeira, 0.03, 0.02, 0.06, sx * (W / 2 - 0.08), sy * (D / 2 - 0.08), 0, 14);
    c.rb(g, M.tecido_sofa, W, D, 0.26, 0, 0, 0.06, 0.04, true);
    for (const s of [-1, 1]) c.rb(g, M.tecido_sofa, braco, D, 0.62, s * (W / 2 - braco / 2), 0, 0.06, 0.05);
    c.rb(g, M.tecido_sofa, W - 2 * braco, enc, 0.8, 0, -D / 2 + enc / 2, 0.06, 0.05);
    const iw = W - 2 * braco, n = iw > 1.1 ? 3 : 2, cw = iw / n;
    for (let k = 0; k < n; k++) {
      const x = -iw / 2 + cw * (k + 0.5);
      c.almofada(g, M.tecido_sofa, cw - 0.012, D - enc - 0.02, 0.13, x, enc / 2, 0.32, k + 1); // assento
      c.almofada(g, M.tecido_sofa, cw - 0.02, 0.15, 0.4, x, -D / 2 + enc + 0.07, 0.42, k + 7); // encosto
    }
    c.almofada(g, M.tecido_almofada, 0.38, 0.12, 0.38, -iw / 2 + 0.2, -D / 2 + enc + 0.2, 0.33, 21);
    c.almofada(g, M.tecido_almofada2, 0.34, 0.11, 0.34, iw / 2 - 0.2, -D / 2 + enc + 0.19, 0.33, 23);
  },
  rack(c, g, W, D, ex) {
    const { M, X } = c;
    c.rb(g, M.mdf_escuro, W, D, 0.45, 0, 0, 0.08, 0.015, true);
    for (const sx of [-1, 1]) c.cil(g, M.madeira, 0.026, 0.018, 0.08, sx * (W / 2 - 0.05), 0, 0, 14);
    const n = 3, pw = W / n;
    for (let k = 0; k < n; k++) {
      const x = -W / 2 + pw * (k + 0.5);
      c.rb(g, M.mdf, pw - 0.01, 0.018, 0.4, x, D / 2 - 0.006, 0.1, 0.007);
      c.rb(g, M.inox, 0.1, 0.012, 0.012, x, D / 2 + 0.012, 0.3, 0.005);
    }
    if (ex.tv) { // TV sobre o rack, centrada na linha do DWG (contrato: 1 grupo 'tv', base em z 0,53, malha 'tela')
      const w = ex.tv.largura, x = ex.tv.x, h = w * 0.56;
      const tv = new THREE.Group(); tv.name = 'tv'; tv.userData = { tipo: 'tv', largura: w, altura: h, z0: 0.53 };
      c.rb(tv, M.preto, 0.2, 0.1, 0.012, x, 0, 0.53, 0.004);
      c.rb(tv, M.preto, 0.05, 0.03, 0.08, x, 0, 0.53, 0.006);
      c.rb(tv, X.tela_tv, w, 0.035, h, x, 0, 0.61, 0.004).name = 'tela';
      c.rb(tv, M.preto, w + 0.01, 0.03, h + 0.01, x, -0.003, 0.605, 0.006);
      g.add(tv);
    }
  },
  geladeira(c, g, W, D) {
    const { M } = c;
    c.rb(g, M.preto, W - 0.06, D - 0.06, 0.05, 0, 0, 0, 0.005);
    c.rb(g, M.branco, W, D - 0.02, 1.76, 0, -0.01, 0.04, 0.02, true);
    for (const [z, h] of [[0.05, 1.07], [1.15, 0.63]]) {
      const porta = c.rb(g, M.inox, W - 0.01, 0.025, h, 0, D / 2 - 0.0105, z, 0.012);
      porta.userData.varianteSuperficie = 'eletrodomestico';
    }
    for (const [z, h] of [[0.72, 0.36], [1.2, 0.34]]) c.rb(g, M.inox, 0.022, 0.026, h, W / 2 - 0.07, D / 2 + 0.013, z, 0.008);
  },
  fogao(c, g, W, D, ex) {
    const { M } = c;
    c.rb(g, M.branco, W, D, 0.82, 0, 0, 0.04, 0.012, true);
    for (const sx of [-1, 1]) c.rb(g, M.preto, 0.04, 0.04, 0.04, sx * (W / 2 - 0.04), D / 2 - 0.04, 0, 0.006);
    c.rb(g, M.vidro_preto, W - 0.02, D - 0.02, 0.012, 0, 0, 0.86, 0.004);
    for (const [bx, by, r] of ex.bocas) {
      c.torno(g, M.inox, [[0, 0], [r, 0], [r, 0.008], [r * 0.8, 0.014], [0, 0.014]], bx, by, 0.872, 1, 1, 24);
      c.torno(g, M.preto, [[0, 0], [r * 0.55, 0], [r * 0.5, 0.018], [0, 0.02]], bx, by, 0.872, 1, 1, 20);
      c.rb(g, M.preto, r * 2.1, 0.012, 0.012, bx, by, 0.885, 0.003);
      c.rb(g, M.preto, 0.012, r * 2.1, 0.012, bx, by, 0.885, 0.003);
    }
    c.rb(g, M.vidro_preto, W - 0.1, 0.012, 0.42, 0, D / 2 + 0.002, 0.2, 0.004);
    c.rb(g, M.inox, W - 0.16, 0.014, 0.014, 0, D / 2 + 0.03, 0.66, 0.006);
    for (const k of [-1.5, -0.5, 0.5, 1.5]) {
      const geo = new THREE.CylinderGeometry(0.018, 0.018, 0.024, c.leve ? 8 : 16);
      c.colocar(g, geo, M.preto, k * 0.1, D / 2 + 0.012, 0.76);
    }
  },
  bancada(c, g, W, D, ex) { // balcao com tampo de granito chanfrado (e cuba, se ex.cuba) e portas
    const { M } = c, f = ex.cuba;
    c.rb(g, M.preto, W - 0.04, D - 0.04, 0.08, 0, 0, 0, 0.005);
    if (f) {
      c.rb(g, M.mdf, W, D, 0.54, 0, 0, 0.08, 0.008, true);
      c.placa(g, M.mdf, W, D, 0.18, 0, 0, 0.62, [furoRetangulo(f.cx, f.cy, f.w, f.d)], 0.004);
    } else c.rb(g, M.mdf, W, D, 0.72, 0, 0, 0.08, 0.008, true);
    const n = Math.max(1, Math.round(W / 0.45)), pw = W / n;
    for (let k = 0; k < n; k++) {
      const x = -W / 2 + pw * (k + 0.5);
      c.rb(g, M.mdf_escuro, pw - 0.01, 0.02, 0.66, x, D / 2 - 0.005, 0.11, 0.008);
      c.rb(g, M.inox, 0.012, 0.014, 0.14, x + (k % 2 ? -1 : 1) * (pw / 2 - 0.05), D / 2 + 0.017, 0.55, 0.005);
    }
    c.placa(g, M.granito, W, D, 0.04, 0, 0, 0.8, f ? [furoRetangulo(f.cx, f.cy, f.w, f.d)] : [], 0.007, true);
    if (f) { // cuba inox: 5 pecas 'cuba_inox' (piso + 4 paredes) como no original
      c.rb(g, M.inox, f.w, f.d, 0.006, f.cx, f.cy, 0.62, 0).name = 'cuba_inox';
      for (const [w, d, x, y] of [[f.w, 0.008, f.cx, f.cy - f.d / 2 + 0.004], [f.w, 0.008, f.cx, f.cy + f.d / 2 - 0.004], [0.008, f.d, f.cx - f.w / 2 + 0.004, f.cy], [0.008, f.d, f.cx + f.w / 2 - 0.004, f.cy]]) c.rb(g, M.inox, w, d, 0.18, x, y, 0.62, 0).name = 'cuba_inox';
      c.torno(g, M.cromado, [[0, 0], [0.03, 0], [0.03, 0.004], [0, 0.004]], f.cx + f.w * 0.3, f.cy, 0.626, 1, 1, 20); // ralo (fora do eixo central da cuba)
      torneira(c, g, f.cx, f.cy - f.d / 2 - 0.05, 0.84, 0.16, true);
    }
  },
  maquina(c, g, W, D, ex) {
    const { M } = c, r = ex.raio ?? 0.2, cx = ex.cx ?? 0, cy = ex.cy ?? 0.04;
    c.rb(g, M.branco, W, D, 0.9, 0, 0, 0, 0.02, true);
    c.rb(g, M.branco, W, 0.07, 0.12, 0, -D / 2 + 0.035, 0.9, 0.015);
    c.torno(g, M.preto, [[0, 0], [0.02, 0], [0.018, 0.012], [0, 0.012]], -W / 2 + 0.1, -D / 2 + 0.05, 1.02, 1, 1, 16);
    c.rb(g, M.vidro_preto, 0.1, 0.012, 0.03, W / 2 - 0.12, -D / 2 + 0.071, 0.95, 0.003);
    c.torno(g, M.louca_fundo, [[r + 0.02, 0], [r + 0.02, 0.012], [r, 0.012], [r * 0.98, 0.002]], cx, cy, 0.9, 1, 1, 32);
    c.torno(g, M.agua, [[0, 0], [r * 0.98, 0], [r * 0.98, 0.002], [0, 0.002]], cx, cy, 0.903, 1, 1, 32);
    c.torno(g, M.inox, [[0, 0], [r * 0.22, 0], [r * 0.17, 0.02], [0, 0.026]], cx, cy, 0.913, 1, 1, 20);
  },
  tanque(c, g, W, D, ex) {
    const { M } = c, f = ex.cuba;
    c.rb(g, M.louca, W, D, 0.8, 0, 0, 0, 0.012, true);
    for (const sx of [-1, 1]) c.rb(g, M.louca, 0.03, D, 0.1, sx * (W / 2 - 0.015), 0, 0.8, 0.01);
    for (const sy of [-1, 1]) c.rb(g, M.louca, W, 0.04, 0.1, 0, sy * (D / 2 - 0.02), 0.8, 0.01);
    if (f) {
      c.rb(g, M.louca, f.w, f.d, 0.01, f.cx, f.cy, 0.6, 0.003);
      c.placa(g, M.louca, W, D, 0.03, 0, 0, 0.78, [furoRetangulo(f.cx, f.cy, f.w, f.d)], 0.005);
      for (const [w, d, x, y] of [[f.w, 0.01, f.cx, f.cy - f.d / 2], [f.w, 0.01, f.cx, f.cy + f.d / 2], [0.01, f.d, f.cx - f.w / 2, f.cy], [0.01, f.d, f.cx + f.w / 2, f.cy]]) c.rb(g, M.louca, w, d, 0.2, x, y, 0.6, 0.003);
    }
    torneira(c, g, 0, -D / 2 + 0.04, 0.93, 0.14);
  },
  vaso(c, g, W, D, ex) { // caixa acoplada no encosto, bacia na frente (torno elipsoidal)
    const { M } = c, tD = 0.18;
    c.rb(g, M.louca, W, tD, 0.4, 0, -D / 2 + tD / 2, 0.38, 0.03, true);
    c.rb(g, M.louca_fundo, W - 0.12, tD - 0.06, 0.012, 0, -D / 2 + tD / 2, 0.778, 0.004);
    c.torno(g, M.cromado, [[0, 0], [0.022, 0], [0.02, 0.015], [0, 0.015]], 0, -D / 2 + tD / 2, 0.79, 1, 1, 16);
    const a = W / 2, b = (D - tD) / 2, cy = -D / 2 + tD + b;
    c.torno(g, M.louca, [[0.01, 0], [0.5, 0], [0.56, 0.12], [0.68, 0.27], [0.92, 0.32], [1, 0.37], [1, 0.41], [0.97, 0.43], [0.82, 0.43], [0.76, 0.39], [0.6, 0.34], [0.4, 0.32]], 0, cy, 0, a, b, 40, true);
    c.torno(g, M.louca, [[0.72, 0], [0.99, 0], [1, 0.012], [0.99, 0.028], [0.72, 0.03]], 0, cy, 0.42, a * 0.97, b * 0.97, 40); // assento
    c.torno(g, M.louca_fundo, [[0, 0], [1, 0], [1, 0.004], [0, 0.004]], 0, cy, 0.436, ex.ia ?? 0.12, ex.ib ?? 0.2, 28);
  },
  lavatorio(c, g, W, D, ex) {
    const { M } = c, cy = ex.cy ?? 0, cx = ex.cx ?? 0, a = ex.a ?? 0.2, b = ex.b ?? 0.12;
    c.rb(g, M.louca, 0.12, 0.12, 0.69, 0, -D / 2 + 0.12, 0, 0.02, true); // coluna (termina abaixo do fundo da cuba, z 0,70)
    c.rb(g, M.louca, W - 0.06, 0.05, 0.11, 0, -D / 2 + 0.03, 0.69, 0.01); // saia sob o tampo, atras da cuba
    c.placa(g, M.louca, W, D, 0.04, 0, 0, 0.8, [furoElipse(cx, cy, a, b)], 0.008);
    c.torno(g, M.louca_fundo, [[1, 0.04], [0.97, 0], [0.8, -0.06], [0.45, -0.095], [0, -0.1]], cx, cy, 0.8, a, b, 36);
    c.torno(g, M.cromado, [[0, 0], [0.02, 0], [0.02, 0.008], [0, 0.008]], cx, cy, 0.708, 1, 1, 16);
    c.rb(g, M.louca, W - 0.04, 0.05, 0.13, 0, -D / 2 + 0.05, 0.84, 0.012); // encosto baixo
    torneira(c, g, cx, -D / 2 + 0.06, 0.84, 0.1);
  },
  armario_baixo(c, g, W, D) { PECAS.bancada(c, g, W, D, {}); },
};

// ---------------------------------------------------------------- leitura das medidas do desenho a partir das malhas antigas
const EXTRAIR = {
  cama(o, W, D, c) { const t = malhas(o).find((m) => m.material === c.M.edredom && par(m).depth === 0.07); return t ? { fold: D / 2 - par(t).height } : {}; },
  sofa(o, W, D, c) {
    const ms = malhas(o).filter((m) => m.material === c.M.tecido_sofa);
    const br = ms.find((m) => par(m).depth === 0.62), en = ms.find((m) => par(m).depth === 0.8);
    return { braco: br ? par(br).width : 0.15, encosto: en ? par(en).height : 0.2 };
  },
  rack(o) {
    const tv = o.children.find((ch) => ch.name === 'tv'), tela = tv?.children.find((n) => n.name === 'tela');
    return tv && tela ? { tv: { largura: tv.userData.largura, x: tela.position.x } } : {};
  },
  fogao(o, W, D, c) {
    return { bocas: malhas(o).filter((m) => m.geometry.type === 'CylinderGeometry' && m.material === c.M.inox && par(m).height === 0.012).map((m) => [m.position.x, m.position.y, par(m).radiusTop]) };
  },
  bancada(o) { const m = malhas(o).find((n) => n.name === 'cuba_inox'); return m ? { cuba: { cx: m.position.x, cy: m.position.y, w: par(m).width, d: par(m).height } } : {}; },
  tanque(o, W, D, c) {
    const m = malhas(o).find((n) => n.material === c.M.louca && n.geometry.type === 'BoxGeometry' && par(n).depth === 0.01);
    return m ? { cuba: { cx: m.position.x, cy: m.position.y, w: par(m).width, d: par(m).height } } : {};
  },
  maquina(o, W, D, c) { const m = malhas(o).find((n) => n.material === c.M.agua); return m ? { raio: par(m).radiusTop, cx: m.position.x, cy: m.position.y } : {}; },
  lavatorio(o, W, D, c) {
    const m = malhas(o).find((n) => n.material === c.M.louca_fundo && n.geometry.type === 'CylinderGeometry' && par(n).height === 0.004);
    return m ? { cx: m.position.x, cy: m.position.y, a: m.scale.x, b: m.scale.y } : {};
  },
  vaso(o, W, D, c) {
    const m = malhas(o).find((n) => n.material === c.M.louca_fundo && n.geometry.type === 'CylinderGeometry' && par(n).height === 0.032);
    return m ? { ia: m.scale.x, ib: m.scale.y } : {};
  },
};
EXTRAIR.armario_baixo = () => ({});

function dimensoes(o) {
  const bb = o.userData.bbox, w = bb[2] - bb[0], h = bb[3] - bb[1];
  return Math.abs(Math.sin(o.rotation.z)) > 0.5 ? { W: h, D: w } : { W: w, D: h };
}

function substituir(c, o, d) {
  const tipo = o.userData.tipo;
  let g;
  if (tipo === 'chuveiro' || tipo === 'fallback') {
    g = o.clone(true); // chuveiro: tubulacao/registro do desenho ficam; a ducha vira torno
    const du = g.getObjectByName('ducha');
    if (du && du.geometry.type === 'CylinderGeometry') {
      const r = par(du).radiusTop, z = du.position.z - par(du).height / 2;
      c.torno(g, c.M.cromado, [[0, 0.02], [r * 0.3, 0.02], [r * 0.6, 0.016], [r, 0.01], [r, 0], [r * 0.9, 0], [0, 0.004]], du.position.x, du.position.y, z, 1, 1, 28).name = 'ducha';
      du.parent.remove(du);
    }
    g.traverse((m) => { if (m.isMesh) c.marca(m); });
  } else {
    g = new THREE.Group();
    g.name = o.name;
    g.position.copy(o.position);
    g.rotation.copy(o.rotation);
    const { W, D } = dimensoes(o);
    const ex = (EXTRAIR[tipo] || (() => ({})))(o, W, D, c);
    PECAS[tipo](c, g, W, D, ex);
  }
  g.userData = { ...o.userData, lote: d.lote };
  marcarArvore(g);
  for (const cuba of g.getObjectsByProperty('name', 'cuba_inox')) cuba.userData.varianteSuperficie = 'cuba';
  return g;
}

/**
 * Mobilia ArchViz da casa. opcoes: {qualidade:'alta'|'leve', nivelDe(nome)->z, base?: Group de construirMoveis ja montado}.
 * Devolve Group com UM filho por peca antiga (mesmo name, position, rotation, userData.tipo/ambiente/bbox + lote).
 * Nao altera `base`. Geometrias de chuveiro/fallback sao compartilhadas com o grupo antigo (nao descartar o antigo antes).
 */
export function criarMoveisArchviz(dadosCasa, opcoes = {}) {
  const { qualidade = 'alta', nivelDe = () => 0, base = null } = opcoes;
  const c = criarCtx(qualidade);
  const antigo = base || construirMoveis(dadosCasa, nivelDe);
  const saida = new THREE.Group();
  saida.name = 'moveis_archviz';
  saida.userData = { lote: dadosCasa.lote, ws1: true, qualidade };
  for (const o of antigo.children) saida.add(substituir(c, o, dadosCasa));
  return saida;
}

// ---------------------------------------------------------------- caixa d'agua (so material e detalhes; geometria do lathe original intacta)
let _pe = null;
function materialPolietileno() {
  if (_pe) return _pe;
  const n = 64, dados = new Uint8Array(n * n * 4);
  let s = 12345;
  for (let i = 0; i < n * n; i++) { s = (s * 1664525 + 1013904223) >>> 0; const v = 118 + ((s >>> 24) % 24); dados.set([v, v, v, 255], i * 4); }
  const bump = new THREE.DataTexture(dados, n, n, THREE.RGBAFormat);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping; bump.repeat.set(10, 5); bump.needsUpdate = true;
  _pe = new THREE.MeshPhysicalMaterial({ color: 0x2f78b8, roughness: 0.52, metalness: 0, clearcoat: 0.14, clearcoatRoughness: 0.45, sheen: 0.25, sheenRoughness: 0.7, bumpMap: bump, bumpScale: 0.35, side: THREE.DoubleSide });
  _pe.userData.superficie = 'polietileno';
  return _pe;
}
/** Acabamento realista da caixa existente: polietileno com microtextura, aneis de reforco e tampa de inspecao (dentro do diametro/altura originais). Idempotente. */
export function acabarCaixa(malha, { qualidade = 'alta' } = {}) {
  if (!malha || malha.userData.ws1_acabada) return malha;
  const mat = materialPolietileno();
  const leve = qualidade === 'leve';
  malha.material = mat;
  malha.userData.superficie = 'polietileno';
  malha.userData.ws1_acabada = true;
  const R0 = (malha.userData.diametro ?? 1.52) / 2 - 0.004, // = raio do corpo; aneis sobressaem 2 mm (< 4 mm da V26/11b)
     hB = malha.userData.altura_borda ?? 0.76, H = malha.userData.altura ?? 0.97;
  // frame local da malha (lathe): eixo y = altura; a malha ja esta rotacionada para o z do sitio
  for (const t of [0.22, 0.5, 0.78]) {
    const anel = new THREE.Mesh(new THREE.TorusGeometry(R0 - 0.004, 0.006, leve ? 4 : 8, leve ? 32 : 64), mat);
    anel.rotation.x = Math.PI / 2; anel.position.y = hB * t; anel.userData.superficie = 'polietileno'; malha.add(anel);
  }
  const perfil = [[0, -0.045], [0.17, -0.045], [0.17, -0.02], [0.15, -0.005], [0.13, 0], [0, 0]].map(([r, y]) => new THREE.Vector2(r, y));
  const tampa = new THREE.Mesh(new THREE.LatheGeometry(perfil, leve ? 16 : 32), mat);
  tampa.position.y = H; tampa.userData.superficie = 'polietileno'; malha.add(tampa);
  return malha;
}
