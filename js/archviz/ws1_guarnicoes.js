// ARCHVIZ WS1 - guarnicoes (alisares) de portas/janelas e rodapes (regra DECISOES 6). Nada liga sozinho; o integrador chama.
// Frame do sitio (m, Z para cima). Pecas novas em Groups proprios; nada de casa3d.js e tocado.
import * as THREE from 'three';
import { construirMoveis } from '../moveis3d.js';
import { criarCtx, distSeg, marcarArvore } from './ws1_base.js';

const ALISAR_L = 0.07, ALISAR_E = 0.015, RODAPE_H = 0.07, RODAPE_E = 0.012;

// parede hospedeira: paralela ao vao, a ate `esp` de distancia perpendicular e com o vao dentro do trecho (paredes sao cortadas em cada abertura)
function hospedeira(ab) {
  return (d) => {
    const u = [Math.cos(ab.angulo), Math.sin(ab.angulo)], n = [-u[1], u[0]];
    let melhor = null, pm = 1e9;
    for (const p of d.paredes) {
      if (p.tipo !== 'parede') continue;
      const dx = p.b[0] - p.a[0], dy = p.b[1] - p.a[1], L = Math.hypot(dx, dy) || 1;
      if (Math.abs(dx * u[1] - dy * u[0]) / L > 0.02) continue;
      const perp = (ab.centro[0] - p.a[0]) * n[0] + (ab.centro[1] - p.a[1]) * n[1];
      const t0 = (p.a[0] - ab.centro[0]) * u[0] + (p.a[1] - ab.centro[1]) * u[1], t1 = (p.b[0] - ab.centro[0]) * u[0] + (p.b[1] - ab.centro[1]) * u[1];
      const fora = Math.max(Math.min(t0, t1) > 0 ? Math.min(t0, t1) : 0, Math.max(t0, t1) < 0 ? -Math.max(t0, t1) : 0);
      if (Math.abs(perp) <= p.esp + 0.01 && fora <= ab.largura / 2 + 0.1 && Math.abs(perp) < pm) { pm = Math.abs(perp); melhor = { p, perp, n }; }
    }
    return melhor;
  };
}

/** Alisares (7 x 1,5 cm) nas duas faces de cada porta e janela; portoes ficam de fora. -> Group 'guarnicoes_archviz'. */
export function criarGuarnicoes(dadosCasa, opcoes = {}) {
  const c = criarCtx(opcoes.qualidade);
  const g = new THREE.Group();
  g.name = 'guarnicoes_archviz';
  g.userData = { lote: dadosCasa.lote, ws1: true, ilustrativo: true };
  const mat = c.X.guarnicao;
  for (const ab of dadosCasa.aberturas) {
    if (ab.tipo !== 'porta' && ab.tipo !== 'janela') continue;
    const h = hospedeira(ab)(dadosCasa);
    const esp = h ? h.p.esp : 0.13;
    let cx = ab.centro[0], cy = ab.centro[1];
    if (h) { cx -= h.n[0] * h.perp; cy -= h.n[1] * h.perp; } // centro do desenho fica sobre a face: leva ao eixo da parede
    const sub = new THREE.Group();
    sub.name = `alisar_${ab.id}`;
    sub.position.set(cx, cy, 0);
    sub.rotation.z = ab.angulo;
    sub.userData = { tipo: 'guarnicao', abertura: ab.id, kind: ab.tipo };
    const z0 = ab.peitoril, z1 = ab.peitoril + ab.altura, W = ab.largura;
    for (const lado of [-1, 1]) {
      const y = lado * (esp / 2 + ALISAR_E / 2);
      for (const sx of [-1, 1]) c.rb(sub, mat, ALISAR_L, ALISAR_E, z1 - z0 + ALISAR_L * (ab.tipo === 'janela' ? 2 : 1), sx * (W / 2 + ALISAR_L / 2), y, ab.tipo === 'janela' ? z0 - ALISAR_L : 0, 0.003);
      c.rb(sub, mat, W + 2 * ALISAR_L, ALISAR_E, ALISAR_L, 0, y, z1, 0.003);
    }
    g.add(sub);
  }
  marcarArvore(g, 'madeira');
  return g;
}

/**
 * Rodapé de 7 cm nas faces internas cobertas, fora de vãos e de trechos azulejados (Decisão 6).
 */
export function criarRodapes(dadosCasa, _acabamentos, opcoes = {}) {
  const c = criarCtx(opcoes.qualidade);
  const { moveis = construirMoveis(dadosCasa, () => 0), material = c.X.rodape, vaoPassagem } = opcoes;
  const faixasCozinha = moveis.children
    .filter(o => o.userData.ambiente === 'Cozinha/Sala' && ['bancada', 'armario_baixo'].includes(o.name))
    .map(o => o.userData.bbox);
  const semRodape = new Set(['W.C.', 'A. Servico', 'Garagem']);
  const portas = dadosCasa.aberturas.filter(ab => ab.tipo === 'porta');
  if (vaoPassagem) portas.push({ centro: vaoPassagem.centro, largura: vaoPassagem.vao, angulo: Math.PI / 2 });
  const janelas = dadosCasa.aberturas.filter(ab => ab.tipo === 'janela');
  const g = new THREE.Group();
  g.name = 'rodapes';
  g.userData = { lote: dadosCasa.lote, ws1: true };
  const retas = dadosCasa.paredes.filter((p) => p.tipo === 'parede');
  const noVao = (x, y, ab) => {
    const ux = Math.cos(ab.angulo), uy = Math.sin(ab.angulo), dx = x - ab.centro[0], dy = y - ab.centro[1];
    return Math.abs(dx * ux + dy * uy) <= ab.largura / 2 + 0.01 && Math.abs(-dx * uy + dy * ux) <= 0.2;
  };
  for (const a of dadosCasa.ambientes) {
    if (!a.coberto || semRodape.has(a.nome)) continue;
    const P = a.poligono;
    let area2 = 0;
    for (let k = 0; k < P.length; k++) { const q = P[(k + 1) % P.length]; area2 += P[k][0] * q[1] - q[0] * P[k][1]; }
    for (let k = 0; k < P.length; k++) {
      const p = P[k], q = P[(k + 1) % P.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (L < 0.05) continue;
      const ux = (q[0] - p[0]) / L, uy = (q[1] - p[1]) / L, nx = area2 > 0 ? -uy : uy, ny = area2 > 0 ? ux : -ux;
      // As faixas cerâmicas da cozinha acompanham o comprimento da bancada e do armário.
      const eixo = Math.abs(nx) > Math.abs(ny) ? 1 : 0;
      const fixo = 1 - eixo;
      const faixas = a.nome === 'Cozinha/Sala' ? faixasCozinha.filter(b =>
        p[fixo] >= b[fixo] - 0.15 && p[fixo] <= b[fixo + 2] + 0.15) : [];
      const N = Math.ceil(L / 0.05);
      const cortes = Array.from({ length: N + 1 }, (_, i) => i * L / N);
      const sentido = eixo ? uy : ux;
      for (const b of faixas) {
        for (const limite of [b[eixo], b[eixo + 2]]) {
          const t = (limite - p[eixo]) / sentido;
          if (t > 0 && t < L) cortes.push(t);
        }
      }
      cortes.sort((a, b) => a - b);
      let ini = null;
      const fecha = (t1) => {
        if (ini !== null && t1 - ini >= 0.08) {
          const tm = (ini + t1) / 2, len = t1 - ini, o = RODAPE_E / 2;
          const m = c.rb(g, material, len, RODAPE_E, RODAPE_H,
            p[0] + ux * tm + nx * o, p[1] + uy * tm + ny * o, 0, 0.004);
          m.rotation.z = Math.atan2(uy, ux);
          m.name = `rodape_${a.nome}`;
          Object.assign(m.userData, { tipo: 'rodape', amb: a.nome, superficie: 'porcelanato' });
        }
        ini = null;
      };
      for (let j = 0; j < cortes.length - 1; j++) {
        const t = (cortes[j] + cortes[j + 1]) / 2;
        const x = p[0] + ux * t, y = p[1] + uy * t;
        const fx = x - nx * 0.04, fy = y - ny * 0.04;
        const apoiado = retas.some(w => distSeg(fx, fy, w.a, w.b) <= w.esp / 2 + 0.02)
          || janelas.some(ab => noVao(fx, fy, ab));
        const coord = eixo ? y : x;
        const azulejado = faixas.some(b => coord >= b[eixo] && coord <= b[eixo + 2]);
        if (apoiado && !azulejado && !portas.some(ab => noVao(x, y, ab))) ini ??= cortes[j];
        else fecha(cortes[j]);
      }
      fecha(L);
    }
  }
  marcarArvore(g, 'porcelanato');
  return g;
}

