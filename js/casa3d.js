// Monta o 3D de uma casa a partir do JSON. Tudo em coordenadas de SITIO (x rua, y divisa/norte, z para cima);
// quem usa coloca o grupo raiz com rotation.x = -PI/2 (rotacao pura, sem espelhar).
import * as THREE from 'three';
import { tipoPiso as tipoPisoAcab, COR_PISO } from './acabamento.js';
import { construirMoveis } from './moveis3d.js';
import { atributosLuz, fontesInternas, iluminarAcabamento, reflexoGranito, luzDia } from './luz-r04.js';
export { mats as materiaisMoveis } from './moveis3d.js';

const ABERTOS = new Set(['Garagem', 'A. Servico']); // cobertos mas sem fechamento: nao recebem forro nem empena
const MURO_H_PAD = 2.5;          // V 26/11: so se parametros.json faltar; o valor vem de parametros.muro_altura
const MURO_ESP = 0.15;
const FOLGA_TELHA = 0.03;
const PD = 2.8; // pe-direito (forro)
// G 26/11: pingadeiras de granito, rufos e calha da A. Servico (dimensoes em metros)
const PING_ESP = 0.02;          // G 26/11 espessura da placa de granito
const PING_LADO = 0.05;         // G 26/11 sobra de cada lado do vao
const PING_AVANCO = 0.03;       // G 26/11 avanco alem da face externa
const PING_INTERNO = 0.02;      // G 26/11 avanco para dentro da face interna
const PING_CAIMENTO = 0.03;     // G 26/11 caimento para fora (rad)
const RUFO_LADO = 0.03;         // G 26/11 chapa passa da espessura do muro de cada lado
const RUFO_ABA = 0.05;          // G 26/11 aba caindo de cada lado
const RUFO_ESP = 0.008;         // G 26/11 afastamento da chapa sobre o topo (visual)
const CONTRA_ALTURA = 0.12;     // G 26/11 contrarrufo sobe na parede
const CONTRA_AVENTAL = 0.10;    // G 26/11 contrarrufo avanca sobre a telha
const LIM_EMPENA = 0.05;        // G 26/11 acima disso o topo da parede segue a telha
const LIM_RUFO = 0.04;          // G 26/11 parede acima da telha do lado: leva contrarrufo
const CALHA_SERVICO_LARG = 0.20; // calha de encosto U 0,20 (mesma medida indicativa do DETALHE 3 da prancha)
const TELHA_ESP = 0.02;         // V 26/11-prints: espessura da telha vista por baixo
// H 26/11: niveis, detalhes e entorno (metros)
const Z_FUNDO_MAQUETE = -0.43;
const Z_BASE = -0.03;           // H 26/11 terreno e base das paredes/muros (abaixo do piso mais baixo)
const Z_FORA = -0.02;           // H 26/11 garagem, A. Servico, area descoberta, quintal e box do W.C.
const FORA = new Set(['Garagem', 'A. Servico', 'Area descoberta', 'Quintal']);
const PISO_DZ = 0.0003;         // H 26/11 afastamento entre pisos vizinhos (evita z-fighting)
const SOLEIRA_ESP = 0.02;       // H 26/11 soleira de granito
const SOLEIRA_TOPO = 0.012;     // H 26/11 topo da soleira acima do piso interno
const RODAPE_H = 0.07;          // H 26/11 rodape de porcelanato
const RODAPE_ESP = 0.01;
const RALO = 0.15;              // H 26/11 grelha quadrada 15x15
const ALCAPAO = 0.60;           // H 26/11 alcapao do forro 60x60
const CALCADA_L = 1.5;          // H 26/11 calcada ilustrativa fora do lote
const GUIA_L = 0.15;            // H 26/11 largura do meio-fio
const GUIA_H = 0.15;            // H 26/11 altura do meio-fio sobre a rua
const RUA_L_PAD = 7.0;          // faixa de rua proporcional (parametros.visual.rua_largura)
const RUA_TRECHO_PAD = 3.0;     // rua alem das divisas do lote (parametros.visual.rua_trecho)
const PASSAGEM_VAO = 0.99;      // vao da porta de madeira da passagem (humanizada)
const PASSAGEM_FOLHA = 0.90;
const LIX_BOCA = [0.50, 0.30];  // cesto: boca ao longo da testada (y) x profundidade (x)
const LIX_FUNDO = [0.40, 0.22];
const LIX_H_CESTO = 0.30;
const LIX_H_TOTAL = 1.44;
const LIX_POSTE = 0.04;
const BARRADO_H = 0.40;
const BOX_VIDRO_H = 1.90;        // box do W.C.: folhas de vidro de correr
const BOX_SOBREPOSTO = 0.10;    // sobreposicao das duas folhas  // barrado/embasamento escuro do muro da frente (detalhe da fachada)
const OITAO_ABA = 0.05;
const VARAL_PLACA_E = 0.004;    // placa de fixacao do varal sob a telha
const REBAIXO_FOLGA = 0.3;      // H 26/11 rampa da guia rebaixada passa do vao do portao

// ---------------------------------------------------------------- geometria auxiliar
function pip(x, y, poly) {
  let dentro = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

function planoDe(poly3) {
  let melhor = null;
  for (let i = 1; i < poly3.length; i++) {
    for (let j = i + 1; j < poly3.length; j++) {
      const [p0, p1, p2] = [poly3[0], poly3[i], poly3[j]];
      const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
      const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (!melhor || Math.abs(nz) > Math.abs(melhor.nz)) melhor = { p0, nx, ny, nz };
    }
  }
  if (!melhor || Math.abs(melhor.nz) < 1e-9) return null;
  const a = -melhor.nx / melhor.nz, b = -melhor.ny / melhor.nz;
  return { a, b, c: melhor.p0[2] - a * melhor.p0[0] - b * melhor.p0[1] };
}

/** Funcao z da telha em (x,y) considerando as aguas de varias casas; null fora. */
export function criarRoofZ(dadosLista) {
  const aguas = [];
  for (const d of dadosLista) {
    for (const ag of d.cobertura.aguas) {
      const pl = planoDe(ag.poligono_3d);
      if (pl) aguas.push({ xy: ag.poligono_3d.map((p) => [p[0], p[1]]), ...pl });
    }
  }
  const f = (x, y) => {
    let z = null;
    for (const w of aguas) {
      if (pip(x, y, w.xy)) {
        const v = w.a * x + w.b * y + w.c;
        if (z === null || v > z) z = v;
      }
    }
    return z;
  };
  /** V26/11: todos os planos {a,b,c} que cobrem (x,y) (agua baixa sob um beiral alto tambem conta). */
  f.planos = (x, y) => aguas.filter((w) => pip(x, y, w.xy));
  return f;
}

class Acum {
  constructor() { this.p = []; this.i = []; this.uv = []; }
  quad(a, b, c, d) {
    const n = this.p.length / 3;
    this.p.push(...a, ...b, ...c, ...d);
    this.i.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  tri(a, b, c, uvs) {
    const n = this.p.length / 3;
    this.p.push(...a, ...b, ...c);
    this.i.push(n, n + 1, n + 2);
    if (uvs) this.uv.push(...uvs);
  }
  vazio() { return this.i.length === 0; }
  mesh(mat) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    if (this.uv.length === (this.p.length / 3) * 2) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.i);
    g.computeVertexNormals();
    return new THREE.Mesh(g, mat);
  }
}

/** Faixa vertical (parede, muro, verga...) ao longo de a->b, espessura esp, de z0 ate topo(x,y). */
function faixa(ac, a, b, esp, z0, topo, passo = 0.1) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (L < 1e-6) return;
  const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, nx = -uy * esp / 2, ny = ux * esp / 2;
  const variavel = typeof topo === 'function';
  const n0 = variavel ? Math.max(1, Math.ceil(L / passo)) : 1;
  // cortes do acumulador (revestimento por faixa): em y (parede ao longo de y) e em z (lados da parede)
  const ts = Array.from({ length: n0 + 1 }, (_, k) => k / n0);
  const eixo = Math.abs(uy) > Math.abs(ux) ? 1 : 0;
  const fixo = 1 - eixo;
  const faixas = (ac.faixas || []).filter(({ b }) =>
    a[fixo] >= b[fixo] - esp / 2 - 0.15 && a[fixo] <= b[fixo + 2] + esp / 2 + 0.15);
  const cortes = [...(eixo ? ac.cortesY || [] : []), ...faixas.flatMap(({ b }) => [b[eixo], b[eixo + 2]])];
  for (const c of cortes) {
    const t = (c - a[eixo]) / (b[eixo] - a[eixo]);
    if (t > 1e-6 && t < 1 - 1e-6 && !ts.some((v) => Math.abs(v - t) < 1e-6)) ts.push(t);
  }
  ts.sort((p, q) => p - q);
  const n = ts.length - 1;
  const S = [], T = [];
  for (let k = 0; k <= n; k++) {
    const x = a[0] + ux * L * ts[k], y = a[1] + uy * L * ts[k];
    S.push([x, y]);
    T.push(variavel ? topo(x, y) : topo);
  }
  for (let k = 0; k < n; k++) {
    const [p, q] = [S[k], S[k + 1]], [tp, tq] = [T[k], T[k + 1]];
    if (tp <= z0 + 0.002 && tq <= z0 + 0.002) continue;
    const centro = (p[eixo] + q[eixo]) / 2;
    const alturas = [...(ac.cortesZ || []), ...faixas.filter(({ b }) =>
      centro >= b[eixo] && centro <= b[eixo + 2]).flatMap(({ z0, z1 }) => [z0, z1])];
    const zc = !variavel && alturas.length ? [z0, ...[...new Set(alturas)].sort((a, b) => a - b)
      .filter((z) => z > z0 + 1e-6 && z < tp - 1e-6), tp] : null;
    // R01 27/11: toda face com a normal para fora da alvenaria (o lado s=+1, o topo e a tampa final saiam invertidos:
    // a sombra se autoprojetava em hachura e a cor por face era lida do lado errado)
    for (const s of [1, -1]) {
      const [e, f, te, tf] = s > 0 ? [q, p, tq, tp] : [p, q, tp, tq];
      if (zc) {
        for (let j = 0; j + 1 < zc.length; j++) ac.quad([e[0] + s * nx, e[1] + s * ny, zc[j]], [f[0] + s * nx, f[1] + s * ny, zc[j]], [f[0] + s * nx, f[1] + s * ny, zc[j + 1]], [e[0] + s * nx, e[1] + s * ny, zc[j + 1]]);
        continue;
      }
      ac.quad([e[0] + s * nx, e[1] + s * ny, z0], [f[0] + s * nx, f[1] + s * ny, z0], [f[0] + s * nx, f[1] + s * ny, tf], [e[0] + s * nx, e[1] + s * ny, te]);
    }
    ac.quad([p[0] - nx, p[1] - ny, tp], [q[0] - nx, q[1] - ny, tq], [q[0] + nx, q[1] + ny, tq], [p[0] + nx, p[1] + ny, tp]);
    if (k === 0) ac.quad([p[0] + nx, p[1] + ny, z0], [p[0] - nx, p[1] - ny, z0], [p[0] - nx, p[1] - ny, tp], [p[0] + nx, p[1] + ny, tp]);
    if (k === n - 1) ac.quad([q[0] - nx, q[1] - ny, z0], [q[0] + nx, q[1] + ny, z0], [q[0] + nx, q[1] + ny, tq], [q[0] - nx, q[1] - ny, tq]);
  }
}

/** Poligono plano (z constante ou por vertice) triangulado. */
function poligonoPlano(ac, pts, z) {
  const v2 = pts.map((p) => new THREE.Vector2(p[0], p[1]));
  const tris = THREE.ShapeUtils.triangulateShape(v2, []);
  for (const [i, j, k] of tris) {
    ac.tri([pts[i][0], pts[i][1], z(pts[i])], [pts[j][0], pts[j][1], z(pts[j])], [pts[k][0], pts[k][1], z(pts[k])]);
  }
}

function prisma(ac, pts, z0, z1) {
  poligonoPlano(ac, pts, () => z1);
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    ac.quad([p[0], p[1], z0], [q[0], q[1], z0], [q[0], q[1], z1], [p[0], p[1], z1]);
  }
}

/** Tubo retangular entre dois pontos 3D (metalon). */
function tubo(ac, a, b, w, cantos = [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const L = Math.hypot(...d);
  const t = d.map((v) => v / L);
  const lado = [-t[1], t[0], 0];
  const ln = Math.hypot(...lado) || 1;
  const s = lado.map((v) => (v / ln) * w / 2);
  const c = [t[1] * s[2] - t[2] * s[1], t[2] * s[0] - t[0] * s[2], t[0] * s[1] - t[1] * s[0]];
  const cn = Math.hypot(...c) || 1;
  const u = c.map((v) => (v / cn) * w / 2);
  const P = (o, sa, sb) => [o[0] + s[0] * sa + u[0] * sb, o[1] + s[1] * sa + u[1] * sb, o[2] + s[2] * sa + u[2] * sb];
  for (let k = 0; k < cantos.length; k++) {
    const [s1, b1] = cantos[k], [s2, b2] = cantos[(k + 1) % cantos.length];
    ac.quad(P(a, s1, b1), P(b, s1, b1), P(b, s2, b2), P(a, s2, b2));
  }
}

export const COR_TELHA = '#b4532f';
let _mats = null;
export function materiais() {
  if (_mats) return _mats;
  const L = (cor, extra = {}) => new THREE.MeshLambertMaterial({ color: cor, side: THREE.DoubleSide, ...extra });
  // Superficies que recebem textura (texturas.js) sao PBR; a cor chapada daqui e a reserva e a cor final
  const P = (cor, rug, extra = {}) => new THREE.MeshStandardMaterial({ color: cor, roughness: rug, metalness: 0, side: THREE.DoubleSide, ...extra });
  const F = (color, roughness, extra = {}) => new THREE.MeshPhysicalMaterial({ color, roughness, side: THREE.DoubleSide, ...extra });
  const fachada = P(0xa9a9a5, 0.95);  // cor de reserva antes de carregar acabamentos.json
  const faixa = P(0x62666b, 0.95);   // faixa/detalhe em cinza mais escuro: barrado do muro da frente
  _mats = {
    parede: P(0xffffff, 0.9, { vertexColors: true }), parede_interna: P(0xeef1f2, 0.9), ceramica_parede: F(0xe1dace, 0.53, { clearcoat: 0.18, clearcoatRoughness: 0.4 }), empena: fachada, muro: fachada, mureta: fachada, fachada_faixa: faixa, // um unico material de fachada (muros no mesmo tom)
    madeira: P(0x9a6034, 0.6), metal: L(0x3d4650), moldura: L(0x59636b),
    portao: P(0x3d4650, 0.75), portao_nervura: P(0x59636b, 0.75), medidores: P(0x3d4650, 0.76), // R03: portoes com material proprio (mesmas cores), para as opcoes de acabamento
    vidro: F(0xc5d6db, 0.09, { side: THREE.FrontSide, transparent: true, opacity: 0.032, depthWrite: false, ior: 1.48 }),
    forro: P(0xfbfbf8, 0.96), calha: P(0x6b7178, 0.78), calha_servico: P(0x6b7178, 0.78), calha_encosto: P(0x6b7178, 0.78), rufo: P(0xb4babe, 0.76), granito: F(0x1f3a2e, 0.25, { clearcoat: 0.95, clearcoatRoughness: 0.12 }), metalon: L(0x4c5159),
    telha: P(COR_TELHA, 0.96), telha_sub: L(0x8a4a2c),
    caixa: F(0x2f78b8, 0.58, { clearcoat: 0.12, clearcoatRoughness: 0.5 }), apoio: P(0x9c9c96, 0.9), moveis: L(0xb8a58a),
    piso_porcelanato: P(COR_PISO.porcelanato, 0.5), piso_ceramica: P(COR_PISO.ceramica, 0.8), // 26/11: piso bege areia em tudo (garagem inclusive)
     piso_concreto: P(COR_PISO.concreto, 0.95), piso_grama: P(COR_PISO.grama, 0.95),
    lote: P(0xd9dccd, 0.95),
    rodape: P(0xd8cfbd, 0.5), ralo: L(0xc9ced1), ralo_fundo: L(0x1d2226), alcapao: L(0xf3f3ef), alcapao_moldura: L(0xcfcfc9),
    calcada: P(0xbdbab2, 0.95), rua: P(0x45484c, 0.95), guia: P(0xa8a8a2, 0.95), lixeira: L(0x15171a),
    muro_porta: L(0x6a737b), correio: L(0x8a2f26), varal: L(0xaeb4b8), arandela: L(0x2b2f33),
    lente: new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x000000, side: THREE.DoubleSide }),
  };
  // A caixa fina tem uma face frontal em cada lado. A mistura direta preserva
  // o fundo no render normal e na composição, com reflexo mais visível de raspão.
  _mats.vidro.onBeforeCompile = (sh) => {
    sh.uniforms.luzDia = luzDia;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float luzDia;')
      .replace('#include <opaque_fragment>', `
      vec3 vista = normalize(vViewPosition);
      float fresnel = pow(1.0 - clamp(dot(normal, vista), 0.0, 1.0), 2.0);
      vec3 direcao = inverseTransformDirection(reflect(-vista, normal), viewMatrix);
      vec3 ceu = mix(vec3(0.59, 0.68, 0.74), vec3(0.24, 0.42, 0.60), smoothstep(-0.1, 0.8, direcao.y));
      #ifdef USE_ENVMAP
        vec3 hdr = getIBLRadiance(vista, normal, 0.08);
        ceu = mix(ceu, hdr / (vec3(0.27) + hdr), 0.70);
      #endif
      outgoingLight = ceu * mix(0.10, 1.25, luzDia)
        + vec3(0.14, 0.21, 0.29) * fresnel * luzDia;
      diffuseColor.a += fresnel * mix(0.035, 0.86, luzDia);
      #include <opaque_fragment>`);
  };
  reflexoGranito(_mats.granito);
  iluminarAcabamento(_mats.forro, true);
  iluminarAcabamento(_mats.parede_interna);
  iluminarAcabamento(_mats.ceramica_parede);
  return _mats;
}

// ---------------------------------------------------------------- rufos (G 26/11)
/** Chapa de cabeca: placa por cima + abas caindo dos dois lados, ao longo de pts [{x,y,z}] (z = topo da parede). */
function chapaCabeca(ac, pts, esp) {
  const h = esp / 2 + RUFO_LADO;
  for (let k = 0; k + 1 < pts.length; k++) {
    const p = pts[k], q = pts[k + 1];
    const L = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    const nx = -(q.y - p.y) / L, ny = (q.x - p.x) / L;
    const zp = p.z + RUFO_ESP, zq = q.z + RUFO_ESP;
    ac.quad([p.x + nx * h, p.y + ny * h, zp], [q.x + nx * h, q.y + ny * h, zq], [q.x - nx * h, q.y - ny * h, zq], [p.x - nx * h, p.y - ny * h, zp]);
    for (const s of [1, -1]) {
      ac.quad([p.x + s * nx * h, p.y + s * ny * h, zp], [q.x + s * nx * h, q.y + s * ny * h, zq], [q.x + s * nx * h, q.y + s * ny * h, zq - RUFO_ABA], [p.x + s * nx * h, p.y + s * ny * h, zp - RUFO_ABA]);
    }
  }
}

/**
 * Rufos de uma parede/muro a->b com topo real topo(x,y):
 *  - cabeca de muro (chapa no topo) onde o topo fica em `base` (se `cabeca`);
 *  - contrarrufo (aba na parede + avental sobre a telha) onde a parede sobe acima da telha do lado;
 *  - chapa de cabeca na empena nesses mesmos trechos.
 * Cabecas de muro vao em saida.muro (permanentes, uma malha por trecho); o resto em saida.telhado.
 */
function rufosParede({ a, b, esp, base, topo, roofZ, cabeca, tipo, saida, mat, contra = true }) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (L < 1e-6) return;
  const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, nx = -uy, ny = ux;
  const n = Math.max(1, Math.ceil(L / 0.1));
  const d = esp / 2 + 0.08;
  const P = [];
  for (let k = 0; k <= n; k++) {
    const x = a[0] + ux * L * k / n, y = a[1] + uy * L * k / n;
    const t = topo(x, y);
    // V26/11: por lado, a agua mais alta que fica abaixo do topo da parede (a agua baixa sob um beiral alto tambem recebe contrarrufo)
    const pls = [1, -1].map((s) => {
      const px = x + s * nx * d, py = y + s * ny * d;
      const todos = roofZ.planos ? roofZ.planos(px, py) : [];
      const baixo = todos.filter((w) => t - (w.a * px + w.b * py + w.c) > LIM_RUFO);
      return baixo.length ? baixo.reduce((m, w) => (w.a * px + w.b * py + w.c > m.a * px + m.b * py + m.c ? w : m)) : null;
    });
    const alto = t > base + LIM_EMPENA;
    const flap = pls.map((w) => contra && w !== null);
    // V26/11: topo coberto pela telha (no eixo da parede) nao leva capa: ela furaria a telha inclinada
    const zc = roofZ(x, y), coberto = zc !== null && zc >= t + FOLGA_TELHA - 0.005;
    P.push({ x, y, t, pls, flap, cat: !alto ? (cabeca && t > base - 0.005 ? 'cabeca' : 'nada') : (flap[0] || flap[1]) && !coberto ? 'cap' : 'nada' });
  }
  // trechos continuos de mesma categoria (segmento k->k+1 so conta se os dois pontos concordam)
  const runs = [];
  for (let k = 0; k < n; k++) {
    const c = P[k].cat === P[k + 1].cat ? P[k].cat : 'nada';
    if (c === 'nada') continue;
    const ult = runs[runs.length - 1];
    if (ult && ult.cat === c && ult.fim === k) ult.fim = k + 1;
    else runs.push({ cat: c, ini: k, fim: k + 1 });
  }
  const acT = new Acum();
  for (const r of runs) {
    // V26/11: a capa fica no topo da parede (sob a telha), nunca acima da face de cima da telha
    const pts = P.slice(r.ini, r.fim + 1).map((p) => ({ x: p.x, y: p.y, z: r.cat === 'cabeca' ? base : p.t }));
    if (r.cat === 'cabeca') {
      const ac1 = new Acum();
      chapaCabeca(ac1, pts, esp);
      const m = ac1.mesh(mat);
      m.name = 'rufo_muro';
      m.userData = { tipo, topo: base, x0: pts[0].x, y0: pts[0].y, x1: pts[pts.length - 1].x, y1: pts[pts.length - 1].y };
      saida.muro.add(m);
    } else chapaCabeca(acT, pts, esp);
  }
  // contrarrufo: por lado, nos trechos em que a parede passa da telha daquele lado
  for (const [i, s] of [[0, 1], [1, -1]]) {
    for (let k = 0; k < n; k++) {
      const p = P[k], q = P[k + 1];
      if (!(p.flap[i] && q.flap[i])) continue;
      const o = s * (esp / 2 + 0.004), oa = o + s * CONTRA_AVENTAL;
      const pt = (e, off, z) => [e.x + nx * off, e.y + ny * off, z];
      // V26/11: chapa e avental no plano da propria agua (o avental acompanha o caimento)
      const zA = (e, off) => { const w = e.pls[i], x = e.x + nx * off, y = e.y + ny * off; return w.a * x + w.b * y + w.c; };
      const zp = zA(p, o), zq = zA(q, o);
      const alt = (e, z) => Math.min(z + CONTRA_ALTURA, e.t + RUFO_ESP); // V26/11b: a aba termina sob a capa (sem passar 1 cm do topo)
      // R01 27/11: normais para fora da parede e para cima (invertidas, a sombra riscava a chapa)
      const [e, f, ze, zf] = s > 0 ? [q, p, zq, zp] : [p, q, zp, zq];
      acT.quad(pt(e, o, ze), pt(f, o, zf), pt(f, o, alt(f, zf)), pt(e, o, alt(e, ze)));
      acT.quad(pt(f, o, zf + 0.006), pt(e, o, ze + 0.006), pt(e, oa, zA(e, oa) + 0.006), pt(f, oa, zA(f, oa) + 0.006));
      // R02 27/11: pontas de cada trecho de contrarrufo (na face da parede), para o arremate de canto
      const tem = (j) => j >= 0 && j < n && P[j].flap[i] && P[j + 1].flap[i];
      if (saida.pontas) for (const [v, sent, segue] of [[p, -1, tem(k - 1)], [q, 1, tem(k + 1)]]) {
        if (!segue) saida.pontas.push({ x: v.x + nx * o, y: v.y + ny * o, dir: [sent * ux, sent * uy], nrm: [s * nx, s * ny], w: v.pls[i], t: v.t });
      }
    }
  }
  if (!acT.vazio()) {
    const m = acT.mesh(mat);
    m.name = 'rufo_telhado_trecho';
    saida.telhado.add(m);
  }
}

/**
 * R02 27/11: arremate de canto dos contrarrufos. Num canto interno, o contrarrufo de cada parede para antes do encontro das
 * faces (a amostra da ponta da parede ja cai fora da agua) e sobrava um quadrado de telha a vista. Para cada par de pontas
 * de paredes perpendiculares, na mesma agua, cada uma avancando contra o lado em que a outra tem a telha e a ate 20 cm do
 * encontro das faces: a chapa e o avental das duas seguem ate esse encontro.
 */
function arrematesDeCanto(pontas, grupo, mat) {
  const ac = new Acum(), cantos = [];
  const quad = (a, b, c, d, nrm) => { // vertices na ordem que deixa a normal para o lado de nrm
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const g = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (g[0] * nrm[0] + g[1] * nrm[1] + g[2] * nrm[2] >= 0) ac.quad(a, b, c, d); else ac.quad(d, c, b, a);
  };
  for (let i = 0; i < pontas.length; i++) for (let j = i + 1; j < pontas.length; j++) {
    const A = pontas[i], B = pontas[j];
    if (A.w !== B.w) continue;
    if (A.nrm[0] * B.dir[0] + A.nrm[1] * B.dir[1] > -0.99 || B.nrm[0] * A.dir[0] + B.nrm[1] * A.dir[1] > -0.99) continue;
    const ta = (B.x - A.x) * A.dir[0] + (B.y - A.y) * A.dir[1], tb = (A.x - B.x) * B.dir[0] + (A.y - B.y) * B.dir[1];
    if (!(ta > 1e-4 && ta <= 0.2 && tb > 1e-4 && tb <= 0.2)) continue;
    const cx = A.x + A.dir[0] * ta, cy = A.y + A.dir[1] * ta;
    const z = (x, y) => A.w.a * x + A.w.b * y + A.w.c;
    for (const e of [A, B]) {
      const alt = (zz) => Math.min(zz + CONTRA_ALTURA, e.t + RUFO_ESP);
      const ax = e.nrm[0] * CONTRA_AVENTAL, ay = e.nrm[1] * CONTRA_AVENTAL;
      quad([e.x, e.y, z(e.x, e.y)], [cx, cy, z(cx, cy)], [cx, cy, alt(z(cx, cy))], [e.x, e.y, alt(z(e.x, e.y))], [e.nrm[0], e.nrm[1], 0]);
      quad([e.x, e.y, z(e.x, e.y) + 0.006], [cx, cy, z(cx, cy) + 0.006], [cx + ax, cy + ay, z(cx + ax, cy + ay) + 0.006], [e.x + ax, e.y + ay, z(e.x + ax, e.y + ay) + 0.006], [0, 0, 1]);
    }
    cantos.push([cx, cy]);
  }
  if (ac.vazio()) return;
  const m = ac.mesh(mat);
  m.name = 'rufo_telhado_canto';
  m.userData = { tipo: 'arremate_canto', cantos };
  grupo.add(m);
}

// ---------------------------------------------------------------- casa
/** opts: { roofZ (funcao com as aguas das casas vizinhas), xCorpo (fim do corpo fechado mais longo) } */
export function construirCasa(d, opts = {}) {
  const M = materiais();
  const PRM = opts.parametros || {};
  const MURO_H = PRM.muro_altura ?? MURO_H_PAD;
  const VIS = PRM.visual || {};
  const roofZ = opts.roofZ || criarRoofZ([d]);
  const sinal = d.lote_poly.some((p) => p[1] > 0) ? 1 : -1;
  const fechados = d.ambientes.filter((a) => a.coberto && !ABERTOS.has(a.nome)).map((a) => a.poligono);
  const emFechado = (x, y) => fechados.some((poly) => pip(x, y, poly));
  const fonteInterior = fontesInternas(d, roofZ, pip);

  const raiz = new THREE.Group();
  raiz.name = 'casa_' + d.lote;
  raiz.userData = { lote: d.lote, dados: d };
  const sub = {};
  for (const n of ['pisos', 'paredes', 'empenas', 'aberturas', 'forro', 'cobertura', 'metalon', 'moveis', 'externo', 'caixa', 'pingadeiras', 'rufo_muro', 'rufo_telhado',
    'soleiras', 'rodapes', 'ralos', 'urbano', 'muro_itens', 'varal', 'arandelas']) {
    sub[n] = new THREE.Group();
    sub[n].name = n;
    raiz.add(sub[n]);
  }
  const A = {};
  const ac = (nome) => (A[nome] ||= new Acum());
  for (const peca of [...construirMoveis(d, (nome) => (FORA.has(nome) ? Z_FORA : 0)).children]) sub.moveis.add(peca);
  const faixas = sub.moveis.children.filter((o) => ['bancada', 'armario_baixo', 'tanque'].includes(o.name)).map((o) => {
    const { bbox: b, ambiente } = o.userData;
    // Acima do tampo modelado: bancada 0,84 m, borda do tanque 0,90 m.
    const z0 = o.position.z + (o.name === 'tanque' ? 0.90 : 0.84);
    return { b, z0, z1: z0 + 0.60, ambiente: d.ambientes.find((a) => a.nome === ambiente) };
  });
  for (const nome of ['parede', 'muro', 'mureta']) ac(nome).faixas = faixas;
  ac('parede').cortesZ = [1.5, d.cobertura.forro_z];
  let boxWC = null; // box do W.C. (para o revestimento ceramico das paredes)
  // box do W.C.: parte do fundo alem da linha de moveis que cruza a largura toda (a mais afastada da porta)
  function achaBox() {
    let box = null, boxLinhas = [];
    const wc = d.ambientes.find((a) => a.nome === 'W.C.');
    if (wc) {
      const xs = wc.poligono.map((p) => p[0]), ys = wc.poligono.map((p) => Math.abs(p[1]));
      const [x0, x1, lo, hi] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const linhas = d.moveis.filter((m) => m.geom === 'linha' && Math.abs(m.pontos[0][1] - m.pontos[1][1]) < 1e-6
        && Math.abs(Math.abs(m.pontos[1][0] - m.pontos[0][0]) - (x1 - x0)) < 0.05 && Math.abs(m.pontos[0][1]) > lo && Math.abs(m.pontos[0][1]) < hi);
      if (linhas.length) {
        const yb = Math.max(...linhas.map((m) => Math.abs(m.pontos[0][1])));
        if (hi - yb > 0.3) { box = { x0, x1, lo, yb, hi }; boxLinhas = linhas.map((m) => Math.abs(m.pontos[0][1])).filter((v) => Math.abs(v - yb) < 0.1); }
      }
    }
    return { box, boxLinhas };
  }
  boxWC = achaBox().box;
  if (boxWC) ac('parede').cortesY = [sinal * boxWC.yb];
  const saida = { muro: sub.rufo_muro, telhado: sub.rufo_telhado, pontas: [] };

  // topo da telha sob um ponto de parede (null se nao ha telha por perto).
  // V26/11: so a telha da propria casa (a parede nao sobe ate a telha do vizinho); fora da agua, o plano achado ao lado
  // e avaliado na face da parede (o topo acompanha a borda da telha, sem fresta).
  const roofProprio = criarRoofZ([d]);
  const topoTelha = (x, y, nx, ny, esp) => {
    let z = roofProprio(x, y);
    // V27/11: ponta da parede dentro da espessura do paredao (alem do eixo da divisa): vale a telha na divisa (sem dente em V)
    if (z === null && sinal * y < 0.002 && Math.abs(y) < 0.2) z = roofProprio(x, sinal * 0.002);
    for (const s of [1, -1]) {
      if (z !== null) break;
      const w = roofProprio.planos(x + s * nx * 0.2, y + s * ny * 0.2);
      if (w.length) z = Math.max(...w.map((p) => p.a * (x + s * nx * esp / 2) + p.b * (y + s * ny * esp / 2) + p.c));
    }
    return z === null ? null : z - FOLGA_TELHA;
  };

  // Ajuste da REV01 (V27/11): a caixa d'agua apoia nas paredes; sob ela a alvenaria para na base da caixa (a parede
  // Circulacao/W.C. subia ate a telha por dentro do volume da caixa e ela aparecia fatiada). (nx, ny) = normal unitaria da parede.
  const cxA = d.cobertura.caixa_dagua;
  const sobCaixa = (x, y, z, nx, ny, esp) => {
    if (!cxA) return z;
    const dx = x - cxA.centro[0], dy = y - cxA.centro[1], R = cxA.diametro / 2;
    const lat = Math.abs(dx * nx + dy * ny), ao = Math.abs(-dx * ny + dy * nx);
    if (lat >= R + esp / 2) return z;
    return ao < Math.sqrt(R * R - Math.max(0, lat - esp / 2) ** 2) + 0.1 ? Math.min(z, cxA.centro[2]) : z;
  };

  /** V27/11: cota mais baixa da telha propria (menos a folga) no eixo a->b, limitada a `base`. */
  const corteSobTelha = (a, b, base) => {
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.1));
    let corte = base;
    for (let k = 0; k <= n; k++) {
      const z = roofProprio(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n);
      if (z !== null) corte = Math.min(corte, z - FOLGA_TELHA);
    }
    return corte;
  };

  /** parede/muro com empena ate a telha quando exposta; `sobe` false: fica na altura base, so com a chapa de cabeca. */
  function paredeComEmpena(a, b, esp, base, matBase, exposta, sobe = true, contra = true) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // V27/11 (TELHADO REV01): parede da casa sob a agua principal que desce abaixo do pe-direito (Cozinha/Sala do 03A junto
    // ao muro lateral): a alvenaria para sob a telha, sem atravessa-la. `corte` = cota mais baixa da telha (menos a folga) no eixo.
    const corte = matBase === 'parede' && exposta && sobe ? corteSobTelha(a, b, base) : base;
    faixa(ac(matBase), a, b, esp, Z_BASE, corte);
    if (!exposta) return;
    const nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
    const tipo = matBase === 'muro' ? 'muro' : 'parede';
    if (!sobe) {
      // V26/11: muro externo fica em muro_altura; o contrarrufo do servico vem da calha de encosto (sem peca duplicada)
      rufosParede({ a, b, esp, base, topo: () => base, roofZ, cabeca: true, tipo, saida, mat: M.rufo, contra: false });
      return;
    }
    const topo = (x, y) => {
      const t = topoTelha(x, y, nx, ny, esp);
      return sobCaixa(x, y, t === null ? base : corte < base ? t : Math.max(base, t), nx, ny, esp);
    };
    faixa(ac('empena'), a, b, esp, corte, topo);
    rufosParede({ a, b, esp, base, topo, roofZ, cabeca: true, tipo, saida, mat: M.rufo, contra });
  }

  /** V26/11: muro externo do lote a->b; so sobe ate a telha no trecho em que ele e a parede da casa
   * (lado de dentro, a 0,03 ou 0,10 m da face, em ambiente fechado ou em parede do JSON). Demais trechos: muro_altura. */
  const poligonosCasa = [...fechados, ...d.paredes.filter((p) => p.tipo === 'parede' && p.poligono).map((p) => p.poligono)];
  function muroDoLote(a, b, esp, base, dentro) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
    const ks = [esp / 2 + 0.03, esp / 2 + 0.1];
    const ts = [0, L];
    for (const poly of poligonosCasa) for (const q of poly) {
      const t = (q[0] - a[0]) * ux + (q[1] - a[1]) * uy;
      if (t > 0 && t < L) ts.push(t);
    }
    ts.sort((p, q) => p - q);
    const casaEm = (t) => ks.some((k) => { const x = a[0] + ux * t + dentro[0] * k, y = a[1] + uy * t + dentro[1] * k; return poligonosCasa.some((poly) => pip(x, y, poly)); });
    const runs = [];
    for (let i = 0; i + 1 < ts.length; i++) {
      if (ts[i + 1] - ts[i] < 1e-6) continue;
      const c = casaEm((ts[i] + ts[i + 1]) / 2), ult = runs[runs.length - 1];
      if (ult && ult.c === c) ult.t1 = ts[i + 1];
      else runs.push({ c, t0: ts[i], t1: ts[i + 1] });
    }
    const P = (t) => [a[0] + ux * t, a[1] + uy * t];
    for (const r of runs) paredeComEmpena(P(r.t0), P(r.t1), esp, base, 'muro', true, r.c);
  }

  const lateralExposta = (a, b, esp) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, k = esp / 2 + 0.1;
    return !emFechado(mx + nx * k, my + ny * k) || !emFechado(mx - nx * k, my - ny * k);
  };

  // ---- paredes (o vao das aberturas e cortado quando o JSON nao o abre)
  const retas = d.paredes.filter((p) => p.tipo === 'parede');
  function hospedeira(ab) {
    const ux = Math.cos(ab.angulo), uy = Math.sin(ab.angulo);
    let melhor = null;
    for (const p of retas) {
      const L = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]);
      const tx = (p.b[0] - p.a[0]) / L, ty = (p.b[1] - p.a[1]) / L;
      if (Math.abs(tx * uy - ty * ux) > 0.05) continue;
      const dx = ab.centro[0] - p.a[0], dy = ab.centro[1] - p.a[1];
      const off = dx * -ty + dy * tx, t = dx * tx + dy * ty;
      if (Math.abs(off) > p.esp / 2 + 0.08) continue;
      const dist = t < 0 ? -t : t > L ? t - L : 0;
      if (dist > ab.largura) continue;
      const score = Math.abs(off) + dist;
      if (!melhor || score < melhor.score) melhor = { p, off, nx: -ty, ny: tx, score };
    }
    return melhor;
  }
  const cortes = new Map(); // parede -> intervalos [t0,t1] ao longo de a->b
  for (const ab of d.aberturas) {
    if (ab.tipo === 'portao') continue;
    const h = hospedeira(ab);
    if (!h) continue;
    const p = h.p, L = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]);
    const t = ((ab.centro[0] - p.a[0]) * (p.b[0] - p.a[0]) + (ab.centro[1] - p.a[1]) * (p.b[1] - p.a[1])) / L;
    if (t > ab.largura / 2 && t < L - ab.largura / 2 + 1e-6) {
      if (!cortes.has(p)) cortes.set(p, []);
      cortes.get(p).push([t - ab.largura / 2, t + ab.largura / 2]);
    }
  }
  const paredes = [];
  for (const p of d.paredes) {
    const iv = cortes.get(p);
    if (!iv) { paredes.push({ ...p }); continue; }
    const L = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]);
    const ponto = (t) => [p.a[0] + ((p.b[0] - p.a[0]) * t) / L, p.a[1] + ((p.b[1] - p.a[1]) * t) / L];
    let cur = 0;
    for (const [t0, t1] of iv.sort((m, n) => m[0] - n[0])) {
      if (t0 - cur > 0.01) paredes.push({ ...p, a: ponto(cur), b: ponto(t0) });
      cur = Math.max(cur, t1);
    }
    if (L - cur > 0.01) paredes.push({ ...p, a: ponto(cur), b: ponto(L) });
  }
  // Na quina da área de serviço, dois trechos colineares se sobrepõem na
  // espessura da parede transversal. A face exposta dessa emenda cintilava.
  const servico = d.ambientes.find((a) => a.nome === 'A. Servico');
  if (servico) {
    for (const p of paredes) {
      if (p.tipo !== 'parede' || Math.abs(p.a[0] - p.b[0]) > 1e-6) continue;
      const [inicio, fim] = p.a[1] < p.b[1] ? [p.a, p.b] : [p.b, p.a];
      const [x, y] = inicio;
      const quina = servico.poligono.some(([qx, qy]) =>
        Math.abs(Math.abs(x - qx) - p.esp / 2) < 0.002 && Math.abs(y - qy) < 0.002);
      if (!quina) continue;
      const anterior = paredes.find((q) => q !== p && q.tipo === p.tipo && q.esp === p.esp && q.altura === p.altura
        && Math.abs(q.a[0] - x) < 1e-6 && Math.abs(q.b[0] - x) < 1e-6
        && Math.min(q.a[1], q.b[1]) < y && Math.max(q.a[1], q.b[1]) > y
        && Math.max(q.a[1], q.b[1]) - y <= p.esp + 0.003 && Math.max(q.a[1], q.b[1]) < fim[1]);
      if (anterior) {
        const ajustado = [x, Math.max(anterior.a[1], anterior.b[1])];
        if (inicio === p.a) p.a = ajustado; else p.b = ajustado;
      }
    }
  }
  const naDivisa = (p) => Math.abs(p.a[1]) < 0.02 && Math.abs(p.b[1]) < 0.02;
  for (const p of paredes) {
    let [a, b] = [p.a, p.b];
    if (p.tipo === 'muro') {
      // muro do dado (parede fora do corpo fechado). Na divisa ele e um so para as duas casas: do fim do corpo mais longo
      // ate a frente quem desenha e o grupo da divisa; antes disso o lugar e da parede do corpo do vizinho
      if (naDivisa(p) && opts.xCorpo !== undefined) continue;
      paredeComEmpena(a, b, p.esp, p.altura, 'muro', true, false);
      continue;
    }
    if (p.tipo === 'mureta') {
      faixa(ac('mureta'), a, b, p.esp, Z_BASE, p.altura);
      rufosParede({ a, b, esp: p.esp, base: p.altura, topo: () => p.altura, roofZ, cabeca: true, tipo: 'mureta', saida, mat: M.rufo });
      continue;
    }
    // V26/11: na divisa a parede fica no pe-direito; o fechamento ate a telha e o `divisa_casa` do JSON (uma geometria so por volume)
    // parede sob o oitao do JSON: o contrarrufo do encontro com a garagem e o do oitao (sem peca duplicada)
    const px0 = (d.cobertura.fechamentos || [])[0]?.plano_x;
    const sobOitao = px0 !== undefined && Math.abs(a[0] - b[0]) < 1e-6 && p.poligono && Math.abs(Math.max(...p.poligono.map((q) => q[0])) - px0) < 0.01;
    paredeComEmpena(a, b, p.esp, p.altura, 'parede', !naDivisa(p) && lateralExposta(a, b, p.esp), true, !sobOitao);
  }

  // ---- aberturas (vergas, peitoris, vidros, folhas); o vao ja existe nas paredes do JSON
  for (const ab of d.aberturas) {
    const ux = Math.cos(ab.angulo), uy = Math.sin(ab.angulo), w = ab.largura;
    if (ab.tipo === 'portao') {
      const pa = [ab.centro[0] - ux * w / 2, ab.centro[1] - uy * w / 2], pb = [ab.centro[0] + ux * w / 2, ab.centro[1] + uy * w / 2];
      faixa(ac('portao'), pa, pb, 0.05, 0.05, ab.altura);
      // T9: modulacao vertical do portao (nervuras a cada ~15 cm, como as linhas da prancha)
      const nr = Math.max(1, Math.round(w / 0.15));
      for (let k = 1; k < nr; k++) {
        const t = k / nr, px = pa[0] + (pb[0] - pa[0]) * t, py = pa[1] + (pb[1] - pa[1]) * t;
        faixa(ac('portao_nervura'), [px, py], [px + ux * 0.025, py + uy * 0.025], 0.062, 0.1, ab.altura - 0.05);
      }
      continue;
    }
    const h = hospedeira(ab);
    const esp = h ? h.p.esp : 0.13;
    const c = h ? [ab.centro[0] - h.nx * h.off, ab.centro[1] - h.ny * h.off] : ab.centro;
    const a = [c[0] - ux * w / 2, c[1] - uy * w / 2], b = [c[0] + ux * w / 2, c[1] + uy * w / 2];
    const z1 = ab.peitoril + ab.altura;
    const exposta = lateralExposta(a, b, esp);
    const nx = -uy, ny = ux;
    if (ab.peitoril > 0.001) faixa(ac('parede'), a, b, esp, Z_BASE, ab.peitoril);
    const corteV = exposta ? Math.max(z1, corteSobTelha(a, b, PD)) : PD; // V27/11: verga sob a telha que desce abaixo do pe-direito
    faixa(ac('parede'), a, b, esp, z1, corteV);
    if (exposta) {
      const topo = (x, y) => {
        const t = topoTelha(x, y, nx, ny, Math.abs(c[1]) < 0.2);
        return sobCaixa(x, y, t === null ? PD : corteV < PD ? Math.max(corteV, t) : Math.max(PD, t), nx, ny, esp);
      };
      faixa(ac('empena'), a, b, esp, corteV, topo);
      rufosParede({ a, b, esp, base: PD, topo, roofZ, cabeca: true, tipo: 'parede', saida, mat: M.rufo });
    }
    if (ab.tipo === 'janela') {
      // pingadeira de granito no peitoril; avanca para o lado de fora (o que nao e ambiente fechado)
      const k = esp / 2 + 0.2;
      const dentro = (sg) => emFechado(c[0] + sg * nx * k, c[1] + sg * ny * k);
      const sgn = dentro(1) && !dentro(-1) ? -1 : 1;
      const out = [nx * sgn, ny * sgn];
      const prof = esp + PING_AVANCO + PING_INTERNO;
      const placa = new THREE.Mesh(new THREE.BoxGeometry(w + 2 * PING_LADO, prof, PING_ESP), M.granito);
      const eixoU = new THREE.Vector3(ux, uy, 0);
      const eixoN = new THREE.Vector3(out[0], out[1], 0);
      if (eixoU.clone().cross(eixoN).z < 0) eixoU.negate();
      const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(eixoU, eixoN, new THREE.Vector3(0, 0, 1)));
      q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -PING_CAIMENTO));
      placa.quaternion.copy(q);
      const desloc = (PING_AVANCO - PING_INTERNO) / 2;
      placa.position.set(c[0] + out[0] * desloc, c[1] + out[1] * desloc, ab.peitoril - PING_ESP / 2 + 0.004);
      placa.name = 'pingadeira';
      placa.userData = { id: ab.id, peitoril: ab.peitoril, centro: ab.centro, sai: out };
      sub.pingadeiras.add(placa);
    }
    if (ab.tipo === 'porta' && ab.material === 'madeira') {
      faixa(ac('madeira'), a, b, 0.04, 0, ab.altura);
    } else {
      // blindex: vidro transparente com moldura fina
      faixa(ac('vidro'), a, b, 0.02, ab.peitoril, z1);
      const mo = 0.04;
      faixa(ac('moldura'), a, [a[0] + ux * mo, a[1] + uy * mo], 0.05, ab.peitoril, z1);
      faixa(ac('moldura'), [b[0] - ux * mo, b[1] - uy * mo], b, 0.05, ab.peitoril, z1);
      faixa(ac('moldura'), a, b, 0.05, z1 - mo, z1);
      faixa(ac('moldura'), a, b, 0.05, ab.peitoril, ab.peitoril + mo);
    }
  }

  // ---- muros do lote (frente com portoes, laterais, fundo); a divisa fica no grupo compartilhado
  const portoes = d.aberturas.filter((a) => a.tipo === 'portao').map((a) => {
    const [lo, hi] = [Math.abs(a.centro[1]) - a.largura / 2, Math.abs(a.centro[1]) + a.largura / 2];
    return [lo, hi];
  }).sort((p, q) => p[0] - q[0]);
  const xf = Math.max(...d.lote_poly.map((p) => p[0]));
  let cur = 0;
  const trechos = []; // H 26/11: trechos de muro da frente (|y|) entre portoes
  for (const [lo, hi] of [...portoes, [6, 6]]) {
    if (lo > cur + 0.01) trechos.push([cur, lo]);
    if (lo > cur + 0.01) {
      muroDoLote([xf - MURO_ESP / 2, sinal * cur], [xf - MURO_ESP / 2, sinal * lo], MURO_ESP, MURO_H, [-1, 0]);
      faixa(ac('fachada_faixa'), [xf - MURO_ESP / 2, sinal * cur], [xf - MURO_ESP / 2, sinal * lo], MURO_ESP + 0.02, Z_BASE, BARRADO_H); // barrado: embasamento escuro na frente
    }
    cur = Math.max(cur, hi);
  }
  // V26/11: viga de respaldo continua na frente (y 0 a 6 de cada casa = -6 a +6 no total), sobre portoes, portas e pilares
  {
    const vl = PRM.viga_respaldo_largura ?? 0.15, va = PRM.viga_respaldo_altura ?? 0.30;
    const z1 = MURO_H, z0 = PRM.portao_altura ?? (MURO_H - va);
    const viga = new THREE.Mesh(new THREE.BoxGeometry(vl, 6, z1 - z0), M.muro);
    viga.position.set(xf - MURO_ESP / 2, sinal * 3, (z0 + z1) / 2);
    viga.name = 'viga_respaldo';
    sub.externo.add(viga);
    viga.userData = { tipo: 'viga_respaldo', largura: vl, altura: z1 - z0, y0: 0, y1: sinal * 6, z0, z1 };
    // capa continua sobre os vaos dos portoes (os trechos de muro ja tem a sua)
    for (const [lo, hi] of portoes) {
      const ac1 = new Acum();
      chapaCabeca(ac1, [{ x: xf - MURO_ESP / 2, y: sinal * lo, z: z1 }, { x: xf - MURO_ESP / 2, y: sinal * hi, z: z1 }], MURO_ESP);
      const m = ac1.mesh(M.rufo);
      m.name = 'rufo_muro';
      m.userData = { tipo: 'muro', topo: z1, x0: xf - MURO_ESP / 2, y0: sinal * lo, x1: xf - MURO_ESP / 2, y1: sinal * hi };
      saida.muro.add(m);
    }
  }
  const yl = sinal * (6 - MURO_ESP / 2);
  const muroEncosto = d.cobertura.muro_encosto;
  if (muroEncosto) {
    const { x0, x1, z_topo: topo } = muroEncosto;
    muroDoLote([0, yl], [x0, yl], MURO_ESP, MURO_H, [0, -sinal]);
    paredeComEmpena([x0, yl], [x1, yl], MURO_ESP, topo, 'muro', true, false);
    muroDoLote([x1, yl], [xf, yl], MURO_ESP, MURO_H, [0, -sinal]);
  } else {
    muroDoLote([0, yl], [xf, yl], MURO_ESP, MURO_H, [0, -sinal]);
  }
  const yFundo = Math.max(...d.paredes.filter((p) => p.a[0] < 0.2 && p.b[0] < 0.2).flatMap((p) => [Math.abs(p.a[1]), Math.abs(p.b[1])]));
  muroDoLote([MURO_ESP / 2, sinal * yFundo], [MURO_ESP / 2, sinal * 6], MURO_ESP, MURO_H, [1, 0]);

  // ---- H 26/11: pisos por ambiente (com nivel), soleiras, rodapes, ralos, alcapao, entorno e itens externos
  const caixaGeo = (w, h, p) => new THREE.BoxGeometry(w, h, p);
  const adicionar = (grupo, geo, mat, x, y, z, nome) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (nome) m.name = nome;
    grupo.add(m);
    return m;
  };
  // ---- passagem Circulacao <-> Cozinha/Sala: porta de madeira (batente + folha 0,90 em vao 0,99) e parede acima do vao; o vao nao muda de lugar
  {
    const bbA = (a) => { const xs = a.poligono.map((q) => q[0]), ys = a.poligono.map((q) => q[1]); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; };
    const ci = d.ambientes.find((a) => a.nome === 'Circulacao'), co = d.ambientes.find((a) => a.nome === 'Cozinha/Sala');
    if (ci && co) {
      const [A1, B1] = [bbA(ci), bbA(co)];
      const ylo = Math.max(A1.y0, B1.y0), yhi = Math.min(A1.y1, B1.y1), gap = B1.x0 - A1.x1;
      if (gap > -0.01 && gap < 0.3 && yhi - ylo > PASSAGEM_VAO - 0.05) {
        const xp = (A1.x1 + B1.x0) / 2, esp = Math.max(gap, 0.13), yc = (ylo + yhi) / 2;
        const hp = PRM.porta_altura ?? 2.1, bat = (PASSAGEM_VAO - PASSAGEM_FOLHA) / 2;
        const g = new THREE.Group();
        g.name = 'porta_passagem';
        g.userData = { id: 'P1', tipo: 'porta', material: 'madeira', vao: PASSAGEM_VAO, folha: PASSAGEM_FOLHA, altura: hp, abre_para: 'Circulacao', partes: ['folha', 'batente', 'verga'], centro: [xp, yc] };
        const caixa = (w, dd, hh, x, y, z0, nome) => adicionar(g, caixaGeo(w, dd, hh), M.madeira, x, y, z0 + hh / 2, nome);
        const jamb = (yb) => caixa(esp, bat + 0.005, hp + bat, xp, yb, 0, 'batente');
        jamb(yc - PASSAGEM_VAO / 2 + (bat + 0.005) / 2 - 0.005);
        jamb(yc + PASSAGEM_VAO / 2 - (bat + 0.005) / 2 + 0.005);
        caixa(esp, PASSAGEM_VAO + 0.02, bat, xp, yc, hp, 'batente');
        caixa(0.035, PASSAGEM_FOLHA, hp - 0.01, xp, yc, 0.01, 'folha');
        for (const sx of [1, -1]) caixa(0.03, 0.02, 0.02, xp + sx * 0.03, yc + 0.34, 1.0, 'macaneta').scale.set(1, 6, 1);
        sub.aberturas.add(g);
        faixa(ac('parede'), [xp, ylo], [xp, yhi], esp, hp + bat, PD);
      }
    }
  }

  function detalhes() {
    const acab = (opts.acabamentos && opts.acabamentos.ambientes) || {};
    const wc = d.ambientes.find((a) => a.nome === 'W.C.');
    // box do W.C.: parte do fundo alem da linha de moveis que cruza a largura toda (a mais afastada da porta)
    const { box, boxLinhas } = achaBox();
    // piso do ambiente vem do acabamentos.json (texto livre); o do JSON do desenho so vale se faltar
    const tipoPiso = (a) => tipoPisoAcab(a, acab);
    const pisoMesh = (pts, a, nivel, i, extra = {}) => {
      const a1 = new Acum();
      poligonoPlano(a1, pts, () => nivel + i * PISO_DZ);
      const tp = tipoPiso(a);
      const m = a1.mesh(M['piso_' + tp]);
      m.name = 'piso';
      m.userData = { amb: a.nome, piso: tp, nivel, ...extra };
      sub.pisos.add(m);
    };
    d.ambientes.forEach((a, i) => {
      const nivel = FORA.has(a.nome) ? Z_FORA : 0;
      if (a.nome === 'W.C.' && box) {
        const s = sinal, { x0, x1, lo, yb, hi } = box;
        pisoMesh([[x0, s * lo], [x1, s * lo], [x1, s * yb], [x0, s * yb]], a, 0, i);
        pisoMesh([[x0, s * yb], [x1, s * yb], [x1, s * hi], [x0, s * hi]], a, Z_FORA, i, { box: true });
        ac('piso_ceramica').quad([x0, s * yb, Z_FORA], [x1, s * yb, Z_FORA], [x1, s * yb, 0], [x0, s * yb, 0]); // degrau de 2 cm do box
      } else pisoMesh(a.poligono, a, nivel, i);
    });

    // soleira de granito em cada porta (largura da porta x espessura da parede x 2 cm)
    for (const ab of d.aberturas) {
      if (ab.tipo !== 'porta') continue;
      const h = hospedeira(ab);
      const esp = h ? h.p.esp : 0.13;
      const c = h ? [ab.centro[0] - h.nx * h.off, ab.centro[1] - h.ny * h.off] : ab.centro;
      const m = adicionar(sub.soleiras, caixaGeo(ab.largura, esp, SOLEIRA_ESP), M.granito, c[0], c[1], SOLEIRA_TOPO - SOLEIRA_ESP / 2, 'soleira');
      m.rotation.z = ab.angulo;
      m.userData = { id: ab.id, centro: ab.centro };
    }

    // rodape h=7 cm nos ambientes com rodape no JSON de acabamentos; so junto a parede e fora dos vaos de porta
    const paredesRetas = d.paredes.filter((p) => p.tipo === 'parede');
    const distSeg = (x, y, p) => {
      const dx = p.b[0] - p.a[0], dy = p.b[1] - p.a[1], L2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((x - p.a[0]) * dx + (y - p.a[1]) * dy) / L2));
      return Math.hypot(x - (p.a[0] + dx * t), y - (p.a[1] + dy * t));
    };
    const noVao = (x, y, ab) => {
      const ux = Math.cos(ab.angulo), uy = Math.sin(ab.angulo);
      const dx = x - ab.centro[0], dy = y - ab.centro[1];
      return Math.abs(dx * ux + dy * uy) <= ab.largura / 2 + 0.01 && Math.abs(-dx * uy + dy * ux) <= 0.2;
    };
    for (const a of d.ambientes) {
      const info = acab[a.nome];
      if (!info || !info.rodape || info.rodape === '-') continue;
      const P = a.poligono;
      let area2 = 0;
      for (let k = 0; k < P.length; k++) { const q = P[(k + 1) % P.length]; area2 += P[k][0] * q[1] - q[0] * P[k][1]; }
      const ac1 = new Acum();
      for (let k = 0; k < P.length; k++) {
        const p = P[k], q = P[(k + 1) % P.length];
        const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (L < 0.05) continue;
        const ux = (q[0] - p[0]) / L, uy = (q[1] - p[1]) / L;
        const nx = area2 > 0 ? -uy : uy, ny = area2 > 0 ? ux : -ux; // para dentro do ambiente
        const N = Math.ceil(L / 0.05);
        let ini = null;
        const fecha = (t1) => {
          if (ini !== null && t1 - ini >= 0.08) {
            const o = RODAPE_ESP / 2;
            faixa(ac1, [p[0] + ux * ini + nx * o, p[1] + uy * ini + ny * o], [p[0] + ux * t1 + nx * o, p[1] + uy * t1 + ny * o], RODAPE_ESP, 0, RODAPE_H);
          }
          ini = null;
        };
        for (let j = 0; j < N; j++) {
          const t = (j + 0.5) * L / N;
          const x = p[0] + ux * t, y = p[1] + uy * t;
          const fx = x - nx * 0.04, fy = y - ny * 0.04; // ponto logo atras da face (dentro da parede)
          const apoiado = paredesRetas.some((w) => distSeg(fx, fy, w) <= w.esp / 2 + 0.02)
            || d.aberturas.some((ab) => ab.tipo === 'janela' && noVao(fx, fy, ab));
          const porta = d.aberturas.some((ab) => ab.tipo === 'porta' && noVao(x, y, ab));
          if (apoiado && !porta) { if (ini === null) ini = j * L / N; } else fecha(j * L / N);
        }
        fecha(L);
      }
      if (!ac1.vazio()) {
        const m = ac1.mesh(M.rodape);
        m.name = 'rodape';
        m.userData = { amb: a.nome };
        sub.rodapes.add(m);
      }
    }

    // ralos: grelha 15x15 so na A. Servico (garagem cai 1% para a frente, sem ralo), box do W.C. com ralo linear
    const grelha = (cx, cy, nivel, amb) => {
      const g = new THREE.Group();
      g.name = 'ralo';
      g.userData = { amb, tipo: 'grelha', lado: RALO };
      adicionar(g, caixaGeo(RALO, RALO, 0.01), M.ralo, 0, 0, 0);
      adicionar(g, caixaGeo(RALO - 0.04, RALO - 0.04, 0.012), M.ralo_fundo, 0, 0, 0.0005);
      g.position.set(cx, cy, nivel + 0.004 - 0.005);
      sub.ralos.add(g);
    };
    for (const a of d.ambientes) {
      if (a.nome !== 'A. Servico') continue; // garagem e area descoberta nao tem ralo (V26/11)
      const xs = a.poligono.map((p) => p[0]), ys = a.poligono.map((p) => p[1]);
      const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      const cx = a.nome === 'A. Servico' ? (Math.min(...xs) + Math.max(...xs)) / 2 : Math.max(...xs) - 0.3;
      grelha(cx, cy, Z_FORA, a.nome);
    }
    if (box) {
      // ralo do box: o simbolo do desenho (circulo com cruz dentro do box); sem ele, ralo linear junto a soleira
      const sim = d.moveis.find((m) => m.geom === 'circulo' && Math.abs(m.centro[1]) > box.yb && Math.abs(m.centro[1]) < box.hi && m.centro[0] > box.x0 && m.centro[0] < box.x1
        && d.moveis.filter((l) => l.geom === 'linha' && l.pontos.every((q) => Math.abs(q[0] - m.centro[0]) <= m.raio + 0.01 && Math.abs(q[1] - m.centro[1]) <= m.raio + 0.01)).length >= 2);
      const g = new THREE.Group();
      g.name = 'ralo';
      if (sim) {
        g.userData = { amb: 'W.C.', tipo: 'circular', raio: sim.raio };
        const disco = (r, h, mat, z) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 28), mat); m.rotation.x = Math.PI / 2; m.position.z = z; g.add(m); };
        disco(sim.raio, 0.01, M.ralo, 0);
        disco(sim.raio - 0.015, 0.012, M.ralo_fundo, 0.0005);
        for (const ang of [0, Math.PI / 2]) { const t = adicionar(g, caixaGeo(2 * sim.raio - 0.03, 0.008, 0.014), M.ralo, 0, 0, 0.0008); t.rotation.z = ang; }
        g.position.set(sim.centro[0], sinal * Math.abs(sim.centro[1]), Z_FORA + 0.004 - 0.005);
      } else {
        g.userData = { amb: 'W.C.', tipo: 'linear' };
        const comp = Math.min(0.8, box.x1 - box.x0 - 0.3);
        adicionar(g, caixaGeo(comp, 0.07, 0.01), M.ralo, 0, 0, 0);
        adicionar(g, caixaGeo(comp - 0.04, 0.03, 0.012), M.ralo_fundo, 0, 0, 0.0005);
        g.position.set((box.x0 + box.x1) / 2, sinal * (box.yb + 0.14), Z_FORA + 0.004 - 0.005);
      }
      sub.ralos.add(g);
      // divisoria do box: as linhas do desenho paralelas e cruzando o W.C. de parede a parede = duas folhas de vidro (porta de correr) nos trilhos
      const gb = new THREE.Group();
      gb.name = 'box_vidro';
      gb.userData = { amb: 'W.C.', x0: box.x0, x1: box.x1, folhas: boxLinhas.length };
      const alt = BOX_VIDRO_H, larg = (box.x1 - box.x0 + BOX_SOBREPOSTO) / 2;
      boxLinhas.sort((p, q) => p - q).forEach((yy, k) => {
        const xc = k % 2 === 0 ? box.x0 + larg / 2 : box.x1 - larg / 2;
        adicionar(gb, caixaGeo(larg, 0.008, alt - 0.06), M.vidro, xc, sinal * yy, Z_FORA + 0.03 + (alt - 0.06) / 2, 'folha');
        for (const zz of [Z_FORA + 0.015, Z_FORA + alt - 0.015]) adicionar(gb, caixaGeo(larg, 0.03, 0.03), M.moldura, xc, sinal * yy, zz, 'perfil');
        for (const xx of [xc - larg / 2 + 0.015, xc + larg / 2 - 0.015]) adicionar(gb, caixaGeo(0.03, 0.03, alt - 0.03), M.moldura, xx, sinal * yy, Z_FORA + 0.015 + (alt - 0.03) / 2, 'perfil');
      });
      sub.aberturas.add(gb);
    }

    // alcapao 60x60 no forro da Circulacao (longe da caixa d'agua, que fica sobre a Circulacao em frente ao W.C.)
    const circ = d.ambientes.find((a) => a.nome === 'Circulacao');
    if (circ) {
      const xs = circ.poligono.map((p) => p[0]), ys = circ.poligono.map((p) => p[1]);
      const cx = Math.max(...xs) - 1.4, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      const fz = d.cobertura.forro_z, g = new THREE.Group();
      g.name = 'alcapao';
      g.userData = { amb: 'Circulacao' };
      adicionar(g, caixaGeo(ALCAPAO, ALCAPAO, 0.012), M.alcapao, cx, cy, fz - 0.006);
      const e = 0.02;
      const moldura = new Acum();
      const anel = (r) => [[-r, -r], [r, -r], [r, r], [-r, r]];
      const fora = anel(ALCAPAO / 2), dentro = anel(ALCAPAO / 2 - e);
      const ponto = ([x, y], z) => [x, y, z];
      const z0 = -0.002, z1 = 0.002;
      for (let i = 0; i < fora.length; i++) {
        const j = (i + 1) % fora.length;
        const [a, b, c, d] = [fora[i], fora[j], dentro[j], dentro[i]];
        moldura.quad(ponto(a, z1), ponto(b, z1), ponto(c, z1), ponto(d, z1));
        moldura.quad(ponto(d, z0), ponto(c, z0), ponto(b, z0), ponto(a, z0));
        moldura.quad(ponto(a, z0), ponto(b, z0), ponto(b, z1), ponto(a, z1));
        moldura.quad(ponto(c, z0), ponto(d, z0), ponto(d, z1), ponto(c, z1));
      }
      const acabamento = moldura.mesh(M.alcapao_moldura);
      acabamento.position.set(cx, cy, fz - 0.014);
      g.add(acabamento);
      sub.forro.add(g);
    }

    // entorno: calcada ilustrativa de 1,50 fora do lote, meio-fio, guia rebaixada no portao da garagem, rua e lixeira suspensa
    const s = sinal, xc = xf + CALCADA_L, xg = xc + GUIA_L, yA = 0, yB = s * 6;
    const retangulo = (x0, x1, y0, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    const urb = (nome, geo, mat, ud) => { const m = geo.mesh(mat); m.name = nome; if (ud) m.userData = ud; sub.urbano.add(m); return m; };
    const aCal = new Acum();
    prisma(aCal, retangulo(xf, xc, yA, yB), Z_FUNDO_MAQUETE, Z_BASE);
    urb('calcada', aCal, M.calcada);
    const aRua = new Acum();
    const margemRua = THREE.MathUtils.clamp(VIS.rua_trecho ?? RUA_TRECHO_PAD, 0, RUA_TRECHO_PAD);
    prisma(aRua, retangulo(xg, xg + (VIS.rua_largura ?? RUA_L_PAD), yA, s * (6 + margemRua)), Z_FUNDO_MAQUETE, Z_BASE - GUIA_H);
    urb('rua', aRua, M.rua);
    const gate = d.aberturas.filter((a) => a.tipo === 'portao').sort((p, q) => q.largura - p.largura)[0];
    let rl = 0, rh = 0;
    if (gate) {
      const g0 = Math.abs(gate.centro[1]);
      rl = Math.max(0, g0 - gate.largura / 2 - REBAIXO_FOLGA);
      rh = Math.min(6, g0 + gate.largura / 2 + REBAIXO_FOLGA);
      const aR = new Acum();
      const zt = Z_BASE, zb = Z_BASE - GUIA_H, xr = xc + 0.6;
      aR.quad([xc, s * rl, zt], [xr, s * rl, zb], [xr, s * rh, zb], [xc, s * rh, zt]);
      aR.tri([xc, s * rl, zt], [xr, s * rl, zb], [xc, s * rl, zb]);
      aR.tri([xc, s * rh, zt], [xr, s * rh, zb], [xc, s * rh, zb]);
      // Fecha o corte sob a rampa até a pista, no mesmo nível inferior da maquete.
      prisma(aR, retangulo(xc, xg, s * rl, s * rh), Z_FUNDO_MAQUETE, zb);
      urb('guia_rebaixada', aR, M.calcada, { id: gate.id });
    }
    for (const [i0, i1] of gate ? [[0, rl], [rh, 6]] : [[0, 6]]) {
      if (i1 - i0 < 0.02) continue;
      const aG = new Acum();
      prisma(aG, retangulo(xc, xg, s * i0, s * i1), Z_FUNDO_MAQUETE, Z_BASE);
      urb('guia', aG, M.guia);
    }
    // lixeira: cesto de arame preto (grade de barras finas) sobre um unico poste quadrado de 4 cm cravado na calcada,
    // na faixa de servico junto ao meio-fio, em frente ao trecho de muro entre o portao social e a divisa lateral
    {
      const ult = trechos[trechos.length - 1] || [5, 6];
      const ycAbs = Math.min((ult[0] + ult[1]) / 2 + 0.2, 6 - LIX_BOCA[0] / 2 - 0.05);
      const xp = xc - 0.25, yc = s * ycAbs;
      const zt = Z_BASE + LIX_H_TOTAL, zb = zt - LIX_H_CESTO;
      const lerp = (a, b, f) => a + (b - a) * f;
      const pt = (f, u, v) => [xp + v * lerp(LIX_FUNDO[1], LIX_BOCA[1], f) / 2, yc + u * lerp(LIX_FUNDO[0], LIX_BOCA[0], f) / 2, zb + f * LIX_H_CESTO];
      const lin = (n) => Array.from({ length: n }, (_, k) => -1 + (2 * k) / (n - 1));
      const aC = new Acum();
      // Fios de 6 mm: seção triangular mantém a espessura com uma face a menos.
      const secaoFio = [[1, 0], [-0.5, 0.866], [-0.5, -0.866]];
      const barra = (a, b) => tubo(aC, a, b, 0.006, secaoFio);
      for (const u of lin(7)) for (const v of [-1, 1]) barra(pt(0, u, v), pt(1, u, v));      // barras verticais das faces longas
      for (const v of lin(5).slice(1, -1)) for (const u of [-1, 1]) barra(pt(0, u, v), pt(1, u, v)); // faces curtas
      for (const f of [0, 0.5, 1]) {                                                         // aros horizontais
        const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
        for (let k = 0; k < 4; k++) barra(pt(f, ...c[k]), pt(f, ...c[(k + 1) % 4]));
      }
      for (const v of lin(4).slice(1, -1)) barra(pt(0, -1, v), pt(0, 1, v));                 // fundo em grade
      for (const u of lin(6).slice(1, -1)) barra(pt(0, u, -1), pt(0, u, 1));
      const g = new THREE.Group();
      g.name = 'lixeira';
      g.userData = { tipo: 'lixeira', boca: LIX_BOCA, altura_cesto: LIX_H_CESTO, altura_total: LIX_H_TOTAL, poste: LIX_POSTE };
      const cesto = aC.mesh(M.lixeira);
      cesto.name = 'lixeira_cesto';
      g.add(cesto);
      const hp = zb - Z_BASE + 0.05; // poste cravado 5 cm na calcada, termina no fundo do cesto
      adicionar(g, caixaGeo(LIX_POSTE, LIX_POSTE, hp), M.lixeira, xp, yc, Z_BASE - 0.05 + hp / 2, 'lixeira_poste');
      sub.urbano.add(g);
    }

    // itens embutidos no muro da frente: padrao de energia + hidrometro lado a lado, caixa de correio (sem numero)
    const caixaMuro = (nome, yAbs, larg, z0, z1, mat, ud) => {
      const g = new THREE.Group();
      g.name = nome;
      g.userData = { ...ud };
      const prof = 0.16, zc = (z0 + z1) / 2;
      adicionar(g, caixaGeo(prof, larg, z1 - z0), mat, xf - 0.06, s * yAbs, zc);
      adicionar(g, caixaGeo(0.01, larg - 0.06, z1 - z0 - 0.06), M.muro_porta, xf + 0.025, s * yAbs, zc);
      sub.muro_itens.add(g);
      return g;
    };
    if (trechos.length >= 2) {
      const meio = trechos[1];
      const mid = (meio[0] + meio[1]) / 2;
      caixaMuro('padrao_energia', mid - 0.22, 0.40, 0.95, 1.55, M.medidores, { tipo: 'padrao' });
      caixaMuro('hidrometro', mid + 0.23, 0.22, 0.45, 0.75, M.medidores, { tipo: 'hidrometro' });
      const ult = trechos[trechos.length - 1];
      const caixa = caixaMuro('caixa_correio', (ult[0] + ult[1]) / 2, 0.30, 1.25, 1.50, M.correio, { tipo: 'correio' });
      adicionar(caixa, caixaGeo(0.012, 0.16, 0.012), M.metal, xf + 0.03, s * (ult[0] + ult[1]) / 2, 1.375); // fenda da correspondencia
    }

    // varal de teto na A. Servico: barras paralelas ao maior lado, penduradas no madeiramento
    const serv = d.ambientes.find((a) => a.nome === 'A. Servico');
    if (serv) {
      const xs = serv.poligono.map((p) => p[0]), ys = serv.poligono.map((p) => p[1]);
      const [sx0, sx1, sy0, sy1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const alongX = sx1 - sx0 >= sy1 - sy0;
      const [c0, c1] = alongX ? [sx0 + 0.3, sx1 - 0.3] : [sy0 + 0.3, sy1 - 0.3];
      const cM = alongX ? (sy0 + sy1) / 2 : (sx0 + sx1) / 2;
      const ponto = (u, v) => (alongX ? [u, v] : [v, u]);
      // a telha sobre o varal e a da propria agua do servico (em 03A ha sobreposicao com a principal na borda)
      const aguaServ = d.cobertura.aguas.find((a) => a.nome === 'servico');
      const roofZv = aguaServ ? criarRoofZ([{ cobertura: { aguas: [aguaServ] } }]) : roofZ;
      const zRoof = Math.min(...[c0, c1].flatMap((u) => [-0.45, 0.45].map((v) => roofZv(...ponto(u, cM + v)) ?? 2.7)));
      const zb = Math.min(2.1, Math.max(1.86, zRoof - 0.3));
      const g = new THREE.Group();
      g.name = 'varal';
      for (const v of [-0.27, -0.09, 0.09, 0.27]) {
        const [px, py] = ponto((c0 + c1) / 2, cM + v);
        const barra = adicionar(g, new THREE.CylinderGeometry(0.01, 0.01, c1 - c0, 8), M.varal, px, py, zb, 'varal_barra');
        if (alongX) barra.rotation.z = Math.PI / 2; // cilindro nasce ao longo de y (sitio)
      }
      for (const u of [c0, c1]) {
        for (const v of [-0.27, 0.27]) {
          // cada pendural sobe ate a face de baixo da telha NAQUELE ponto (agua inclinada: alturas diferentes), terminando numa
          // placa de fixacao sob a telha (ponto fora das tercas/vigas de metalon, entao e a placa que recebe o parafuso)
          const [px, py] = ponto(u, cM + v);
          const zSub = (roofZv(px, py) ?? zRoof) - TELHA_ESP;
          const h = zSub - VARAL_PLACA_E - zb;
          const hang = adicionar(g, new THREE.CylinderGeometry(0.008, 0.008, h, 6), M.varal, px, py, zb + h / 2, 'varal_pendural');
          hang.rotation.x = Math.PI / 2;
          hang.userData = { topo: zSub - VARAL_PLACA_E, sub_telha: zSub };
          adicionar(g, caixaGeo(0.08, 0.08, VARAL_PLACA_E), M.metal, px, py, zSub - VARAL_PLACA_E / 2, 'varal_placa').userData = { topo: zSub, sub_telha: zSub };
        }
        const [ax, ay] = ponto(u, cM);
        adicionar(g, alongX ? caixaGeo(0.03, 0.58, 0.03) : caixaGeo(0.58, 0.03, 0.03), M.varal, ax, ay, zb - 0.02, 'varal_travessa');
      }
      sub.varal.add(g);
    }

    // arandelas externas: uma na fachada (parede da casa voltada para a garagem, ao lado da porta) e uma na garagem
    const gar = d.ambientes.find((a) => a.nome === 'Garagem');
    if (gar) {
      const gxs = gar.poligono.map((p) => p[0]);
      const gx0 = Math.min(...gxs), gx1 = Math.max(...gxs);
      const arandela = (zona, x, y, normal, larg, prof) => {
        const g = new THREE.Group();
        g.name = 'arandela';
        g.userData = { zona, luz: true };
        const [nx, ny] = normal;
        const dx = prof, dy = larg; // corpo: prof ao longo da normal, larg ao longo da parede
        const corpo = adicionar(g, nx !== 0 ? caixaGeo(dx, dy, 0.24) : caixaGeo(dy, dx, 0.24), M.arandela, 0, 0, 0);
        void corpo;
        const lente = adicionar(g, nx !== 0 ? caixaGeo(dx * 0.7, dy * 0.7, 0.16) : caixaGeo(dy * 0.7, dx * 0.7, 0.16), M.lente, nx * dx * 0.2, ny * dx * 0.2, 0);
        lente.name = 'lente';
        const luz = new THREE.PointLight(0xffdfb8, 0, 3.2, 1.8);
        luz.name = 'luz';
        luz.position.set(nx * 0.38, ny * 0.38, 0);
        g.add(luz);
        g.position.set(x, y, 1.7);
        sub.arandelas.add(g);
      };
      const porta = d.aberturas.find((a) => a.tipo === 'porta' && a.material === 'blindex' && Math.abs(a.centro[0] - gx0) < 0.2);
      if (porta) arandela('fachada', gx0 + 0.04, porta.centro[1] + s * 0.75, [1, 0], 0.12, 0.09);
      arandela('garagem', (gx0 + gx1) / 2, s * (6 - MURO_ESP) - s * 0.04, [0, -s], 0.12, 0.09);
    }
  }

  // ---- pisos
  const acLote = ac('lote');
  prisma(acLote, d.lote_poly, Z_FUNDO_MAQUETE, Z_BASE);
  detalhes();

  // ---- forro de gesso (so no corpo fechado)
  let recorteCalha;
  {
    const { forro_inclinado: faixa, forro_z: fz } = d.cobertura;
    const distancia = (p) => Math.abs(p[1]) - Math.abs(faixa.y_inicio);
    const recorte = (pts, f) => { // parte do poligono em que f >= 0 (f linear)
      const out = [];
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], q = pts[(i + 1) % pts.length], fp = f(p), fq = f(q);
        if (fp >= 0) out.push(p);
        if ((fp > 1e-9 && fq < -1e-9) || (fp < -1e-9 && fq > 1e-9)) out.push([p[0] + (q[0] - p[0]) * fp / (fp - fq), p[1] + (q[1] - p[1]) * fp / (fp - fq)]);
      }
      return out;
    };
    for (const a of d.ambientes) if (a.coberto && !ABERTOS.has(a.nome)) {
      const contorno = a.poligono;
      if (a.nome !== faixa?.ambiente) { poligonoPlano(ac('forro'), contorno, () => fz); continue; }
      const inclinacao = (fz - faixa.z_muro) / distancia([0, faixa.y_muro]);
      const xs = contorno.map(p => p[0]);
      recorteCalha = {
        x0: Math.min(...xs) - 0.002, x1: Math.max(...xs) + 0.002,
        yMuro: faixa.y_muro, yInicio: Math.abs(faixa.y_inicio), inclinacao, fz,
      };
      const alto = recorte(contorno, (p) => -distancia(p)), baixo = recorte(contorno, distancia);
      if (alto.length >= 3) poligonoPlano(ac('forro'), alto, () => fz);
      if (baixo.length >= 3) poligonoPlano(ac('forro'), baixo, (p) => fz - inclinacao * distancia(p));
    }
  }

  // ---- cobertura
  const cob = d.cobertura;
  /** Oitao (fechamento entre a agua principal e a da garagem): parede de verdade (acompanha o perfil do JSON), capa continua e contrarrufo. */
  function oitao() {
    const fs = cob.fechamentos || [];
    if (!fs.length) return;
    const px = fs[0].plano_x;
    const wp = d.paredes.find((w) => w.tipo === 'parede' && Math.abs(w.a[0] - w.b[0]) < 1e-6 && Math.abs(Math.max(...w.poligono.map((q) => q[0])) - px) < 0.01);
    const esp = wp ? wp.esp : 0.13, xc = px - esp / 2;
    const zSup = (poly, y) => {
      let z = -Infinity;
      for (let i = 0; i < poly.length; i++) {
        const [, y1, z1] = poly[i], [, y2, z2] = poly[(i + 1) % poly.length];
        if (y < Math.min(y1, y2) - 1e-9 || y > Math.max(y1, y2) + 1e-9) continue;
        z = Math.max(z, Math.abs(y2 - y1) < 1e-9 ? Math.max(z1, z2) : z1 + ((z2 - z1) * (y - y1)) / (y2 - y1));
      }
      return z;
    };
    const ys = [...new Set(fs.flatMap((f) => f.poligono_3d.map((q) => Math.round(q[1] * 1e6) / 1e6)))].sort((a, b) => Math.abs(a) - Math.abs(b));
    const topo = ys.map((y) => [y, Math.max(...fs.map((f) => zSup(f.poligono_3d.map((q) => [q[0], q[1], q[2]]), y)))]);
    const yMax = Math.abs(ys[ys.length - 1]);
    const zTopo = (y) => {
      const t = Math.abs(y);
      for (let k = 0; k + 1 < topo.length; k++) {
        const [y0, z0] = topo[k], [y1, z1] = topo[k + 1];
        if (t >= Math.abs(y0) - 1e-9 && t <= Math.abs(y1) + 1e-9) return z0 + ((z1 - z0) * (t - Math.abs(y0))) / ((Math.abs(y1) - Math.abs(y0)) || 1);
      }
      return topo[topo.length - 1][1];
    };
    const zBase = (y) => (roofZ(xc, sinal * Math.min(Math.max(Math.abs(y), 0.002), yMax - 0.002)) ?? 2.95) - FOLGA_TELHA;
    const aE = ac('empena');
    for (let k = 0; k + 1 < topo.length; k++) {
      const [ya, za] = topo[k], [yb, zb] = topo[k + 1];
      for (const sx of [1, -1]) {
        const x = xc + (sx * esp) / 2;
        if (sx === sinal) aE.quad([x, ya, zBase(ya)], [x, yb, zBase(yb)], [x, yb, zb], [x, ya, za]); // R01 27/11: normal para fora
        else aE.quad([x, yb, zBase(yb)], [x, ya, zBase(ya)], [x, ya, za], [x, yb, zb]);
      }
    }
    for (const [k, [y, z]] of [topo[0], topo[topo.length - 1]].entries()) {
      const o = (k ? -1 : 1) * sinal * esp / 2;
      aE.quad([xc - o, y, zBase(y)], [xc + o, y, zBase(y)], [xc + o, y, z], [xc - o, y, z]);
    }
    // capa continua: um trecho por vertice do perfil, mesma cota nos vertices (sem degrau), aba dos dois lados cortada na telha
    const h = esp / 2 + RUFO_LADO;
    const abaZ = (x, y, zc) => {
      const zt = roofZ(x, sinal * Math.min(Math.max(Math.abs(y), 0.002), yMax - 0.002));
      // R01-dados 27/11: telha a menos de 3 cm abaixo da ponta da aba: a aba desce ate assentar nela (sem flutuar)
      const zb = zc - OITAO_ABA;
      return Math.min(zc - 0.004, zt === null || zt + 0.004 <= zb - 0.03 ? zb : zt + 0.004);
    };
    for (let k = 0; k + 1 < topo.length; k++) {
      const [ya, za] = topo[k], [yb, zb] = topo[k + 1];
      const zp0 = za + RUFO_ESP, zq0 = zb + RUFO_ESP;
      // V26/11: a borda da capa que avanca sobre uma telha logo abaixo assenta nela (sem flutuar acima da face de cima)
      const zBorda = (x, y, zc) => {
        const zt = roofZ(x, sinal * Math.min(Math.max(Math.abs(y), 0.002), yMax - 0.002));
        return zt !== null && zt > zc - OITAO_ABA ? Math.min(zc, zt + RUFO_ESP) : zc;
      };
      const aC = new Acum();
      // R01 27/11: plana sobre a espessura da parede e so entao desce ate a telha: num pano unico de borda a borda a capa
      // cruzava a ponta da telha na face do oitao (fio cor de telha ao longo da capa). Normal sempre para cima (sombra sem hachura).
      const xs = [xc + sinal * h, xc + sinal * esp / 2, xc - sinal * esp / 2, xc - sinal * h];
      const zx = (j, y, zc) => (j === 0 || j === 3 ? zBorda(xs[j], y, zc) : zc);
      for (let j = 0; j < 3; j++) aC.quad([xs[j], ya, zx(j, ya, zp0)], [xs[j], yb, zx(j, yb, zq0)], [xs[j + 1], yb, zx(j + 1, yb, zq0)], [xs[j + 1], ya, zx(j + 1, ya, zp0)]);
      for (const sx of [1, -1]) {
        const x = xc + sx * h;
        const zp = zBorda(x, ya, zp0), zq = zBorda(x, yb, zq0);
        aC.quad([x, ya, zp], [x, yb, zq], [x, yb, Math.min(abaZ(x, yb, zq0), zq)], [x, ya, Math.min(abaZ(x, ya, zp0), zp)]);
      }
      const m = aC.mesh(M.rufo);
      m.name = 'rufo_oitao';
      m.userData = { tipo: 'oitao', trecho: k, topo: za, p0: [xc, ya, zp0], p1: [xc, yb, zq0] };
      sub.rufo_muro.add(m);
    }
    // contrarrufo no encontro com a telha (lado em que a parede passa da telha); a capa ja cobre o lado da garagem
    const aY = sinal * 0, yFim = sinal * yMax;
    rufosParede({ a: [xc, aY], b: [xc, yFim], esp, base: 99, topo: (x, y) => zTopo(y), roofZ, cabeca: false, tipo: 'oitao', saida: { muro: new THREE.Group(), telhado: sub.rufo_telhado, pontas: saida.pontas }, mat: M.rufo });
  }
  for (const [indiceAgua, ag] of cob.aguas.entries()) {
    const pl = planoDe(ag.poligono_3d);
    const gl = Math.hypot(pl.a, pl.b) || 1;
    const hx = -pl.a / gl, hy = -pl.b / gl; // descida da agua
    const comp = Math.sqrt(1 + gl * gl);
    // Fase distinta por pano, mantendo a direcao da fiada e o comprimento na agua.
    const fase = (indiceAgua + (sinal < 0 ? 0.5 : 0)) * 0.618;
    const offsetU = (fase % 1) * 2.9, offsetV = ((fase * 1.7) % 1) * 2.9;
    // R01 27/11: a borda da telha encostada no oitao morre 3 mm dentro da parede (so na malha): no plano da face externa
    // (plano_x) a espessura da telha aflorava como faixa cor de telha em diagonal na face cinza do oitao
    const pts = ag.poligono_3d.map((p) => { const f = (cob.fechamentos || []).find((g) => Math.abs(p[0] - g.plano_x) < 1e-3); return f ? [p[0] - 0.003, p[1], p[2]] : p; });
    const v2 = pts.map((p) => new THREE.Vector2(p[0], p[1]));
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(v2, [])) {
      const uv = [i, j, k].map((q) => [-hy * pts[q][0] + hx * pts[q][1] + offsetU, (hx * pts[q][0] + hy * pts[q][1]) * comp + offsetV]);
      ac('telha').tri(pts[i], pts[j], pts[k], uv.flat());
      ac('telha_sub').tri(...[i, j, k].map((q) => [pts[q][0], pts[q][1], pts[q][2] - TELHA_ESP]));
    }
    // beirais: borda da telha com espessura (faixa vertical em cada aresta do poligono)
    for (let q = 0; q < pts.length; q++) {
      const a = pts[q], b = pts[(q + 1) % pts.length];
      ac('telha_sub').quad(a, b, [b[0], b[1], b[2] - TELHA_ESP], [a[0], a[1], a[2] - TELHA_ESP]);
    }
  }
  // V27/11 (TELHADO REV01): sem calha central (a agua principal cai livre no corredor lateral); fica a frontal da garagem
  const cf = cob.calha_frontal;
  faixa(ac('calha'), [cf.x, cf.y0], [cf.x, cf.y1], 0.2, cf.z - 0.08, cf.z + 0.02);
  // quad com a normal coerente nas duas casas (a casa de y < 0 e espelhada)
  const quadS = (acum, a, b, c, e) => (sinal > 0 ? acum.quad(a, b, c, e) : acum.quad(b, a, e, c));
  for (const ce of cob.calhas_encosto || []) {
    // V27/11: calha de encosto no muro lateral, so no trecho em que a agua principal chega ao muro abaixo do topo dele;
    // contrarrufo chumbado no muro (chapa na face + aba embutida) e avental sobre a telha
    const o = CALHA_SERVICO_LARG / 2, yi = ce.y - sinal * o;
    const base = ce.z - 0.08, topoCalha = ce.z + 0.02;
    const desenharCalha = (x0, x1, y, largura) => {
      if (x1 > x0 && largura > 0) faixa(ac('calha_encosto'), [x0, y], [x1, y], largura, base, topoCalha);
    };
    if (recorteCalha && Math.abs(ce.y - recorteCalha.yMuro) < 0.002 &&
        ce.x1 > recorteCalha.x0 && ce.x0 < recorteCalha.x1) {
      const { x0, x1, yInicio, inclinacao, fz } = recorteCalha;
      const inicio = Math.max(ce.x0, x0), fim = Math.min(ce.x1, x1);
      // Recorte real da aba sobre a Cozinha/Sala. Junto à face interna, o topo
      // teria de descer abaixo da base para livrar o gesso em toda a faixa.
      // Retém a seção junto ao muro cuja base já está 3 mm acima do forro.
      const folga = 0.003;
      const limite = yInicio + (fz - base + folga) / inclinacao;
      const largura = Math.max(0, Math.min(CALHA_SERVICO_LARG, Math.abs(ce.y) - limite));
      desenharCalha(ce.x0, inicio, yi, CALHA_SERVICO_LARG);
      desenharCalha(inicio, fim, ce.y - sinal * largura / 2, largura);
      desenharCalha(fim, ce.x1, yi, CALHA_SERVICO_LARG);
    } else {
      desenharCalha(ce.x0, ce.x1, yi, CALHA_SERVICO_LARG);
    }
    const agE = cob.aguas.find((w) => w.nome === ce.agua), plE = planoDe(agE.poligono_3d);
    const zT = (y) => plE.a * ce.x0 + plE.b * y + plE.c + 0.006;
    const yf = ce.y - sinal * 0.004, ya = ce.y - sinal * CONTRA_AVENTAL;
    const topo = muroEncosto?.z_topo ?? MURO_H;
    const zi = Math.min(ce.z + CONTRA_ALTURA + 0.03, topo - 0.01);
    const aCE = new Acum();
    // O avental segue o plano da telha e a chapa sobe na face interna do muro.
    if (zi > zT(yf) + 0.02) quadS(aCE, [ce.x1, yf, zi], [ce.x0, yf, zi], [ce.x0, yf, zT(yf)], [ce.x1, yf, zT(yf)]);
    quadS(aCE, [ce.x1, yf, zT(yf)], [ce.x0, yf, zT(yf)], [ce.x0, ya, zT(ya)], [ce.x1, ya, zT(ya)]);
    const mE = aCE.mesh(M.rufo);
    mE.name = 'contrarrufo_encosto';
    mE.userData = { agua: ce.agua, x0: ce.x0, x1: ce.x1, y: ce.y, z_borda: ce.z, descida: ce.descida };
    sub.rufo_telhado.add(mE);
  }
  for (const ag of cob.aguas.filter((x) => x.nome === 'servico')) {
    // calha na borda baixa (junto ao muro lateral), deslocada para dentro do lote
    const zmin = Math.min(...ag.poligono_3d.map((p) => p[2]));
    const baixa = ag.poligono_3d.filter((p) => Math.abs(p[2] - zmin) < 1e-6);
    if (baixa.length !== 2) continue;
    const gx = ag.poligono_3d.reduce((t, p) => t + p[0], 0) / ag.poligono_3d.length;
    const gy = ag.poligono_3d.reduce((t, p) => t + p[1], 0) / ag.poligono_3d.length;
    const [p, q] = baixa;
    const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    let nx = -(q[1] - p[1]) / L, ny = (q[0] - p[0]) / L;
    if ((gx - p[0]) * nx + (gy - p[1]) * ny < 0) { nx = -nx; ny = -ny; }
    const o = CALHA_SERVICO_LARG / 2;
    faixa(ac('calha_servico'), [p[0] + nx * o, p[1] + ny * o], [q[0] + nx * o, q[1] + ny * o], CALHA_SERVICO_LARG, zmin - 0.08, zmin + 0.02);
    if (ag.calha_encosto_muro) {
      // contrarrufo chumbado no muro (aba embutida 3 cm + chapa subindo na face) e avental sobre a telha, junto a calha de encosto
      const aCR = new Acum();
      // V26/11: no plano da propria agua do servico (o roofZ pegava a agua principal por cima e a peca subia ate a telha alta)
      const plS = planoDe(ag.poligono_3d);
      const zT = (x, y, off) => plS.a * (x + nx * off) + plS.b * (y + ny * off) + plS.c + 0.006;
      const pt = (e, off, z) => [e[0] + nx * off, e[1] + ny * off, z];
      const zi = zmin + CONTRA_ALTURA + 0.03;
      aCR.quad(pt(p, 0.004, zT(p[0], p[1], 0.004)), pt(q, 0.004, zT(q[0], q[1], 0.004)), pt(q, 0.004, zi), pt(p, 0.004, zi));
      aCR.quad(pt(p, 0.004, zi), pt(q, 0.004, zi), pt(q, -0.03, zi), pt(p, -0.03, zi));
      aCR.quad(pt(p, 0.004, zT(p[0], p[1], 0.004)), pt(q, 0.004, zT(q[0], q[1], 0.004)), pt(q, CONTRA_AVENTAL, zT(q[0], q[1], CONTRA_AVENTAL)), pt(p, CONTRA_AVENTAL, zT(p[0], p[1], CONTRA_AVENTAL)));
      const m = aCR.mesh(M.rufo);
      m.name = 'contrarrufo_calha';
      m.userData = { agua: ag.nome, z_borda: zmin, altura: zi - zmin };
      sub.rufo_telhado.add(m);
    }
  }
  oitao();
  arrematesDeCanto(saida.pontas, sub.rufo_telhado, M.rufo);
  // 26/11: fechamento em alvenaria do topo do muro ate a face de baixo da telha (contra succao); fica sempre visivel (nao some com o telhado)
  for (const [k, fm] of (cob.fechamentos_muro || []).entries()) {
    const P = fm.poligono_3d, e = fm.espessura / 2;
    const horiz = Math.abs(P[0][1] - P[2][1]) < 1e-6; // plano de y constante (paralelo a x)
    const nx = horiz ? 0 : 1, ny = horiz ? 1 : 0;
    // base 1 mm abaixo do topo do muro e topo sob a telha (espessura + 2 mm): sem faces coplanares com o muro nem com a telha.
    // V26/11: o topo de cada face segue o plano da agua do JSON (`agua`): com caimento, nao fura a telha nem deixa fresta.
    const agF = cob.aguas.find((w) => w.nome === fm.agua), plF = agF ? planoDe(agF.poligono_3d) : null;
    // A aba sobre a sala sobe 4 mm na borda interna e ainda entra 1 mm na parede junto ao eixo.
    const baseNaDivisa = horiz && fm.lado === 'divisa_casa' && P.slice(0, 2).every(p => p[2] === cob.forro_z);
    const V = (i, s) => {
      const x = P[i][0] + s * nx * e, y = P[i][1] + s * ny * e;
      const ajusteBase = baseNaDivisa && s * P[i][1] > 0 ? 0.004 : -0.001;
      // V27/11: o paredao da divisa passa da telha: o topo e a cota do JSON (telha mais alta + folga), sem descontar a telha
      const z = i < 2 ? P[i][2] + ajusteBase : fm.paredao ? P[i][2] : (plF ? plF.a * x + plF.b * y + plF.c : P[i][2]) - TELHA_ESP - 0.002;
      return [x, y, z];
    };
    const aF = new Acum();
    for (const s of [1, -1]) aF.quad(...P.map((_, i) => V(i, s)));
    for (let i = 0; i < P.length; i++) {
      const j = (i + 1) % P.length;
      aF.quad(V(i, 1), V(j, 1), V(j, -1), V(i, -1));
    }
    const m = aF.mesh(M.muro);
    m.name = 'fechamento_muro';
    m.userData = { lado: fm.lado, agua: fm.agua, espessura: fm.espessura, indice: k, paredao: !!fm.paredao };
    sub.externo.add(m);
    if (fm.paredao) {
      // V27/11: capa em cima do paredao (meia capa por casa, com aba caindo para o proprio lado) e rufo do proprio lado no
      // encontro com a telha (chapa subindo na face + avental sobre a telha): somadas as duas casas, rufo dos dois lados
      const x0 = Math.min(...P.map((q) => q[0])), x1 = Math.max(...P.map((q) => q[0])), zt = Math.max(...P.map((q) => q[2]));
      const yf = P[0][1] + sinal * e, yb = yf + sinal * RUFO_LADO, zc = zt + RUFO_ESP;
      const aCp = new Acum();
      quadS(aCp, [x0, 0, zc], [x1, 0, zc], [x1, yb, zc], [x0, yb, zc]);
      quadS(aCp, [x0, yb, zc], [x1, yb, zc], [x1, yb, zc - RUFO_ABA], [x0, yb, zc - RUFO_ABA]);
      const mC = aCp.mesh(M.rufo);
      mC.name = 'capa_paredao';
      mC.userData = { tipo: 'paredao', x0, x1, topo: zt };
      sub.rufo_muro.add(mC);
      // Ajuste da REV01 (V27/11): paredao continuo ate o mesmo x nas duas casas; cada trecho arremata na telha que
      // encosta nele (`agua` do JSON: a principal no corpo, a da garagem a frente dele), sempre do proprio lado
      const agP = cob.aguas.find((w) => w.nome === (fm.agua || 'principal')), plP = planoDe(agP.poligono_3d);
      const zT = (x, y) => plP.a * x + plP.b * y + plP.c + 0.006;
      const yr = yf + sinal * 0.004, ya = yf + sinal * CONTRA_AVENTAL;
      const aR = new Acum();
      quadS(aR, [x0, yr, zT(x0, yr) + CONTRA_ALTURA], [x1, yr, zT(x1, yr) + CONTRA_ALTURA], [x1, yr, zT(x1, yr)], [x0, yr, zT(x0, yr)]);
      quadS(aR, [x0, yr, zT(x0, yr)], [x1, yr, zT(x1, yr)], [x1, ya, zT(x1, ya)], [x0, ya, zT(x0, ya)]);
      const mR = aR.mesh(M.rufo);
      mR.name = 'rufo_paredao';
      mR.userData = { tipo: 'paredao', x0, x1, agua: agP.nome, z_telha: cob.paredao.z_telha, altura: CONTRA_ALTURA };
      sub.rufo_telhado.add(mR);
    }
    if (fm.viga) {
      // V26/11: viga da passagem (do muro ate a parede da casa), mesmo material da viga de respaldo; passagem livre abaixo
      const { x: vx, y: vy, z: vz } = fm.viga;
      const vg = new THREE.Mesh(new THREE.BoxGeometry(vx[1] - vx[0], vy[1] - vy[0], vz[1] - vz[0]), M.muro);
      vg.position.set((vx[0] + vx[1]) / 2, (vy[0] + vy[1]) / 2, (vz[0] + vz[1]) / 2);
      vg.name = 'viga_passagem';
      vg.userData = { tipo: 'viga_passagem', lado: fm.lado, x: vx, y: vy, z: vz };
      sub.externo.add(vg);
    }
  }
  // o JSON traz o eixo das pecas sobre o plano da telha; a estrutura fica abaixo da face inferior da telha (espessura + 1 cm + meia secao)
  const METALON_W = 0.05, METALON_DZ = TELHA_ESP + 0.01 + METALON_W / 2 + 0.02;
  for (const e of cob.estrutura_metalon) tubo(ac('metalon'), [e.a[0], e.a[1], e.a[2] - METALON_DZ], [e.b[0], e.b[1], e.b[2] - METALON_DZ], METALON_W);

  // ---- caixa d'agua 1000 L sobre a Circulacao (V27/11), encostada no paredao: barrotes da parede da divisa ate a
  // borda da caixa, passando sobre a parede Circulacao/W.C. (apoiada nas paredes)
  const cx = cob.caixa_dagua;
  for (const dx of [-0.4, 0.4]) {
    faixa(ac('apoio'), [cx.centro[0] + dx, sinal * 0.04], [cx.centro[0] + dx, cx.centro[1] + sinal * cx.diametro / 2], 0.08, d.cobertura.forro_z, cx.centro[2]);
  }
  // perfil real (Fortlev 1000 L): corpo cilindrico ate altura_borda e tampa abaulada subindo ate `altura` no centro; base em centro[2]
  {
    // V26/11b: raio 4 mm menor so no desenho (a borda do JSON tangencia a face de fora da parede e aparecia como risco azul na fachada)
    const R0 = cx.diametro / 2 - 0.004, hB = cx.altura_borda ?? cx.altura * 0.78, dh = cx.altura - hB;
    const perfil = [[0, 0], [R0, 0], [R0, hB], [R0 * 0.9, hB + dh * 0.3], [R0 * 0.7, hB + dh * 0.6], [R0 * 0.4, hB + dh * 0.85], [R0 * 0.15, hB + dh * 0.97], [0, cx.altura]];
    const corpo = new THREE.Mesh(new THREE.LatheGeometry(perfil.map(([r, z]) => new THREE.Vector2(r, z)), 48), M.caixa);
    corpo.rotation.x = Math.PI / 2; // eixo do torno (y) vira o eixo z do sitio
    corpo.position.set(cx.centro[0], cx.centro[1], cx.centro[2]);
    corpo.name = 'caixa_dagua';
    corpo.userData = { diametro: cx.diametro, altura: cx.altura, altura_borda: hB, volume_l: cx.volume_l };
    sub.caixa.add(corpo);
  }

  // ---- distribuir as malhas
  const destino = {
    parede: sub.paredes, mureta: sub.paredes, muro: sub.externo, fachada_faixa: sub.externo, lote: sub.pisos,
    piso_porcelanato: sub.pisos, piso_ceramica: sub.pisos, piso_concreto: sub.pisos, piso_grama: sub.pisos,
    empena: sub.empenas, madeira: sub.aberturas, metal: sub.aberturas, moldura: sub.aberturas, portao: sub.aberturas, portao_nervura: sub.aberturas, vidro: sub.aberturas,
    forro: sub.forro, telha: sub.cobertura, telha_sub: sub.cobertura, calha: sub.cobertura, calha_servico: sub.cobertura, calha_encosto: sub.cobertura, metalon: sub.metalon, moveis: sub.moveis, apoio: sub.caixa,
  };
  for (const nome in A) {
    if (A[nome].vazio()) continue;
    const m = A[nome].mesh(M[nome]);
    m.name = nome;
    if (nome === 'forro') atributosLuz(THREE, m.geometry, fonteInterior, 3);
    if (['parede', 'muro', 'mureta'].includes(nome) || (nome === 'empena' && d.cobertura.forro_inclinado)) {
      revestir(m, nome, destino[nome]);
    }
    else destino[nome].add(m);
  }
  sub.metalon.visible = true;
  return raiz;

  /** Separa os indices das faces por acabamento, sem sobrepor superficies na alvenaria. */
  function revestir(m, nome, grupo) {
    const geo = m.geometry;
    const pos = geo.getAttribute('position'), nor = geo.getAttribute('normal');
    const parede = nome === 'parede';
    const cores = [new THREE.Color(0xa9a9a5), M.parede_interna.color, M.ceramica_parede.color];
    const col = new Float32Array(pos.count * 3);
    const indices = [[], [], []], externas = [];
    const wc = d.ambientes.find((a) => a.nome === 'W.C.');
    for (let q = 0; q + 3 < pos.count; q += 4) {
      let x = 0, y = 0, z = 0, maxZ = -Infinity;
      for (let k = q; k < q + 4; k++) {
        x += pos.getX(k) / 4; y += pos.getY(k) / 4; z += pos.getZ(k) / 4;
        maxZ = Math.max(maxZ, pos.getZ(k));
      }
      const nx = nor.getX(q), ny = nor.getY(q);
      let tipo = 0;
      if (Math.abs(nor.getZ(q)) < 0.5) {
        const px = x + nx * 0.06, py = y + ny * 0.06;
        if (emFechado(px, py)) {
          tipo = 1;
          if (wc && pip(px, py, wc.poligono)) {
            const noBox = boxWC && Math.abs(py) >= boxWC.yb - 0.02;
            if (maxZ <= (noBox ? d.cobertura.forro_z : 1.5) + 1e-5) tipo = 2;
          }
        }
        const eixo = Math.abs(nx) > Math.abs(ny) ? 1 : 0;
        if (faixas.some(({ b, ambiente, z0, z1 }) => {
          const t = eixo ? y : x, f = eixo ? px : py, k = 1 - eixo;
          return ambiente && pip(px, py, ambiente.poligono) && z >= z0 && z <= z1
            && t >= b[eixo] && t <= b[eixo + 2] && f >= b[k] - 0.15 && f <= b[k + 2] + 0.15;
        })) tipo = 2;
      }
      indices[tipo].push(q, q + 1, q + 2, q, q + 2, q + 3);
      if (parede) {
        for (let k = q; k < q + 4; k++) cores[tipo].toArray(col, k * 3);
        if (tipo === 0) externas.push(q, q + 1, q + 2, q + 3);
        // Recua as faces da divisa geminada para evitar disputa de profundidade.
        if ([0, 1, 2, 3].every((k) => sinal * pos.getY(q + k) < -0.02)) {
          for (let k = q; k < q + 4; k++) pos.setY(k, pos.getY(k) + sinal * 0.003);
        }
      }
    }
    if (parede) {
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.userData.externas = externas;
    }
    geo.setIndex(indices[0]);
    if (indices[0].length) grupo.add(m);
    for (const [i, nome] of [[1, 'parede_interna'], [2, 'ceramica_parede']]) {
      if (!indices[i].length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', pos);
      g.setAttribute('normal', nor);
      g.setIndex(indices[i]);
      atributosLuz(THREE, g, fonteInterior, 4, true);
      const face = new THREE.Mesh(g, M[nome]);
      face.name = nome;
      grupo.add(face);
    }
  }
}


/** Muro de divisa alem do corpo fechado, desenhado uma vez so para as duas casas. */
export function construirDivisa(roofZ, xCorpo, xFrente, parametros = {}) {
  const M = materiais();
  const MURO_H = parametros.muro_altura ?? MURO_H_PAD;
  const g = new THREE.Group();
  g.name = 'divisa';
  const rm = new THREE.Group(), rt = new THREE.Group();
  rm.name = 'rufo_muro';
  rt.name = 'rufo_telhado';
  g.add(rm, rt);
  // V26/11 (print 50): alem do corpo a divisa e muro em muro_altura, sem empena ate as telhas das garagens (prints 48/49 recusados)
  const base = new Acum();
  const a = [xCorpo, 0], b = [xFrente, 0];
  faixa(base, a, b, MURO_ESP, Z_BASE, MURO_H);
  g.add(base.mesh(M.muro));
  rufosParede({ a, b, esp: MURO_ESP, base: MURO_H, topo: () => MURO_H, roofZ, cabeca: true, tipo: 'divisa', saida: { muro: rm, telhado: rt }, mat: M.rufo, contra: false });
  return g;
}

/** Liga/desliga telhado: cobertura, forro e estrutura de metalon somem juntos; a caixa d'agua fica (V27/11). */
export function alternarTelhado(casas, on) {
  for (const c of casas) {
    const set = (nome, v) => { const o = c.getObjectByName(nome); if (o) o.visible = v; };
    set('cobertura', on);
    set('forro', on);
    set('rufo_telhado', on); // G 26/11: rufos de telhado somem; pingadeiras e rufos de muro ficam
    set('metalon', on); // V26/11: sem telhado, a estrutura metalica tambem some
    // V27/11 (substitui V26/11): a caixa d'agua continua visivel com o telhado desligado (grupo 'caixa' nao e mais alternado)
  }
}

/** H 26/11: acende/apaga as arandelas externas (lente emissiva + luz pontual). Devolve {total, ligadas}. */
export function acenderArandelas(casas, on, intensidade = 1) {
  let total = 0, ligadas = 0;
  for (const c of casas) {
    c.traverse((o) => {
      if (o.name !== 'arandela') return;
      total++;
      const luz = o.getObjectByName('luz'), lente = o.getObjectByName('lente');
      if (luz) luz.intensity = on ? intensidade : 0;
      if (lente) lente.material = on ? ARAND_ON : ARAND_OFF;
      if (on) ligadas++;
    });
  }
  return { total, ligadas };
}
const ARAND_OFF = new THREE.MeshLambertMaterial({ color: 0xe9e4d6, side: THREE.DoubleSide });
const ARAND_ON = new THREE.MeshBasicMaterial({ color: 0xffe8c7, side: THREE.DoubleSide });
