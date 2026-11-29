import { BoxGeometry, BufferGeometry, DoubleSide, Group, Mesh, Ray, Vector3 } from 'three';
import { MeshBVH, StaticGeometryGenerator } from '../../vendor/three-mesh-bvh/three-mesh-bvh.module.js';
import { andar, entrada, obstaculos, RAIO, resolver } from '../caminhar.js';
import { dentro } from './ws6_geometria.js';

export const OLHO = 1.65;
const PASSO = 0.08;
const VEL = 1.4, GIRO = 1.7;

export function malhasDeColisao(casa, divisa) {
  return [
    ...casa.getObjectByName('paredes').children.filter((o) => o.isMesh),
    ...casa.getObjectByName('externo').children.filter((o) => o.isMesh && o.name === 'muro'),
    ...(divisa?.children.filter((o) => o.isMesh) ?? []),
  ];
}

/** Gera um BVH separado em coordenadas de sítio, sem alterar as malhas da cena. */
function criarColisao(ctx, obs) {
  const malhas = ctx.malhas ?? [];
  const temporarias = new Group();
  const paredePorEixo = new Map(ctx.dados.paredes.map((p) => [p.a, p]));
  for (const o of obs) {
    // Vidros do 3D são agrupados com as portas envidraçadas. Gere só os vãos de janela.
    if (malhas.length && o.tipo !== 'janela') continue;
    const dx = o.b[0] - o.a[0], dy = o.b[1] - o.a[1];
    const altura = paredePorEixo.get(o.a)?.altura ?? 2.8;
    const caixa = new Mesh(new BoxGeometry(Math.hypot(dx, dy), 2 * o.r, altura + 0.2), []);
    caixa.position.set((o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2, (altura - 0.2) / 2);
    caixa.rotation.z = Math.atan2(dy, dx);
    temporarias.add(caixa);
  }

  const gerar = (objetos) => {
    for (const objeto of objetos) objeto.updateWorldMatrix(true, true);
    const gerador = new StaticGeometryGenerator(objetos);
    gerador.attributes = ['position'];
    gerador.useGroups = false;
    return gerador.generate(new BufferGeometry());
  };
  const usar = temporarias.children.length ? [gerar([temporarias])] : [];
  for (const caixa of temporarias.children) caixa.geometry.dispose();
  if (malhas.length) {
    const geometria = gerar(malhas);
    if (ctx.raiz) geometria.applyMatrix4(ctx.raiz.matrixWorld.clone().invert());
    usar.push(geometria);
  }
  const arvores = usar.map((geometria) => new MeshBVH(geometria));
  const raio = new Ray(new Vector3(), new Vector3());
  return {
    bloqueia(x, y, z, dx, dy) {
      const dist = Math.hypot(dx, dy);
      if (dist < 1e-7) return false;
      const ux = dx / dist, uy = dy / dist;
      raio.direction.set(ux, uy, 0);
      for (const lateral of [0, -RAIO * 0.7, RAIO * 0.7]) {
        raio.origin.set(x - uy * lateral, y + ux * lateral, z);
        const alcance = dist + Math.sqrt(RAIO * RAIO - lateral * lateral);
        if (arvores.some((bvh) => bvh.raycastFirst(raio, DoubleSide, 0, alcance))) return true;
      }
      return false;
    },
    descartar() { for (const geometria of usar) geometria.dispose(); },
  };
}

/** Mesmo controle e callbacks de criarCaminhada. malhas e raiz são opcionais. */
export function criarCaminhadaArchviz(ctx) {
  const d = ctx.dados, obs = obstaculos(d);
  const e = entrada(d, ctx.entradaObliqua);
  const colisao = criarColisao(ctx, obs);
  let { x, y, rumo } = e;
  let inclina = 0, amb = null, nivel = 0;

  const estado = () => ({ x, y, z: nivel + OLHO, rumo, inclina, nivel, ambiente: amb?.nome ?? null });
  function avisar() {
    const atual = d.ambientes.find((a) => dentro([x, y], a.poligono));
    if (atual && atual !== amb) {
      amb = atual;
      ctx.aoAmbiente?.(atual);
    }
    nivel = ctx.nivel?.(x, y) ?? nivel;
    ctx.aoMover(estado());
  }

  function tentar(dx, dy) {
    const [nx, ny] = andar(x, y, dx, dy, obs, d.lote_poly);
    if (colisao.bloqueia(x, y, nivel + OLHO, nx - x, ny - y)) return false;
    x = nx;
    y = ny;
    nivel = ctx.nivel?.(x, y) ?? nivel;
    return true;
  }

  const api = {
    passo(dt, { frente = 0, lado = 0, giro = 0 } = {}) {
      rumo += giro * GIRO * dt;
      const intensidade = Math.hypot(frente, lado);
      if (intensidade > 1e-6) {
        const k = (VEL * dt) / Math.max(1, intensidade), c = Math.cos(rumo), s = Math.sin(rumo);
        const dx = (c * frente + s * lado) * k, dy = (s * frente - c * lado) * k;
        const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / PASSO));
        for (let i = 0; i < n; i++) {
          if (!tentar(dx / n, dy / n)) {
            tentar(dx / n, 0);
            tentar(0, dy / n);
          }
        }
      }
      avisar();
      return estado();
    },
    olhar(dRumo, dInclina) {
      rumo += dRumo;
      inclina = Math.max(-1.2, Math.min(1.2, inclina + dInclina));
      avisar();
    },
    colocar(nx, ny, nr = rumo) {
      [x, y] = resolver(nx, ny, obs);
      rumo = nr;
      avisar();
      return estado();
    },
    estado,
    obstaculos: obs,
    entrada: e,
    descartar: colisao.descartar,
  };
  avisar();
  return api;
}

