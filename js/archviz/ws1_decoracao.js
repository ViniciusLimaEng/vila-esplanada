// ARCHVIZ WS1 - set dressing: tapetes, cortinas leves, quadros, plantas. Contêiner proprio, fora dos filhos de `moveis`.
// criarDecoracao(dadosCasa, {moveis: Group de criarMoveisArchviz, qualidade}) -> Group. Tudo "ilustrativo".
import * as THREE from 'three';
import { criarCtx, distSeg, pip, marcarArvore } from './ws1_base.js';

const rot = (x, y, a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];

export function criarDecoracao(dadosCasa, opcoes = {}) {
  const c = criarCtx(opcoes.qualidade), { M, X } = c;
  const g = new THREE.Group();
  g.name = 'decoracao_archviz';
  g.userData = { lote: dadosCasa.lote, ws1: true, ilustrativo: true };
  const amb = dadosCasa.ambientes.filter((a) => a.coberto);
  const ambDe = (x, y) => amb.find((a) => pip(x, y, a.poligono));
  const pecas = (opcoes.moveis ? opcoes.moveis.children : []).filter((o) => o.userData && o.userData.bbox);
  const paredes = dadosCasa.paredes.filter((p) => p.tipo === 'parede');
  const portas = dadosCasa.aberturas.filter((a) => a.tipo !== 'janela');
  const livre = (x, y, m = 0.12) => !pecas.some((o) => { const b = o.userData.bbox; return x > b[0] - m && x < b[2] + m && y > b[1] - m && y < b[3] + m; });
  const folgaPorta = (x, y) => !portas.some((a) => Math.hypot(x - a.centro[0], y - a.centro[1]) < a.largura / 2 + 0.7);
  const dim = (o) => { const b = o.userData.bbox, w = b[2] - b[0], h = b[3] - b[1]; return Math.abs(Math.sin(o.rotation.z)) > 0.5 ? [h, w] : [w, h]; };
  const noLocal = (o, lx, ly) => { const [dx, dy] = rot(lx, ly, o.rotation.z); return [o.position.x + dx, o.position.y + dy]; };

  const naParede = (o, D) => { // ponto na face da parede atras da peca (local -y)
    for (let s = 0; s <= 40; s++) {
      const [x, y] = noLocal(o, 0, -D / 2 - 0.02 - s * 0.01);
      if (paredes.some((w) => distSeg(x, y, w.a, w.b) <= w.esp / 2 + 0.006)) return [x, y];
    }
    return null;
  };

  // tapetes: a frente do sofa e ao pe da cama, se couberem no ambiente e sem cruzar porta
  for (const o of pecas) {
    const t = o.userData.tipo;
    if (t !== 'sofa' && t !== 'cama') continue;
    const [W, D] = dim(o);
    const w = t === 'sofa' ? Math.min(W * 0.9, 2.2) : W + 0.5, d = t === 'sofa' ? 1.4 : 1.1, ly = D / 2 + d / 2 - 0.1;
    const cs = [[-w / 2, ly - d / 2], [w / 2, ly - d / 2], [-w / 2, ly + d / 2], [w / 2, ly + d / 2]].map(([a, b]) => noLocal(o, a, b));
    const A = ambDe(...noLocal(o, 0, ly));
    if (!A || !cs.every(([x, y]) => pip(x, y, A.poligono)) || !cs.every(([x, y]) => paredes.every((p) => distSeg(x, y, p.a, p.b) > p.esp / 2 + 0.05))) continue;
    if (portas.some((a) => cs.some(([x, y]) => Math.hypot(x - a.centro[0], y - a.centro[1]) < a.largura / 2 + 0.2))) continue;
    const [px, py] = noLocal(o, 0, ly);
    const m = c.rb(g, t === 'sofa' ? X.tapete_sala : X.tapete_quarto, w, d, 0.012, px, py, 0, 0.004);
    m.rotation.z = o.rotation.z; m.userData.apoio = false; m.name = 'tapete';
  }

  // cortinas: janelas de Quarto/Sala, no lado de dentro, com trilho
  for (const ab of dadosCasa.aberturas) {
    if (ab.tipo !== 'janela' || ab.altura < 0.8) continue;
    const u = [Math.cos(ab.angulo), Math.sin(ab.angulo)], n = [-u[1], u[0]];
    const lado = ambDe(ab.centro[0] + n[0] * 0.5, ab.centro[1] + n[1] * 0.5) ? 1 : ambDe(ab.centro[0] - n[0] * 0.5, ab.centro[1] - n[1] * 0.5) ? -1 : 0;
    if (!lado) continue;
    const A = ambDe(ab.centro[0] + lado * n[0] * 0.5, ab.centro[1] + lado * n[1] * 0.5);
    if (!/^(Quarto|Cozinha)/.test(A.nome)) continue;
    const W = ab.largura + 0.5, H = 2.35, seg = c.leve ? 12 : 40;
    const sub = new THREE.Group();
    sub.name = 'cortina';
    // face interna da parede: eixo da hospedeira + esp/2 pelo lado de dentro (centro do desenho ja fica sobre a face)
    sub.position.set(ab.centro[0] + lado * n[0] * 0.1, ab.centro[1] + lado * n[1] * 0.1, 0);
    sub.rotation.z = ab.angulo;
    const larguraFolha = Math.min(0.36, ab.largura * 0.25);
    const geo = new THREE.PlaneGeometry(larguraFolha, H, seg, 1);
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      pos.setZ(i, 0.025 * Math.sin(pos.getX(i) / larguraFolha * Math.PI * 8));
    }
    geo.rotateX(Math.PI / 2);
    geo.computeVertexNormals();
    for (const ladoFolha of [-1, 1]) {
      const m = new THREE.Mesh(geo, X.cortina);
      m.position.set(ladoFolha * (W - larguraFolha) / 2, 0, 0.1 + H / 2);
      m.userData.superficie = 'tecido';
      sub.add(m);
    }
    c.rb(sub, X.trilho, W + 0.1, 0.02, 0.02, 0, 0, 2.47, 0.005);
    sub.userData = { tipo: 'cortina', abertura: ab.id };
    g.add(sub);
  }

  // quadros: parede atras do sofa e da cabeceira, longe de vaos
  const tel = [X.arte_a, X.arte_b, X.arte_c];
  let k = 0;
  for (const o of pecas) {
    const t = o.userData.tipo;
    if (t !== 'sofa' && t !== 'cama') continue;
    const [W, D] = dim(o);
    const achou = naParede(o, D);
    if (!achou || !folgaPorta(...achou)) continue;
    const [x, y] = achou, w = t === 'sofa' ? 0.9 : 0.7, h = t === 'sofa' ? 0.6 : 0.5, z0 = t === 'sofa' ? 1.2 : 1.45;
    const sub = new THREE.Group();
    sub.name = 'quadro'; sub.position.set(x, y, 0); sub.rotation.z = o.rotation.z; sub.userData = { tipo: 'quadro', ilustrativo: true };
    c.rb(sub, k % 2 ? X.moldura_preta : X.moldura_madeira, w, 0.025, h, 0, 0.0125, z0, 0.006);
    c.rb(sub, X.arte_c, w - 0.1, 0.004, h - 0.1, 0, 0.027, z0 + 0.05, 0).userData.superficie = 'plastico';
    c.rb(sub, tel[k % 3], (w - 0.1) * 0.55, 0.004, (h - 0.1) * 0.6, 0, 0.0305, z0 + 0.05 + (h - 0.1) * 0.2, 0);
    c.rb(sub, tel[(k + 1) % 3], (w - 0.1) * 0.3, 0.004, (h - 0.1) * 0.35, (w - 0.1) * 0.22, 0.0305, z0 + 0.05 + (h - 0.1) * 0.1, 0);
    k++;
    g.add(sub);
  }

  // W.C.: espelho e toalha na parede atras do lavatorio (fora do grupo da peca: a louca nao leva material de vidro/tecido)
  for (const o of pecas) {
    if (o.userData.tipo !== 'lavatorio') continue;
    const [W, D] = dim(o), p = naParede(o, D);
    if (!p) continue;
    const sub = new THREE.Group(); sub.name = 'espelho_wc'; sub.position.set(p[0], p[1], 0); sub.rotation.z = o.rotation.z; sub.userData = { tipo: 'espelho', ilustrativo: true };
    const material = X.espelho.clone();
    material.color.set(0xf1f4f5);
    material.envMap = opcoes.ambiente?.env ?? null;
    // O HDR exterior serve apenas como brilho residual no espelho interno.
    material.envMapIntensity = 0.16;
    material.metalness = 0.28;
    material.roughness = 0.23;
    c.rb(sub, X.moldura_preta, 0.50, 0.012, 0.70, 0, 0.012, 1.12, 0.003);
    const face = c.rb(sub, material, 0.482, 0.003, 0.682, 0, 0.019, 1.129, 0);
    face.name = 'reflexo_espelho';
    face.userData.superficie = 'vidro';
    face.userData.varianteSuperficie = 'opaco';
    c.rb(sub, X.toalha2, 0.28, 0.02, 0.4, Math.min(W * 0.8, 0.6) / 2 + 0.2, 0.012, 1.0, 0.008);
    g.add(sub);
  }

  // plantas: um vaso por Quarto/Sala perto de uma janela, em ponto livre
  const folhas = (grp, x, y, z0, alt, seed) => {
    const n = c.leve ? 5 : 9;
    const hastes = new THREE.Group();
    hastes.name = 'hastes';
    grp.add(hastes);
    const base = new THREE.Vector3(x, y, z0 - 0.02);
    const eixo = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + seed, r = 0.05 + 0.04 * ((i * 7 + seed * 3) % 3);
      const geo = new THREE.SphereGeometry(1, c.leve ? 6 : 10, c.leve ? 4 : 8);
      const m = c.colocar(grp, geo, i % 2 ? X.folha : X.folha2, x + Math.cos(a) * r, y + Math.sin(a) * r, z0 + alt * (0.55 + 0.4 * ((i * 5) % n) / n));
      m.scale.set(0.07, 0.07, alt * 0.28); m.rotation.set(Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0);
      const ponta = m.position.clone();
      ponta.z -= alt * 0.12;
      const direcao = ponta.clone().sub(base);
      const meio = base.clone().lerp(ponta, 0.5);
      const haste = c.colocar(hastes, new THREE.CylinderGeometry(0.005, 0.009, direcao.length(), 7),
        X.folha, meio.x, meio.y, meio.z);
      haste.quaternion.setFromUnitVectors(eixo, direcao.normalize());
    }
  };
  for (const A of amb) {
    if (!/^(Quarto|Cozinha)/.test(A.nome)) continue;
    const jan = dadosCasa.aberturas.filter((a) => a.tipo === 'janela' && ambDe(a.centro[0] + Math.sin(-a.angulo) * -0.5, a.centro[1] + Math.cos(a.angulo) * 0.5) === A || a.tipo === 'janela' && ambDe(a.centro[0] + Math.sin(-a.angulo) * 0.5, a.centro[1] - Math.cos(a.angulo) * 0.5) === A);
    let feito = false;
    for (const ab of jan) {
      const u = [Math.cos(ab.angulo), Math.sin(ab.angulo)], n = [-u[1], u[0]];
      for (const sl of [1, -1]) for (const su of [1, -1]) {
        if (feito) break;
        const x = ab.centro[0] + sl * n[0] * 0.35 + su * u[0] * (ab.largura / 2 + 0.45), y = ab.centro[1] + sl * n[1] * 0.35 + su * u[1] * (ab.largura / 2 + 0.45);
        if (pip(x, y, A.poligono) && livre(x, y, 0.2) && folgaPorta(x, y) && paredes.every((p) => distSeg(x, y, p.a, p.b) > p.esp / 2 + 0.2)) {
          const sub = new THREE.Group(); sub.name = 'planta'; sub.userData = { tipo: 'planta', ilustrativo: true };
          c.torno(sub, X.vaso_ceramica, [[0, 0], [0.09, 0], [0.13, 0.12], [0.16, 0.3], [0.15, 0.34], [0.135, 0.34], [0.135, 0.3], [0.1, 0.3], [0, 0.29]], x, y, 0, 1, 1, 28, true);
          c.torno(sub, X.terra, [[0, 0], [0.13, 0], [0.13, 0.005], [0, 0.005]], x, y, 0.3);
          folhas(sub, x, y, 0.32, 0.7, A.nome.length);
          g.add(sub); feito = true;
        }
      }
    }
  }
  marcarArvore(g, 'tecido');
  return g;
}
