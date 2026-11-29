// ARCHVIZ WS4: paisagismo e entorno. Frame do SITIO (metros, z para cima); o chamador adiciona `grupo` a raiz da cena.
// Tudo aqui e ilustrativo (vegetacao, piso tatil, vizinhos, rua alem do trecho) e leva o selo "ilustrativo".
// Contrato: criarEntorno({dadosCasas, ambiente, qualidade}) -> {grupo, fog, atualizar({hora, noite, qualidade}), ...}
// `ambiente` e o objeto do WS3 ({hdr, env, descartar}); este modulo nunca carrega HDR. Sem ambiente, o ceu e um gradiente.
import * as THREE from 'three';
import {
  prng, semRaycast, criarTransicao, criarSelo, dentroPoligono, distBorda, normalizarCasas, mistura, DURACAO_NOITE,
} from './ws4_comum.js';

export const SELO = 'ilustrativo';
const Z_BASE = -0.03, Z_GRAMA = -0.02;          // mesmos niveis de casa3d.js
const CALCADA_L = 1.5, GUIA_L = 0.15, GUIA_H = 0.15, RUA_L = 7.0, REBAIXO_FOLGA = 0.3;
const ALCANCE = 240; // as bordas ficam além do plano distante da câmera
export const DENSIDADE = { alta: 130, leve: 40 }; // tufos por m2 de gramado
const FRACAO_LEVE = DENSIDADE.leve / DENSIDADE.alta;
const FOG_DIA = new THREE.Color(0xcfdce8), FOG_NOITE = new THREE.Color(0x142344);
const DENS_FOG = { alta: 0.009, leve: 0.011 };

const cor = (hex) => new THREE.Color(hex);
const etiqueta = (o, superficie, extra = {}) => { o.userData = { ...o.userData, superficie, ilustrativo: true, ...extra }; return o; };
const inerte = (o) => { o.castShadow = false; o.receiveShadow = false; semRaycast(o); return o; };

// ---------------------------------------------------------------- geometrias
function geometriaTufo(rnd) {
  const pos = [], col = [], nor = [], idx = [];
  const base = cor(0x1d3a0f), meio = cor(0x3d6b1c), ponta = cor(0x7aa23a);
  const N = 7;
  for (let i = 0; i < N; i++) {
    const f = rnd() * Math.PI * 2, px = Math.cos(f), py = Math.sin(f);          // largura da folha
    const r = 0.03 * Math.sqrt(rnd()), a = rnd() * Math.PI * 2;
    const bx = Math.cos(a) * r, by = Math.sin(a) * r;
    const h = 0.085 + 0.05 * rnd(), w = 0.011 + 0.006 * rnd();
    const g = rnd() * Math.PI * 2, incl = 0.25 + 0.55 * rnd();                    // inclinacao da folha
    const lx = Math.cos(g) * incl * h, ly = Math.sin(g) * incl * h;
    const pts = [
      [bx - px * w / 2, by - py * w / 2, 0, base], [bx + px * w / 2, by + py * w / 2, 0, base],
      [bx - px * w * 0.36 + lx * 0.3, by - py * w * 0.36 + ly * 0.3, h * 0.55, meio],
      [bx + px * w * 0.36 + lx * 0.3, by + py * w * 0.36 + ly * 0.3, h * 0.55, meio],
      [bx + lx, by + ly, h, ponta],
    ];
    const o = pos.length / 3;
    for (const [x, y, z, c] of pts) { pos.push(x, y, z); col.push(c.r, c.g, c.b); nor.push(0, 0, 1); }
    idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  return geo;
}

// ruido deterministico em funcao da posicao (vertices duplicados da icosfera se movem juntos)
const ruido = (x, y, z) => Math.sin(x * 4.1 + z * 2.3) * 0.5 + Math.sin(y * 5.3 - x * 3.1) * 0.3 + Math.sin(z * 6.7 + y * 2.9) * 0.2;

function geometriaArbusto(rnd) {
  const pos = [], col = [], nor = [];
  const escuro = cor(0x1b3a18), claro = cor(0x4f8a2e);
  const bolhas = [[0, 0, 0.30, 0.32], [0.22, 0.08, 0.24, 0.24], [-0.2, -0.1, 0.22, 0.25], [0.04, -0.2, 0.2, 0.21], [-0.06, 0.2, 0.42, 0.2]];
  for (const [cx, cy, cz, r] of bolhas) {
    const g = new THREE.IcosahedronGeometry(1, 2);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const k = r * (1 + 0.18 * ruido(x + cx * 5, y + cy * 5, z + cz * 5));
      const wz = Math.max(cz + z * k, 0.01);                                     // nada abaixo do chao
      pos.push(cx + x * k, cy + y * k, wz);
      const n = new THREE.Vector3(x, y, z).normalize();
      nor.push(n.x * 0.7, n.y * 0.7, 0.4 + n.z * 0.6);
      const variacao = 0.75 + 0.25 * rnd();
      const t = Math.min(1, Math.max(0, wz / 0.65)) * variacao;
      const c = escuro.clone().lerp(claro, t);
      col.push(c.r, c.g, c.b);
    }
    g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return geo;
}

// ---------------------------------------------------------------- dados -> regioes
/** Poligonos que o 3D mostra como grama: o piso do acabamentos.json (se vier) senao o do JSON da casa. */
export function poligonosDeGrama(d, acabamentos) {
  const ac = (acabamentos && acabamentos.ambientes) || {};
  return d.ambientes.filter((a) => {
    const t = String((ac[a.nome] && ac[a.nome].piso) || a.piso || '').toLowerCase();
    return t.startsWith('gram');
  }).map((a) => ({ nome: a.nome, poligono: a.poligono, area: a.area }));
}

const bordaDeLote = (a, b) => {                   // aresta sobre muro de divisa ou de fundo (nao a frente nem interna)
  const horiz = Math.abs(a[1] - b[1]) < 1e-6, vert = Math.abs(a[0] - b[0]) < 1e-6;
  if (horiz) return Math.abs(a[1]) <= 0.2 || Math.abs(a[1]) >= 5.7;
  return vert && a[0] <= 0.3;
};

function retangulosCanteiro(poli, larg) {
  const cx = poli.reduce((s, p) => s + p[0], 0) / poli.length, cy = poli.reduce((s, p) => s + p[1], 0) / poli.length;
  const out = [];
  for (let i = 0; i < poli.length; i++) {
    const a = poli[i], b = poli[(i + 1) % poli.length];
    if (!bordaDeLote(a, b)) continue;
    const horiz = Math.abs(a[1] - b[1]) < 1e-6;
    const lo = horiz ? Math.min(a[0], b[0]) : Math.min(a[1], b[1]), hi = horiz ? Math.max(a[0], b[0]) : Math.max(a[1], b[1]);
    if (horiz) {
      const dir = cy > a[1] ? 1 : -1;
      out.push({ x0: lo, x1: hi, y0: Math.min(a[1], a[1] + dir * larg), y1: Math.max(a[1], a[1] + dir * larg) });
    } else {
      const dir = cx > a[0] ? 1 : -1;
      out.push({ x0: Math.min(a[0], a[0] + dir * larg), x1: Math.max(a[0], a[0] + dir * larg), y0: lo, y1: hi });
    }
  }
  return out;
}
const noRet = (x, y, r, m = 0) => x >= r.x0 - m && x <= r.x1 + m && y >= r.y0 - m && y <= r.y1 + m;

/** Corredor de passagem dos portoes de veiculo (do portao para dentro do lote): sem arbusto. */
function corredores(d) {
  return d.aberturas.filter((a) => a.tipo === 'portao' && a.largura >= 1.5).map((a) => {
    const ya = a.centro[1] - a.largura / 2 - 0.1, yb = a.centro[1] + a.largura / 2 + 0.1;
    return { x0: a.centro[0] - 4.2, x1: a.centro[0] + 0.1, y0: Math.min(ya, yb), y1: Math.max(ya, yb) };
  });
}
const pontosDeAcesso = (d) => d.aberturas.filter((a) => a.tipo === 'porta' || a.tipo === 'portao').map((a) => a.centro);

// ---------------------------------------------------------------- construcao por lote
function construirLote({ lote, d, acabamentos, semente, espessuraMuro }) {
  const g = new THREE.Group();
  g.name = 'ws4_lote_' + lote;
  g.userData = { lote };
  const jardim = new THREE.Group();
  jardim.name = 'ws4_jardim_' + lote;
  g.add(jardim);
  const rnd = prng(semente);
  const poligonos = poligonosDeGrama(d, acabamentos);
  const sinal = d.lote_poly.some((p) => p[1] > 0) ? 1 : -1;
  const xf = Math.max(...d.lote_poly.map((p) => p[0]));
  const corr = corredores(d), acessos = pontosDeAcesso(d);
  const emCorredor = (x, y) => corr.some((r) => noRet(x, y, r));
  const tufos = [], seixos = [], arbustos = [], leitos = [];
  const todos = [];

  for (const { poligono, area } of poligonos) {
    const xs = poligono.map((p) => p[0]), ys = poligono.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const rets = retangulosCanteiro(poligono, 0.60);
    leitos.push(...rets);
    const emCanteiro = (x, y) => rets.some((r) => noRet(x, y, r));
    // tufos: so dentro do poligono (afastados 8 cm da borda) e fora dos canteiros
    const nTufos = Math.round(area * DENSIDADE.alta);
    for (let i = 0, tent = 0; i < nTufos && tent < nTufos * 6; tent++) {
      const x = x0 + rnd() * (x1 - x0), y = y0 + rnd() * (y1 - y0);
      if (!dentroPoligono(x, y, poligono) || distBorda(x, y, poligono) < 0.08 || emCanteiro(x, y)) continue;
      i++;
      if (emCorredor(x, y) && rnd() > 0.3) continue;                        // caminho dos carros: gramado ralo
      tufos.push([x, y, rnd(), rnd(), rnd()]);
    }
    // seixos nos canteiros
    for (const r of rets) {
      const n = Math.round((r.x1 - r.x0) * (r.y1 - r.y0) * 260);
      for (let i = 0; i < n; i++) {
        const x = r.x0 + rnd() * (r.x1 - r.x0), y = r.y0 + rnd() * (r.y1 - r.y0);
        if (dentroPoligono(x, y, poligono) && distBorda(x, y, poligono) >= 0.03) seixos.push([x, y, rnd(), rnd(), rnd()]);
      }
    }
    // arbustos nos canteiros: fora do corredor dos portoes, longe de portas, espacados
    for (const r of rets) {
      const alvo = Math.max(1, Math.floor(Math.max(r.x1 - r.x0, r.y1 - r.y0) / 1.6));
      for (let k = 0, tent = 0; k < alvo && tent < 60; tent++) {
        const x = r.x0 + (0.2 + 0.6 * rnd()) * (r.x1 - r.x0), y = r.y0 + (0.25 + 0.5 * rnd()) * (r.y1 - r.y0);
        if (!dentroPoligono(x, y, poligono) || emCorredor(x, y)) continue;
        if (distBorda(x, y, d.lote_poly) < espessuraMuro + 0.27) continue;
        if (acessos.some((c) => Math.hypot(x - c[0], y - c[1]) < 1.0)) continue;
        if (arbustos.some((a) => Math.hypot(x - a[0], y - a[1]) < 1.2)) continue;
        arbustos.push([x, y, rnd(), rnd(), rnd()]);
        k++;
      }
    }
  }

  const instancias = (geo, mat, lista, nome, superficie, montar) => {
    if (!lista.length) return null;
    const m = new THREE.InstancedMesh(geo, mat, lista.length);
    m.name = nome;
    const M4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    const Z = new THREE.Vector3(0, 0, 1);
    lista.forEach((it, i) => {
      q.setFromAxisAngle(Z, it[4] * Math.PI * 2);
      montar(it, p, s, c);
      m.setMatrixAt(i, M4.compose(p, q, s));
      m.setColorAt(i, c);
    });
    m.instanceMatrix.needsUpdate = true;
    m.instanceColor.needsUpdate = true;
    m.frustumCulled = false;
    etiqueta(inerte(m), superficie, { lote, tipo: nome, total: lista.length });
    todos.push(m);
    jardim.add(m);
    return m;
  };

  const matTufo = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  instancias(geometriaTufo(prng(semente ^ 0x9e37)), matTufo, tufos, 'ws4_tufos', 'grama', (it, p, s, c) => {
    p.set(it[0], it[1], Z_GRAMA + 0.002);
    const t = 0.75 + 0.7 * it[2];
    s.set(t, t, 0.7 + 0.9 * it[3]);
    c.setRGB(0.6 + 0.3 * it[3] + 0.12 * it[2], 0.7 + 0.2 * it[2], 0.5 + 0.2 * it[3] * it[2]);
  });
  const matSeixo = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 });
  instancias(new THREE.IcosahedronGeometry(1, 1), matSeixo, seixos, 'ws4_seixos', 'concreto', (it, p, s, c) => {
    const r = 0.016 + 0.024 * it[2];
    p.set(it[0], it[1], Z_GRAMA + 0.008 + r * 0.35);
    s.set(r, r * (0.7 + 0.4 * it[3]), r * 0.55);
    const t = 0.55 + 0.45 * it[3];
    c.setRGB(t * 0.95, t * 0.92, t * 0.86);
  });
  const matArbusto = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
  const geoArbusto = geometriaArbusto(prng(semente ^ 0x51ed));
  const vertices = geoArbusto.attributes.position;
  let raio = 0;
  for (let i = 0; i < vertices.count; i++) raio = Math.max(raio, Math.hypot(vertices.getX(i), vertices.getY(i)));
  instancias(geoArbusto, matArbusto, arbustos, 'ws4_arbustos', 'vegetacao', (it, p, s, c) => {
    p.set(it[0], it[1], Z_GRAMA + 0.005);
    // O raio inclui todos os vertices e independe da rotacao da instancia.
    const folga = distBorda(p.x, p.y, d.lote_poly) - espessuraMuro - 0.015;
    const t = Math.min(0.75 + 0.5 * it[2], folga / raio);
    s.set(t, t, Math.min(0.85 + 0.5 * it[3], 1.35 * t));
    c.setRGB(0.85 + 0.3 * it[3], 0.9 + 0.2 * it[2], 0.85 + 0.2 * it[4]);
  });

  // leito de terra sob os seixos (placa fina acima do gramado)
  const matTerra = new THREE.MeshStandardMaterial({ color: 0x4a3f33, roughness: 1, metalness: 0 });
  for (const r of leitos) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(r.x1 - r.x0, r.y1 - r.y0), matTerra);
    m.name = 'ws4_canteiro_leito';
    m.position.set((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, Z_GRAMA + 0.006);
    etiqueta(inerte(m), 'concreto', { lote });
    jardim.add(m);
  }

  // ---- calcada: piso tatil direcional e de alerta (ilustrativo), interrompido no rebaixo do portao
  const xt = xf + 0.55, larg = 0.25, zc = Z_BASE + 0.001;
  const gate = d.aberturas.filter((a) => a.tipo === 'portao').sort((p, q) => q.largura - p.largura)[0];
  let rl = 0, rh = 6;
  if (gate) { const g0 = Math.abs(gate.centro[1]); rl = Math.max(0, g0 - gate.largura / 2 - REBAIXO_FOLGA); rh = Math.min(6, g0 + gate.largura / 2 + REBAIXO_FOLGA); }
  const trechos = gate ? [[0, Math.max(0, rl - 0.6)], [Math.min(6, rh + 0.6), 6]] : [[0, 6]];
  const barras = [], pinos = [];
  const matBase = new THREE.MeshStandardMaterial({ color: 0xbfa23c, roughness: 0.8 });
  const baseTatil = (a, b) => {
    const base = new THREE.Mesh(new THREE.BoxGeometry(larg, b - a, 0.003), matBase);
    base.name = 'ws4_tatil_base';
    base.position.set(xt, sinal * (a + b) / 2, zc + 0.0015);
    etiqueta(inerte(base), 'concreto', { lote, tipo: 'piso_tatil' });
    g.add(base);
  };
  for (const [t0, t1] of trechos) {
    if (t1 - t0 < 0.3) continue;
    baseTatil(t0, t1);
    for (let y = t0 + 0.05; y + 0.5 <= t1 - 0.02; y += 0.6) for (const dx of [-0.0825, -0.0275, 0.0275, 0.0825]) barras.push([xt + dx, sinal * (y + 0.25)]);
  }
  if (gate) for (const [a, b] of [[Math.max(0, rl - 0.6), rl], [rh, Math.min(6, rh + 0.6)]]) {
    if (b - a < 0.1) continue;
    for (let y = a + 0.05; y < b; y += 0.075) for (const dx of [-0.09, -0.03, 0.03, 0.09]) pinos.push([xt + dx, sinal * y]);
    baseTatil(a, b);
  }
  const matTatil = new THREE.MeshStandardMaterial({ color: 0xd8b844, roughness: 0.7 });
  const I = (geo, lista, nome, dz) => {
    if (!lista.length) return;
    const m = new THREE.InstancedMesh(geo, matTatil, lista.length);
    const M4 = new THREE.Matrix4();
    lista.forEach((p, i) => m.setMatrixAt(i, M4.makeTranslation(p[0], p[1], zc + 0.003 + dz)));
    m.name = nome;
    m.frustumCulled = false;
    etiqueta(inerte(m), 'concreto', { lote, tipo: 'piso_tatil' });
    g.add(m);
  };
  I(new THREE.BoxGeometry(0.03, 0.5, 0.005), barras, 'ws4_tatil_barras', 0.0025);
  I(new THREE.CylinderGeometry(0.012, 0.018, 0.006, 8).rotateX(Math.PI / 2), pinos, 'ws4_tatil_pinos', 0.003);

  // ---- vizinho lateral recuado do muro de divisa
  const vizY = sinal * 8.55;
  const viz = volumeVizinho({ x0: 3.0, x1: 11.5, y0: vizY, y1: vizY + sinal * 5.2, h: 2.7, nome: 'ws4_vizinho_lateral', lote });
  g.add(viz.grupo);

  g.userData.contagem = { tufos: tufos.length, seixos: seixos.length, arbustos: arbustos.length, canteiros: leitos.length };
  g.userData.instancias = todos;
  g.userData.pontos = { tufos, seixos, arbustos };
  g.userData.poligonos = poligonos.map((p) => p.poligono);
  g.userData.selos = [viz.selo];
  return g;
}

// ---------------------------------------------------------------- vizinhos, rua, ceu
function criarTronco() {
  const pos = [], cores = [], indices = [];
  const cascaEscura = cor(0x3e3025), cascaClara = cor(0x826951);
  const lados = 14, aneis = 12;
  const ramo = (pontos, base, ponta, raiz = 0) => {
    const curva = new THREE.CatmullRomCurve3(pontos.map(p => new THREE.Vector3(...p)));
    const { normals, binormals } = curva.computeFrenetFrames(aneis, false);
    const inicio = pos.length / 3;
    const p = new THREE.Vector3();
    const c = new THREE.Color();
    for (let i = 0; i <= aneis; i++) {
      const t = i / aneis, centro = curva.getPointAt(t);
      for (let j = 0; j < lados; j++) {
        const a = j * 2 * Math.PI / lados;
        const estria = 0.6 * Math.sin(5 * a + 0.4 * t) + 0.4 * Math.sin(8 * a - 2 * t);
        const r = THREE.MathUtils.lerp(base, ponta, t) * (1 + 0.16 * estria) +
          raiz * (1 - t) ** 10 * (0.55 + 0.45 * Math.cos(4 * a));
        p.copy(centro).addScaledVector(normals[i], r * Math.cos(a)).addScaledVector(binormals[i], r * Math.sin(a));
        pos.push(p.x, p.y, p.z);
        c.copy(cascaEscura).lerp(cascaClara, 0.46 + 0.32 * estria + 0.12 * Math.sin(11 * t + a));
        cores.push(c.r, c.g, c.b);
        if (i < aneis) {
          const v = inicio + i * lados + j, seguinte = inicio + i * lados + (j + 1) % lados;
          indices.push(v, seguinte, v + lados, seguinte, seguinte + lados, v + lados);
        }
      }
    }
  };
  ramo([[0, 0, 0], [-0.045, 0.035, 0.64], [0.04, -0.03, 1.28], [0.14, 0.04, 2.04]], 0.09, 0.023, 0.10);
  ramo([[0, 0, 0.82], [-0.14, 0.06, 1.15], [-0.40, 0.18, 1.63], [-0.52, 0.24, 1.94]], 0.055, 0.007);
  ramo([[0.03, 0, 1.04], [0.15, -0.14, 1.29], [0.43, -0.37, 1.69], [0.47, -0.39, 1.94]], 0.047, 0.007);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cores, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function criarCopa(semente) {
  const rnd = prng(semente), fase = rnd() * Math.PI * 2;
  const escuro = cor(0x223c1c), claro = cor(0x709540), c = new THREE.Color();
  const ponto = (n, p) => {
    const { x, y, z } = n;
    const relevo = 1 + 0.23 * ruido(x + fase, y, z) + 0.12 * ruido(x * 2 + fase, y * 2, z * 2);
    const largura = 0.90 + 0.15 * z;
    return p.set(0.10 + x * 1.06 * relevo * largura, y * relevo * largura, 2.15 + z * 0.89 * relevo);
  };
  const copa = new THREE.SphereGeometry(1, 80, 52).rotateX(Math.PI / 2);
  const pos = copa.attributes.position, cores = [];
  const n = new THREE.Vector3(), centro = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    n.fromBufferAttribute(pos, i);
    ponto(n, centro);
    pos.setXYZ(i, centro.x, centro.y, centro.z);
    c.copy(escuro).lerp(claro, 0.37 + 0.25 * n.z + 0.17 * ruido(n.x * 3, n.y * 3, n.z * 3));
    cores.push(c.r, c.g, c.b);
  }
  copa.setAttribute('color', new THREE.Float32BufferAttribute(cores, 3));
  copa.computeVertexNormals();

  // Folhas em pequenos ramos sobre a copa, com dobras e intervalos entre as pontas.
  const vertices = [], tonalidades = [], indices = [];
  const u = new THREE.Vector3(), v = new THREE.Vector3(), eixo = new THREE.Vector3(0, 0, 1);
  const p = new THREE.Vector3();
  const ramos = 1650;
  for (let i = 0; i < ramos; i++) {
    const z = 1 - 2 * (i + 0.5) / ramos, a = i * Math.PI * (3 - Math.sqrt(5)) + rnd() * 0.32;
    const r = Math.sqrt(1 - z * z);
    n.set(r * Math.cos(a), r * Math.sin(a), z);
    ponto(n, centro).addScaledVector(n, 0.018 + 0.075 * rnd());
    u.crossVectors(n, eixo).normalize().applyAxisAngle(n, rnd() * Math.PI);
    v.crossVectors(n, u);
    for (let j = -1; j <= 1; j++) {
      const l = 0.038 + rnd() * 0.034, w = l * 0.43;
      c.copy(escuro).lerp(claro, 0.42 + 0.15 * z + 0.35 * rnd());
      const k = vertices.length / 3;
      for (const [du, dv, dn] of [[-l, 0, 0], [0, w, 0], [l, 0, 0.009], [0, -w, 0], [0, 0, 0.016]]) {
        p.copy(centro).addScaledVector(u, du + j * l * 0.7)
          .addScaledVector(v, dv + j * w * 1.2).addScaledVector(n, dn + j * 0.009);
        vertices.push(p.x, p.y, p.z);
        tonalidades.push(c.r, c.g, c.b);
      }
      indices.push(k, k + 4, k + 1, k + 1, k + 4, k + 2, k + 2, k + 4, k + 3, k + 3, k + 4, k);
    }
  }
  const folhas = new THREE.BufferGeometry();
  folhas.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  folhas.setAttribute('color', new THREE.Float32BufferAttribute(tonalidades, 3));
  folhas.setIndex(indices);
  folhas.computeVertexNormals();
  return { copa, folhas };
}

function criarArvore(x, y, semente) {
  const g = new THREE.Group();
  g.position.set(x, y, -0.05);
  const geometrias = criarCopa(semente);
  const malha = (geo, nome, side = THREE.FrontSide) => {
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side }));
    m.name = nome;
    return etiqueta(inerte(m), 'vegetacao');
  };
  g.add(
    malha(criarTronco(), 'ws4_arvore_tronco'),
    malha(geometrias.copa, 'ws4_arvore_copa'),
    malha(geometrias.folhas, 'ws4_arvore_folhas', THREE.DoubleSide),
  );
  return g;
}
function volumeVizinho({ x0, x1, y0, y1, h, nome, lote }) {
  const g = new THREE.Group();
  g.name = nome;
  g.userData = { lote, selo: SELO };
  const xa = Math.min(x0, x1), ya = Math.min(y0, y1), w = Math.abs(x1 - x0), p = Math.abs(y1 - y0);
  const parede = new THREE.MeshStandardMaterial({ color: 0xb7b7ac, roughness: 1 });
  const caixa = new THREE.Mesh(new THREE.BoxGeometry(w, p, h), parede);
  caixa.name = nome + '_volume';
  caixa.position.set(xa + w / 2, ya + p / 2, h / 2);
  etiqueta(inerte(caixa), 'reboco', { lote, tipo: 'vizinho' });

  // Cobertura de quatro águas simples, com cumeeira no eixo maior do volume.
  const a = w / 2 + 0.12, b = p / 2 + 0.12, altura = 0.65;
  const vertices = [
    [-a, -b, 0], [a, -b, 0], [a, b, 0], [-a, b, 0],
    [-Math.max(0, a - b), -Math.max(0, b - a), altura],
    [Math.max(0, a - b), Math.max(0, b - a), altura],
  ];
  const faces = w >= p ? [0, 1, 5, 0, 5, 4, 1, 2, 5, 2, 3, 4, 2, 4, 5, 3, 0, 4]
    : [0, 1, 4, 1, 2, 5, 1, 5, 4, 2, 3, 5, 3, 0, 4, 3, 4, 5];
  const cobertura = new THREE.BufferGeometry();
  cobertura.setAttribute('position', new THREE.Float32BufferAttribute(faces.flatMap(i => vertices[i]), 3));
  cobertura.computeVertexNormals();
  const telhado = new THREE.Mesh(cobertura, new THREE.MeshStandardMaterial({ color: 0x777c77, roughness: 1 }));
  telhado.name = nome + '_telhado';
  telhado.position.set(caixa.position.x, caixa.position.y, h);
  etiqueta(inerte(telhado), 'concreto', { lote, tipo: 'vizinho' });
  g.add(caixa, telhado);

  const ponto = [caixa.position.x, caixa.position.y, h + altura + 0.23];
  const selo = criarSelo(SELO);
  if (selo) {
    selo.scale.set(1.45, 1.45 / 4, 1);
    selo.position.set(...ponto);
    g.add(selo);
  }
  return { grupo: g, selo: { texto: SELO, tipo: 'vizinho', ponto } };
}

function laje(x0, x1, y0, y1, zt, zb, mat, nome, superficie) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, zt - zb), mat);
  m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (zt + zb) / 2);
  m.name = nome;
  return etiqueta(inerte(m), superficie);
}

function construirCeu(ambiente) {
  const u = {
    uMapa: { value: ambiente && ambiente.hdr ? ambiente.hdr : null }, uUsa: { value: ambiente && ambiente.hdr ? 1 : 0 },
    uNoite: { value: 0 }, uDia: { value: 1 }, uExpo: { value: 0.9 }, uRot: { value: 0 },
    uAlturaSol: { value: Math.PI * (0.5 - 267.5 / 1024) },
    uTinta: { value: new THREE.Vector3(1, 1, 1) }, uFog: { value: FOG_DIA.clone() },
    uHorizonteN: { value: cor(0x22334e) }, uMeioN: { value: cor(0x122547) }, uZenitN: { value: cor(0x080f24) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: u, depthTest: false, depthWrite: false, fog: false, side: THREE.BackSide,
    dithering: true,
    vertexShader: `varying vec3 vDir;
      void main() {
        vDir = normalize(mat3(modelMatrix) * position);
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * vDir * 50.0, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: `#include <common>
      #include <dithering_pars_fragment>
      uniform sampler2D uMapa; uniform float uUsa, uNoite, uDia, uExpo, uRot, uAlturaSol;
      uniform vec3 uTinta, uFog, uHorizonteN, uMeioN, uZenitN; varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir); float h = d.y; vec3 dia;
        if (uUsa > 0.5) {
          float altura = asin(clamp(h, -1.0, 1.0));
          // Linha 267 do HDR do WS3. Remapeia o céu acima do horizonte preservando o zênite.
          const float alturaHdr = 3.1415927 * (0.5 - 267.5 / 1024.0);
          if (altura > 0.0) {
            altura = altura < uAlturaSol ? altura * alturaHdr / uAlturaSol
              : mix(alturaHdr, 1.5707963, (altura - uAlturaSol) / (1.5707963 - uAlturaSol));
          }
          vec2 uv = vec2(fract(atan(d.z, d.x) / 6.2831853 + 0.5 + uRot / 6.2831853), altura / 3.1415927 + 0.5);
          dia = min(texture2D(uMapa, uv).rgb * uExpo, vec3(3.0));
        } else dia = mix(vec3(0.74, 0.83, 0.91), vec3(0.30, 0.50, 0.80), smoothstep(0.0, 0.7, max(h, 0.0)));
        vec3 cre = mix(uHorizonteN, uMeioN, smoothstep(0.0, 0.25, h)); cre = mix(cre, uZenitN, smoothstep(0.2, 0.9, h));
        vec3 c = mix(dia * uDia * uTinta, cre, uNoite);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb = mix(linearToOutputTexel(vec4(uFog, 1.0)).rgb, gl_FragColor.rgb,
          smoothstep(0.0, mix(0.075, 0.038, uNoite), h));
        #include <dithering_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat);
  m.name = 'ws4_ceu';
  m.frustumCulled = false;
  m.renderOrder = -100;
  etiqueta(semRaycast(m), 'plastico', { tipo: 'ceu_hdri' });
  m.castShadow = false; m.receiveShadow = false;
  return { malha: m, u };
}

function suavizarHorizonte(mat, grama = false) {
  const anterior = mat.onBeforeCompile;
  const chave = mat.customProgramCacheKey();
  mat.customProgramCacheKey = () => chave + (grama ? '|ws4-grama-distancia' : '|ws4-horizonte');
  mat.onBeforeCompile = (shader, renderer) => {
    anterior.call(mat, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>', `
      #include <fog_fragment>
      #ifdef USE_FOG
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, smoothstep(116.0, 191.0, vFogDepth));
      #endif`);
    if (grama) shader.fragmentShader = shader.fragmentShader.replace('#include <alphamap_fragment>', `
      #ifdef USE_FOG
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * 0.65, smoothstep(34.0, 112.0, vFogDepth));
      #endif
      #include <alphamap_fragment>`);
  };
  mat.needsUpdate = true;
}

// ---------------------------------------------------------------- API
export function criarEntorno({ dadosCasas, ambiente = null, qualidade = 'alta', acabamentos = null, relogio, parametros = {}, pisosUrbanos = {} } = {}) {
  const casas = normalizarCasas(dadosCasas);
  if (!casas.length) throw new Error('criarEntorno: dadosCasas vazio');
  const vis = parametros.visual || {};
  const calcada = vis.calcada ?? CALCADA_L, ruaL = vis.rua_largura ?? RUA_L, trecho = vis.rua_trecho ?? 3;
  const grupo = new THREE.Group();
  grupo.name = 'ws4_entorno';
  grupo.userData = { selo: SELO, selos: [] };
  const todasInst = [];
  const jardins = new Map();

  const pontosLote = casas.flatMap(({ d }) => d.lote_poly);
  const xf = Math.max(...pontosLote.map((p) => p[0])), yMin = Math.min(...pontosLote.map((p) => p[1])), yMax = Math.max(...pontosLote.map((p) => p[1]));
  const xc = xf + calcada, xg = xc + GUIA_L, xr = xg + ruaL;

  // lotes: tufos, canteiros, tatil, vizinho lateral
  casas.forEach(({ lote, d }, i) => {
    const g = construirLote({
      lote, d, acabamentos, espessuraMuro: parametros.muro_espessura ?? 0.15,
      semente: 0x5f3759df + i * 7919 + Number.parseInt(lote, 10),
    });
    jardins.set(lote, g.getObjectByName('ws4_jardim_' + lote));
    grupo.add(g);
    todasInst.push(...g.userData.instancias);
    grupo.userData.selos.push(...g.userData.selos);
  });

  // comum: ceu, chao, rua alem do trecho existente, calcada oposta, vizinhos defronte
  const comum = new THREE.Group();
  comum.name = 'ws4_entorno_comum';
  grupo.add(comum);
  const ceu = construirCeu(ambiente);
  comum.add(ceu.malha);
  comum.add(criarArvore(xf - 0.7, yMax + 1.25, 103), criarArvore(xf - 3.5, yMin - 1.4, 107));
  const terreno = new THREE.Group();
  comum.add(terreno);
  const matChao = new THREE.MeshStandardMaterial({ color: 0x9caa83, roughness: 1, metalness: 0 });
  suavizarHorizonte(matChao, true);
  const matCal = pisosUrbanos.calcada?.material ?? new THREE.MeshStandardMaterial({ color: 0xbdbab2, roughness: 0.95, metalness: 0 });
  const matGuia = new THREE.MeshStandardMaterial({ color: 0xa8a8a2, roughness: 0.95, metalness: 0 });
  const matRua = pisosUrbanos.rua?.material ?? new THREE.MeshStandardMaterial({ color: 0x45484c, roughness: 0.95, metalness: 0 });
  const matFaixa = new THREE.MeshStandardMaterial({ color: 0xe8e2c8, roughness: 0.9, metalness: 0 });
  for (const mat of [matRua, matCal, matGuia, matFaixa]) suavizarHorizonte(mat);
  const disco = new THREE.Mesh(new THREE.CircleGeometry(ALCANCE * 1.3, 48), matChao);
  disco.name = 'ws4_chao';
  disco.position.set((xf + xr) / 2, 0, -0.46);
  etiqueta(inerte(disco), 'grama');
  terreno.add(disco);
  const zt = Z_BASE - 0.02, zRua = Z_BASE - GUIA_H;
  terreno.add(
    // fundo e terrenos laterais (sob os volumes dos vizinhos)
    laje(-ALCANCE, 0, -ALCANCE, ALCANCE, zt, -0.45, matChao, 'ws4_terreno_fundo', 'grama'),
    laje(0, xf, yMax, ALCANCE, zt, -0.45, matChao, 'ws4_terreno_lateral', 'grama'),
    laje(0, xf, -ALCANCE, yMin, zt, -0.45, matChao, 'ws4_terreno_lateral', 'grama'),
    laje(xr + GUIA_L + calcada, xr + ALCANCE, -ALCANCE, ALCANCE, zt, -0.45, matChao, 'ws4_terreno_oposto', 'grama'),
  );
  comum.add(
    // calcada e meio-fio do mesmo lado seguem ao longo da rua (alem do trecho dos lotes)
    laje(xf, xc, yMax, ALCANCE, Z_BASE, Z_BASE - 0.1, matCal, 'ws4_calcada_ext', 'concreto'),
    laje(xf, xc, -ALCANCE, yMin, Z_BASE, Z_BASE - 0.1, matCal, 'ws4_calcada_ext', 'concreto'),
    laje(xc, xg, yMax, ALCANCE, Z_BASE, zRua - 0.02, matGuia, 'ws4_guia_ext', 'concreto'),
    laje(xc, xg, -ALCANCE, yMin, Z_BASE, zRua - 0.02, matGuia, 'ws4_guia_ext', 'concreto'),
    // pista alem do trecho que as casas ja desenham
    laje(xg, xr, yMax + trecho, ALCANCE, zRua, -0.43, matRua, 'ws4_asfalto_ext', 'asfalto'),
    laje(xg, xr, -ALCANCE, yMin - trecho, zRua, -0.43, matRua, 'ws4_asfalto_ext', 'asfalto'),
    // lado oposto: meio-fio e calcada
    laje(xr, xr + GUIA_L, -ALCANCE, ALCANCE, Z_BASE, zRua - 0.02, matGuia, 'ws4_guia_oposta', 'concreto'),
    laje(xr + GUIA_L, xr + GUIA_L + calcada, -ALCANCE, ALCANCE, Z_BASE, Z_BASE - 0.1, matCal, 'ws4_calcada_oposta', 'concreto'),
  );
  // faixa central tracejada: 3 m de tinta a cada 6 m
  const faixas = [];
  for (let y = -ALCANCE + 1; y < ALCANCE - 3; y += 6) faixas.push(y + 1.5);
  const fm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 3, 0.004), matFaixa, faixas.length);
  const M4 = new THREE.Matrix4();
  faixas.forEach((y, i) => fm.setMatrixAt(i, M4.makeTranslation(xg + ruaL / 2, y, zRua + 0.002)));
  fm.name = 'ws4_faixa_central';
  fm.frustumCulled = false;
  etiqueta(inerte(fm), 'plastico', { tipo: 'sinalizacao' });
  comum.add(fm);
  // vizinhos do outro lado da rua (volumes neutros)
  const xv = xr + GUIA_L + calcada + 4.5;
  const defronte = [[-35, -28, 2.65], [-26, -19, 2.85]].map(([a, b, h]) => volumeVizinho({ x0: xv, x1: xv + 7, y0: a, y1: b, h, nome: 'ws4_vizinho_defronte', lote: null }));
  defronte.forEach((v) => { comum.add(v.grupo); grupo.userData.selos.push(v.selo); });
  // O catálogo WS3 gera UV em metros no frame do sítio para os pisos urbanos.
  for (const m of comum.children) {
    const base = m.material === matRua ? pisosUrbanos.rua : m.material === matCal ? pisosUrbanos.calcada : null;
    const metros = base?.userData.ws3?.metros;
    if (!metros) continue;
    const { position: pos, normal: nor, uv } = m.geometry.attributes;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + m.position.x, y = pos.getY(i) + m.position.y, z = pos.getZ(i) + m.position.z;
      const lateral = Math.abs(nor.getX(i)) > 0.5;
      uv.setXY(i, (lateral ? y : x) / metros, (Math.abs(nor.getZ(i)) > 0.5 ? y : z) / metros);
    }
  }
  grupo.userData.selos.push({ texto: SELO, tipo: 'entorno', ponto: [xr + 2, 0, 0.5] });

  const fog = new THREE.FogExp2(FOG_DIA.clone(), DENS_FOG[qualidade] ?? DENS_FOG.alta);
  const tr = criarTransicao(0, DURACAO_NOITE, relogio);
  const estado = { qualidade: null, noite: false, hora: 12, alturaCamera: 0 };

  const aplicarQualidade = (q) => {
    if (q !== 'alta' && q !== 'leve') q = 'alta';
    if (estado.qualidade === q) return;
    estado.qualidade = q;
    for (const m of todasInst) {
      const total = m.userData.total;
      m.count = m.name === 'ws4_arbustos' ? (q === 'leve' ? Math.max(1, Math.ceil(total / 2)) : total)
        : q === 'leve' ? Math.max(1, Math.round(total * FRACAO_LEVE)) : total;
    }
  };
  aplicarQualidade(qualidade);

  const rotulos = grupo.getObjectsByProperty('name', 'ws4_selo');
  const projetado = new THREE.Vector3(), emVista = new THREE.Vector3();
  const co = new THREE.Color(), tinta = new THREE.Color();
  function enquadrarRotulos(camera) {
    if (!camera || !rotulos.length) return;
    camera.updateMatrixWorld();
    for (const selo of rotulos) {
      const centro = selo.getWorldPosition(projetado);
      const profundidade = -emVista.copy(centro).applyMatrix4(camera.matrixWorldInverse).z;
      centro.project(camera);
      const bordaX = selo.scale.x * camera.projectionMatrix.elements[0] / (2 * profundidade);
      const bordaY = selo.scale.y * camera.projectionMatrix.elements[5] / (2 * profundidade);
      selo.visible = profundidade > camera.near && centro.z <= 1 &&
        Math.abs(centro.x) + bordaX < 0.97 && Math.abs(centro.y) + bordaY < 0.97;
    }
  }
  /** hora (0-24), noite (bool), qualidade. Devolve true enquanto a transicao de 0,8 s anima (peca novo quadro). */
  function atualizar({ hora = estado.hora, noite = estado.noite, qualidade: q = estado.qualidade,
    alturaCamera = estado.alturaCamera, camera, progressoNoite } = {}) {
    enquadrarRotulos(camera);
    estado.alturaCamera = alturaCamera;
    estado.hora = hora;
    estado.noite = !!noite;
    aplicarQualidade(q);
    const altitude = THREE.MathUtils.smoothstep(alturaCamera, 5, 25);
    fog.density = DENS_FOG[estado.qualidade] * mistura(1, 0.14, altitude);
    if (progressoNoite === undefined) tr.alvo(estado.noite ? 1 : 0);
    else tr.forcar(progressoNoite);
    const { valor: n, animando } = tr.passo();
    const f = Math.max(0, Math.sin(((hora - 6) / 12) * Math.PI));            // 0 amanhecer/entardecer, 1 meio-dia
    const baixo = 1 - Math.min(1, f / 0.35);                                  // sol baixo: tinta quente
    const u = ceu.u;
    u.uNoite.value = n;
    u.uDia.value = mistura(0.55, 1, Math.min(1, f / 0.5));
    u.uTinta.value.set(1, mistura(1, 0.8, baixo), mistura(1, 0.62, baixo));
    tinta.setRGB(1, mistura(1, 0.86, baixo), mistura(1, 0.74, baixo));
    co.copy(FOG_DIA).multiply(tinta).multiplyScalar(mistura(0.78, 1, Math.min(1, f / 0.5)));
    co.lerp(FOG_NOITE, n);
    fog.color.copy(co);
    u.uFog.value.copy(co);
    return animando;
  }
  atualizar({ hora: 12, noite: false });

  return {
    grupo, fog, atualizar, terreno, selo: SELO, selos: grupo.userData.selos,
    definirLotesVisiveis(lotes) {
      for (const [lote, jardim] of jardins) jardim.visible = lotes.has(lote);
    },
    definirRotacaoCeu(rad, altura = ceu.u.uAlturaSol.value) {
      ceu.u.uRot.value = rad;
      ceu.u.uAlturaSol.value = THREE.MathUtils.clamp(altura, 0.01, Math.PI / 2 - 0.01);
    },
    info: () => ({
      qualidade: estado.qualidade, noite: tr.valor(),
      lotes: Object.fromEntries(grupo.children.filter((l) => l.userData.contagem).map((l) => [l.userData.lote, { ...l.userData.contagem }])),
      desenhados: todasInst.reduce((s, m) => s + m.count, 0), ceuHDR: !!ceu.u.uUsa.value,
    }),
    descartar() {
      const materiais = new Set();
      grupo.traverse((o) => {
        o.geometry?.dispose();
        if (o.material) materiais.add(o.material);
      });
      materiais.delete(pisosUrbanos.rua?.material);
      materiais.delete(pisosUrbanos.calcada?.material);
      for (const mat of materiais) {
        if (mat !== matChao) mat.map?.dispose();
        mat.dispose();
      }
      grupo.removeFromParent();
    },
  };
}
