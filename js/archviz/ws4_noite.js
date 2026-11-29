// ARCHVIZ WS4: luminárias ilustrativas e iluminação local de 2700–3000 K, sem sombras novas.
import * as THREE from 'three';
import {
  COR_QUENTE, DURACAO_NOITE, criarTransicao, kelvinParaCor, mistura, semRaycast, normalizarCasas,
} from './ws4_comum.js';

export const KELVIN_PENDENTE = 2700, KELVIN_PLAFON = 2800, KELVIN_SPOT = 3000;
export const LUZES_GARAGEM = 1;        // por casa
export const LUZES_SEGUIDORAS = 2;     // acompanham a camera (so qualidade 'alta')
const BRILHO = 0.92;                   // fator sobre a cor quente: mantem < 250/255 (teste de saturacao do celular)
const FORCA_GARAGEM = 5.0, ALCANCE_GARAGEM = 7.5, FORCA_SEGUIDORA = 3.2, ALCANCE_SEGUIDORA = 4.2;

const etiqueta = (o, extra = {}) => { o.userData = { ...o.userData, superficie: 'plastico', ilustrativo: true, ...extra }; o.castShadow = false; o.receiveShadow = false; return semRaycast(o); };

/** Centroide por area (shoelace); cai na media simples se a area for ~0. */
function centro(poli) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < poli.length; i++) {
    const [x0, y0] = poli[i], [x1, y1] = poli[(i + 1) % poli.length], c = x0 * y1 - x1 * y0;
    a += c; cx += (x0 + x1) * c; cy += (y0 + y1) * c;
  }
  if (Math.abs(a) < 1e-9) return [poli.reduce((s, p) => s + p[0], 0) / poli.length, poli.reduce((s, p) => s + p[1], 0) / poli.length];
  return [cx / (3 * a), cy / (3 * a)];
}

/** Pontos de luz da garagem: ao longo do maior eixo, um a cada ~12 m2 de area (area vem do dado). Devolve [[x,y],...]. */
export function pontosGaragem(ambiente) {
  const xs = ambiente.poligono.map((p) => p[0]), ys = ambiente.poligono.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const n = Math.max(1, Math.round(ambiente.area / 12));
  const ao_x = (x1 - x0) >= (y1 - y0), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return Array.from({ length: n }, (_, i) => {
    const t = (i + 0.5) / n;
    return ao_x ? [mistura(x0, x1, t), cy] : [cx, mistura(y0, y1, t)];
  });
}

/** Spots nos beirais: sobre a borda mais baixa de cada agua de caimento para a testada, a cada `passo` m. */
export function pontosBeiral(dados, passo = 1.2) {
  const out = [];
  for (const ag of dados.cobertura.aguas) {
    if (ag.caimento !== 'testada') continue;
    const p = ag.poligono_3d, zmin = Math.min(...p.map((q) => q[2]));
    const baixo = p.filter((q) => Math.abs(q[2] - zmin) < 1e-6);
    if (baixo.length < 2) continue;
    const [a, b] = baixo, cx = p.reduce((s, q) => s + q[0], 0) / p.length, cy = p.reduce((s, q) => s + q[1], 0) / p.length;
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.floor(L / passo));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const x = mistura(a[0], b[0], t), y = mistura(a[1], b[1], t), dx = cx - x, dy = cy - y, dl = Math.hypot(dx, dy) || 1;
      out.push([x + (dx / dl) * 0.18, y + (dy / dl) * 0.18, zmin - 0.04]);
    }
  }
  return out;
}

/** Arandelas nos muros laterais (so emissivo): pontos [x, y, z, normal_y] na face interna do muro do fundo de lote. */
export function pontosArandelaMuro(dados, sinal) {
  const xf = Math.max(...dados.lote_poly.map((p) => p[0]));
  return [3.5, 9.5, xf - 4.5].map((x) => [x, sinal * (6 - 0.15 - 0.03), 1.9, -sinal]);
}

/**
 * `substituiNoite` false (padrao): convive com `criarNoite` de noite.js (que ja poe 1 plafon por comodo e 6 luzes seguidoras;
 * os testes antigos leem o noiteInfo dele). Aqui entram so pendentes, garagem, spots e arandelas de muro.
 * `substituiNoite` true: tambem cria plafons e 2 luzes seguidoras proprios (so se noite.js for desligado e o noiteInfo adaptado).
 */
export function criarNoiteArchviz({ raiz, casas, casas3d, roofZ = () => 99, qualidade = 'alta', relogio, substituiNoite = false } = {}) {
  const lista = normalizarCasas(casas);
  const tr = criarTransicao(0, DURACAO_NOITE, relogio);
  const apagado = { pendente: new THREE.Color(0x8d8a85), plafon: new THREE.Color(0xe9e7e2), spot: new THREE.Color(0x7c7a76), arandela: new THREE.Color(0x4a4d50) };
  const aceso = {
    pendente: kelvinParaCor(KELVIN_PENDENTE).multiplyScalar(BRILHO), plafon: kelvinParaCor(KELVIN_PLAFON).multiplyScalar(BRILHO),
    spot: kelvinParaCor(KELVIN_SPOT).multiplyScalar(BRILHO), arandela: COR_QUENTE.clone().multiplyScalar(BRILHO),
  };
  const mats = {};
  for (const k of Object.keys(apagado)) mats[k] = new THREE.MeshBasicMaterial({ color: apagado[k].clone(), toneMapped: false, fog: false });
  const geoDisco = new THREE.CylinderGeometry(0.14, 0.14, 0.04, 20).rotateX(Math.PI / 2);
  const geoCupula = new THREE.SphereGeometry(0.16, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2);   // abre para baixo
  const geoFio = new THREE.CylinderGeometry(0.006, 0.006, 1, 6).rotateX(Math.PI / 2);
  const geoSpot = new THREE.CylinderGeometry(0.05, 0.05, 0.03, 14).rotateX(Math.PI / 2);
  const geoArandela = new THREE.BoxGeometry(0.03, 0.22, 0.12);
  const matFio = new THREE.MeshBasicMaterial({ color: 0x2b2f33 });
  const fixos = [];                 // {pos: Vector3 (do ponto de luz), casa}
  const luzesGaragem = [], luzesSeguidoras = [], pendentes = [], portoes = [], arandelasFrente = [];
  const luzesMuro = [];
  const resumo = { pendentes: 0, plafons: 0, spots: 0, arandelas: 0, garagem: [] };

  const add = (pai, geo, mat, nome, pos, extra) => {
    const m = new THREE.Mesh(geo, mat);
    m.name = nome;
    m.position.set(...pos);
    etiqueta(m, extra);
    pai.add(m);
    return m;
  };

  for (const { lote, d } of lista) {
    const casa = casas3d[lote];
    if (!casa) continue;
    const forro = casa.getObjectByName('forro') || casa;
    const grupo = new THREE.Group();
    grupo.name = 'ws4_noite_' + lote;
    grupo.userData = { lote };
    forro.add(grupo);
    const ext = new THREE.Group();     // exterior: as arandelas dos muros ficam com a casa e sobrevivem ao telhado desligado
    ext.name = 'ws4_noite_ext_' + lote;
    ext.userData = { lote };
    casa.add(ext);
    const sinal = d.lote_poly.some((p) => p[1] > 0) ? 1 : -1;
    const zForro = (x, y) => Math.min(d.cobertura.forro_z, roofZ(x, y) - 0.2);

    for (const a of d.ambientes) {
      if (!a.coberto) continue;
      const garagem = /garagem/i.test(a.nome);
      const pendente = /cozinha|sala/i.test(a.nome);
      const pts = garagem || (pendente && a.area > 18) ? pontosGaragem(a) : [centro(a.poligono)];
      for (const [x, y] of pts) {
        const z = zForro(x, y);
        const ref = { lote, ambiente: a.nome };
        if (pendente) {
          const queda = 0.45;
          const fio = add(grupo, geoFio, matFio, 'ws4_pendente_fio', [x, y, z - queda / 2], ref);
          fio.scale.set(1, 1, queda);
          add(grupo, geoCupula, mats.pendente, 'ws4_pendente', [x, y, z - queda], { ...ref, fonte_k: KELVIN_PENDENTE });
          const luz = new THREE.PointLight(kelvinParaCor(KELVIN_PENDENTE), 0, 3.6, 2);
          luz.name = 'ws4_luz_pendente';
          luz.position.set(x, y, z - queda - 0.14);
          grupo.add(luz);
          pendentes.push(luz);
          resumo.pendentes++;
          if (substituiNoite) fixos.push({ pos: new THREE.Vector3(x, y, z - queda - 0.3), casa });
        } else if (substituiNoite) {
          add(grupo, geoDisco, mats.plafon, 'ws4_plafon', [x, y, z - 0.02], { ...ref, fonte_k: KELVIN_PLAFON });
          resumo.plafons++;
          if (!garagem) fixos.push({ pos: new THREE.Vector3(x, y, z - 0.4), casa });
        }
      }
      if (garagem) {
        pts.forEach(([x, y], i) => {
          if (i >= LUZES_GARAGEM) return;
          const l = new THREE.PointLight(kelvinParaCor(KELVIN_PLAFON), 0, ALCANCE_GARAGEM, 2);
          l.name = 'ws4_luz_garagem';
          l.userData = { lote, area: a.area, superficie: 'plastico' };
          l.position.set(x, y, zForro(x, y) - 0.5);
          l.castShadow = false;
          raiz.add(l);
          luzesGaragem.push(l);
        });
        resumo.garagem.push({ lote, area: a.area, pontos: pts.length });
      }
    }
    for (const [x, y, z] of pontosBeiral(d, qualidade === 'leve' ? 2.4 : 1.2)) {
      add(grupo, geoSpot, mats.spot, 'ws4_spot_beiral', [x, y, z], { lote, fonte_k: KELVIN_SPOT });
      resumo.spots++;
    }
    // Um spot direcional por frente. A fonte fica no lado da rua e ilumina a face exterior das folhas.
    const [portao, pedestre] = d.aberturas.filter(a => a.tipo === 'portao').sort((a, b) => b.largura - a.largura);
    if (portao) {
      const [x, y] = portao.centro, z = portao.altura + 0.18;
      const luz = new THREE.SpotLight(kelvinParaCor(KELVIN_SPOT), 0, 4.8, Math.PI / 3, 0.65, 2);
      luz.name = 'ws4_luz_portao';
      luz.position.set(x + 0.68, y, z);
      luz.target.position.set(x - 0.05, y, 0.95);
      ext.add(luz, luz.target);
      add(ext, geoSpot, mats.spot, 'ws4_spot_portao', [x + 0.13, y, z], { lote, fonte_k: KELVIN_SPOT });
      portoes.push(luz);

      // Luz difusa no trecho externo entre a testada e o recuo lateral.
      const borda = sinal * Math.max(...d.lote_poly.map((p) => sinal * p[1]));
      const muro = new THREE.PointLight(kelvinParaCor(KELVIN_SPOT), 0, 5.8, 2);
      muro.name = 'ws4_luz_muro';
      muro.position.set(x - 3.45, borda + sinal * 1.85, 1.55);
      ext.add(muro);
      luzesMuro.push(muro);
    }
    if (pedestre) {
      const [x, y] = pedestre.centro;
      const lado = Math.sign(y - portao.centro[1]) || sinal;
      const apoio = y + lado * (pedestre.largura / 2 + 0.14);
      const luz = new THREE.PointLight(COR_QUENTE, 0, 2.8, 2);
      luz.name = 'ws4_luz_arandela_frente';
      luz.position.set(x + 0.48, apoio, 1.77);
      ext.add(luz);
      add(ext, geoArandela, mats.arandela, 'ws4_arandela_frente', [x + 0.17, apoio, 1.77], { lote, fonte_k: KELVIN_PLAFON });
      arandelasFrente.push(luz);
      resumo.arandelas++;
    }
    for (const [x, y, z] of pontosArandelaMuro(d, sinal)) {
      add(ext, geoArandela, mats.arandela, 'ws4_arandela_muro', [x, y, z], { lote, fonte_k: 2800 });
      resumo.arandelas++;
    }
  }

  if (qualidade !== 'leve' && substituiNoite) {
    for (let i = 0; i < Math.min(LUZES_SEGUIDORAS, fixos.length); i++) {
      const l = new THREE.PointLight(kelvinParaCor(KELVIN_PLAFON), 0, ALCANCE_SEGUIDORA, 2);
      l.name = 'ws4_luz_seguidora';
      l.castShadow = false;
      raiz.add(l);
      luzesSeguidoras.push(l);
    }
  }

  let ativa = false, ref = new THREE.Vector3(1e9, 1e9, 1e9);
  const v = new THREE.Vector3();
  const aplicar = (n) => {
    for (const k of Object.keys(mats)) mats[k].color.copy(apagado[k]).lerp(aceso[k], n);
    for (const l of luzesGaragem) l.intensity = FORCA_GARAGEM * n;
    for (const l of pendentes) l.intensity = 3.2 * n;
    for (const l of portoes) l.intensity = 50 * n;
    for (const l of arandelasFrente) l.intensity = 8 * n;
    for (const l of luzesMuro) l.intensity = 10 * n;
    for (const l of luzesSeguidoras) l.intensity = FORCA_SEGUIDORA * n;
  };
  const reposicionar = () => {
    if (!luzesSeguidoras.length) return;
    const perto = fixos.filter((f) => f.casa.visible).sort((p, q) => p.pos.distanceToSquared(ref) - q.pos.distanceToSquared(ref));
    luzesSeguidoras.forEach((l, i) => { if (perto[i]) l.position.copy(perto[i].pos); });
  };

  /** Liga/desliga (a transicao de 0,8 s corre em `atualizar`). */
  function definir(on) { ativa = !!on; tr.alvo(ativa ? 1 : 0); aplicar(tr.passo().valor); }
  /** Ponto de referencia (frame do sitio) para as luzes seguidoras. */
  function seguir(p) { v.set(p[0], p[1], p[2] ?? 0); ref.copy(v); reposicionar(); }
  /** Chamar a cada quadro: avanca a transicao; devolve true enquanto anima (peca novo quadro). */
  function atualizar({ qualidade: q } = {}) {
    const { valor, animando } = tr.passo();
    aplicar(valor);
    return animando;
  }
  function info() {
    return {
      ativa, transicao: tr.valor(), duracao: DURACAO_NOITE, kelvin: [KELVIN_PENDENTE, KELVIN_PLAFON, KELVIN_SPOT],
      ...resumo, luzes: { garagem: luzesGaragem.length, seguidoras: luzesSeguidoras.length }, sombras: false,
    };
  }
  function descartar() {
    for (const l of [...luzesGaragem, ...luzesSeguidoras]) l.removeFromParent();
    for (const { lote } of lista) { for (const n of ['ws4_noite_', 'ws4_noite_ext_']) { const g = casas3d[lote] && casas3d[lote].getObjectByName(n + lote); if (g) g.removeFromParent(); } }
    for (const g of [geoDisco, geoCupula, geoFio, geoSpot, geoArandela]) g.dispose();
    for (const m of [...Object.values(mats), matFio]) m.dispose();
  }
  aplicar(0);
  return { definir, seguir, atualizar, info, descartar };
}
