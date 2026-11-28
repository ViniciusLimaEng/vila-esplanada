// R03: modo noite. Uma luminaria (plafon) no centro do forro de cada ambiente coberto, criada por codigo, e um numero
// fixo de pontos de luz quente que acompanham a camera (o celular nao aguenta uma luz por ambiente). De dia: tudo apagado.
import { centroide } from './planta.js';

export const LUZES_MAX = 6;        // pontos de luz acesos ao mesmo tempo
export const COR_LUZ = 0xffd2a1;   // branco quente (~2900 K)
const LUZ_FORCA = 5, LUZ_ALCANCE = 8, PLAFON_R = 0.14, PLAFON_H = 0.04;

export function criarNoite({ THREE, raiz, casas, casas3d, roofZ }) {
  const apagado = new THREE.MeshBasicMaterial({ color: 0xf7f7f7, toneMapped: false });
  const aceso = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const geo = new THREE.CylinderGeometry(PLAFON_R, PLAFON_R, PLAFON_H, 20);
  geo.rotateX(Math.PI / 2); // eixo do disco na vertical do sitio (z)
  const luminarias = [];
  for (const c of casas) {
    const casa = casas3d[c.lote], forro = casa.getObjectByName('forro') || casa;
    for (const a of c.dados.ambientes) {
      if (!a.coberto) continue;
      const [x, y] = centroide(a.poligono);
      const z = Math.min(c.dados.cobertura.forro_z, roofZ(x, y) - 0.2); // sob o forro; onde a telha e mais baixa que o forro, sob a telha
      const g = new THREE.Group();
      g.name = 'luminaria';
      g.userData = { lote: c.lote, amb: a.nome, ponto: [x, y, z] };
      const m = new THREE.Mesh(geo, apagado);
      m.name = 'plafon';
      m.position.set(x, y, z - PLAFON_H / 2);
      g.add(m);
      forro.add(g);
      luminarias.push({ g, m, casa, pos: new THREE.Vector3(x, y, z - 0.12) });
    }
  }
  const luzes = [];
  for (let i = 0; i < Math.min(LUZES_MAX, luminarias.length); i++) {
    const l = new THREE.PointLight(COR_LUZ, LUZ_FORCA, LUZ_ALCANCE, 2);
    l.name = 'luz_noite';
    l.visible = false;
    raiz.add(l);
    luzes.push(l);
  }
  let ativa = false;
  const v = new THREE.Vector3();
  /** Leva os pontos de luz para as luminarias mais proximas de `ref` (ponto em coordenadas de sitio) nas casas visiveis. */
  const seguir = (ref) => {
    if (!ativa) return;
    v.set(...ref);
    const perto = luminarias.filter((l) => l.casa.visible).sort((p, q) => p.pos.distanceToSquared(v) - q.pos.distanceToSquared(v));
    luzes.forEach((l, i) => { l.visible = i < perto.length; if (perto[i]) l.position.copy(perto[i].pos); });
  };
  const definir = (on) => {
    ativa = !!on;
    for (const l of luminarias) l.m.material = ativa ? aceso : apagado;
    if (!ativa) for (const l of luzes) l.visible = false;
  };
  const info = () => ({
    ativa, limite: luzes.length, acesas: luzes.filter((l) => l.visible && l.intensity > 0).length,
    cor: '#' + new THREE.Color(COR_LUZ).getHexString(),
    luminarias: luminarias.map((l) => ({ ...l.g.userData, acesa: l.m.material === aceso })),
    pontos: luzes.filter((l) => l.visible).map((l) => [l.position.x, l.position.y, l.position.z]),
  });
  return { definir, seguir, info };
}
