// ARCHVIZ WS1 - base comum (materiais extras, formas com chanfro, torno, extrusao, estofado). Nao liga sozinho.
// Frame do sitio: metros, Z para cima. Importado so por ws1_*.js; nada aqui altera moveis3d.js.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mats } from '../moveis3d.js';

export const SUPERFICIES = new Set(['tecido', 'madeira', 'inox', 'granito', 'louca', 'vidro', 'metal_preto', 'aluminio', 'plastico',
  'polietileno', 'reboco', 'porcelanato', 'ceramica', 'concreto', 'grama', 'vegetacao', 'asfalto']);

const SUP_DE_CHAVE = {
  tecido_sofa: 'tecido', tecido_almofada: 'tecido', tecido_almofada2: 'tecido', roupa_cama: 'tecido', edredom: 'tecido',
  cabeceira: 'madeira', estrado: 'madeira', mdf: 'madeira', mdf_escuro: 'madeira', madeira: 'madeira', madeira_clara: 'madeira',
  inox: 'inox', cromado: 'inox', preto: 'metal_preto', vidro_preto: 'vidro', branco: 'plastico', louca: 'louca', louca_fundo: 'louca',
  granito: 'granito', agua: 'vidro', tampo_claro: 'plastico', fallback: 'plastico',
};

let _x = null;
/** Materiais novos do WS1 (os de moveis3d.js sao reaproveitados via mats()). Cada um com a superficie para WS3. */
export function extras() {
  if (_x) return _x;
  const S = (color, rough, sup, extra = {}) => { const m = new THREE.MeshStandardMaterial({ color, roughness: rough, side: THREE.DoubleSide, ...extra }); m.userData.superficie = sup; return m; };
  const F = (color, rough, sup, extra = {}) => { const m = new THREE.MeshPhysicalMaterial({ color, roughness: rough, side: THREE.DoubleSide, ...extra }); m.userData.superficie = sup; return m; };
  _x = {
    tapete_sala: F(0xcfc6b4, 0.98, 'tecido', { sheen: 0.6, sheenRoughness: 0.8 }),
    tapete_quarto: F(0xbfb7a8, 0.98, 'tecido', { sheen: 0.6, sheenRoughness: 0.8 }),
    cortina: F(0xf2eee6, 0.95, 'tecido', { sheen: 0.5, sheenRoughness: 0.7, transparent: true, opacity: 0.82 }),
    trilho: S(0xc9ccd0, 0.35, 'inox', { metalness: 0.85 }),
    moldura_madeira: S(0x5a3d26, 0.55, 'madeira'), moldura_preta: S(0x1c1d1f, 0.4, 'metal_preto', { metalness: 0.2 }),
    arte_a: S(0x8fa3a0, 0.8, 'plastico'), arte_b: S(0xd5b98c, 0.8, 'plastico'), arte_c: S(0xe9e6dd, 0.85, 'plastico'),
    vaso_ceramica: F(0xd9d3c6, 0.4, 'ceramica', { clearcoat: 0.3, clearcoatRoughness: 0.25 }),
    folha: S(0x3f6b3a, 0.7, 'vegetacao'), folha2: S(0x56803f, 0.7, 'vegetacao'), terra: S(0x3a2b1f, 1, 'vegetacao'),
    toalha: F(0xeeeae0, 0.95, 'tecido', { sheen: 0.5, sheenRoughness: 0.7 }), toalha2: F(0x7d97a6, 0.95, 'tecido', { sheen: 0.5, sheenRoughness: 0.7 }),
    tela_tv: F(0x07080a, 0.05, 'vidro', { metalness: 0.4, clearcoat: 1, clearcoatRoughness: 0.03 }),
    espelho: S(0xdfe6ea, 0.04, 'vidro', { metalness: 0.9 }),
    guarnicao: S(0xf1efe9, 0.55, 'madeira'),
    rodape: S(0xd8cfbd, 0.5, 'porcelanato'),
  };
  return _x;
}

/** Contexto de construcao: materiais, mapa material->superficie, ajuste de qualidade. */
export function criarCtx(qualidade = 'alta') {
  const M = mats(), X = extras(), leve = qualidade === 'leve';
  const sup = new Map();
  for (const k in SUP_DE_CHAVE) if (M[k]) sup.set(M[k], SUP_DE_CHAVE[k]);
  for (const k in X) sup.set(X[k], X[k].userData.superficie);
  const seg = (n) => (leve ? Math.max(1, Math.ceil(n / 2)) : n);
  const marca = (me, apoio = false) => {
    me.userData.superficie = sup.get(me.material) || 'plastico';
    if ([M.vidro_preto, X.tela_tv, X.espelho].includes(me.material)) me.userData.varianteSuperficie = 'opaco';
    if (apoio) me.userData.apoio = true;
    return me;
  };
  const colocar = (g, geo, m, x, y, z, apoio) => { const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); g.add(me); return marca(me, apoio); };

  /** Caixa com chanfro/raio r (m) - raio 15-40 mm nas pecas grandes; laminas finas ficam retas. */
  const rb = (g, m, w, d, h, x, y, z0, r = 0.015, apoio = false) => {
    const mn = Math.min(w, d, h);
    if (mn < 0.006 || r <= 0.001) return colocar(g, new THREE.BoxGeometry(w, d, h), m, x, y, z0 + h / 2, apoio);
    const rr = Math.min(r, mn / 2 - 5e-4);
    return colocar(g, new RoundedBoxGeometry(w, d, h, seg(rr > 0.02 ? 3 : 2), rr), m, x, y, z0 + h / 2, apoio);
  };
  /** Cilindro/cone com eixo em z. */
  const cil = (g, m, rt, rb2, h, x, y, z0, n = 20, apoio = false) => {
    const geo = new THREE.CylinderGeometry(rt, rb2, h, seg(n)); geo.rotateX(Math.PI / 2);
    return colocar(g, geo, m, x, y, z0 + h / 2, apoio);
  };
  /** Torno: perfil [[raio, z], ...] (z a partir de z0), eixo em z; sx/sy esticam a elipse. */
  const torno = (g, m, perfil, x, y, z0, sx = 1, sy = 1, n = 40, apoio = false) => {
    const geo = new THREE.LatheGeometry(perfil.map(([r, z]) => new THREE.Vector2(r, z)), seg(n)); geo.rotateX(Math.PI / 2);
    const me = colocar(g, geo, m, x, y, z0, apoio); me.scale.set(sx, sy, 1); return me;
  };
  /** Placa extrudada W x D x t (centro em x,y) com chanfro suave e furos opcionais (Path); o contorno externo nao cresce. */
  const placa = (g, m, W, D, t, x, y, z0, furos = [], bv = 0.008, apoio = false) => {
    const sh = new THREE.Shape();
    sh.moveTo(-W / 2, -D / 2); sh.lineTo(W / 2, -D / 2); sh.lineTo(W / 2, D / 2); sh.lineTo(-W / 2, D / 2); sh.closePath();
    for (const f of furos) sh.holes.push(f);
    const b = Math.min(bv, t / 2 - 1e-4);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: t - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: leve ? 1 : 3, curveSegments: seg(24) });
    geo.translate(0, 0, b);
    return colocar(g, geo, m, x, y, z0, apoio);
  };
  /** Estofado: caixa muito arredondada, subdividida, com deslocamento sutil (ate ~5 mm) deterministico. */
  const almofada = (g, m, w, d, h, x, y, z0, semente = 1, apoio = false) => {
    const r = Math.min(w, d, h) / 2 * 0.86;
    const geo = new RoundedBoxGeometry(w, d, h, leve ? 2 : 6, r);
    const pos = geo.getAttribute('position'), nor = geo.getAttribute('normal');
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
      const u = px / (w / 2), v = py / (d / 2);
      const bojo = 1 + 0.10 * Math.max(0, 1 - u * u) * Math.max(0, 1 - v * v) * Math.sign(pz);
      const dobra = 0.0045 * Math.sin(px * 17 + semente * 1.7) * Math.cos(py * 13 + semente * 2.3);
      pos.setXYZ(i, px + nor.getX(i) * dobra, py + nor.getY(i) * dobra, pz * bojo + nor.getZ(i) * dobra);
    }
    return colocar(g, geo, m, x, y, z0 + h / 2, apoio);
  };
  return { M, X, leve, seg, marca, rb, cil, torno, placa, almofada, colocar };
}

/** Marca superficie em todas as malhas sem marca (secundario) e propaga lote/ambiente. */
export function marcarArvore(raiz, padrao = 'plastico') {
  raiz.traverse((o) => {
    if (!o.isMesh) return;
    if (!o.userData.superficie) o.userData.superficie = o.material?.userData?.superficie || padrao;
  });
}

/** Contorno elipse como Path (furo de cuba oval). */
export function furoElipse(cx, cy, a, b) {
  const p = new THREE.Path();
  p.absellipse(cx, cy, a, b, 0, Math.PI * 2, true, 0);
  return p;
}
export function furoRetangulo(cx, cy, w, d) {
  const p = new THREE.Path();
  p.moveTo(cx - w / 2, cy - d / 2); p.lineTo(cx - w / 2, cy + d / 2); p.lineTo(cx + w / 2, cy + d / 2); p.lineTo(cx + w / 2, cy - d / 2); p.closePath();
  return p;
}

export const pip = (x, y, poly) => {
  let dentro = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
};
export const distSeg = (x, y, a, b) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L2));
  return Math.hypot(x - (a[0] + dx * t), y - (a[1] + dy * t));
};
