import * as THREE from 'three';

export const SELO_ILUSTRATIVO = 'ilustrativo, sem projeto';
const COBERTURA = ['cobertura', 'metalon', 'forro', 'rufo_telhado'];
const ALVENARIA = new Set(['parede', 'parede_externa', 'parede_interna', 'muro', 'mureta', 'empena', 'ceramica_parede']);
const ESQUEMAS = ['hidro', 'estrutural', 'eletrico'];

function limites(poligono) {
  const xs = poligono.map(([x]) => x);
  const ys = poligono.map(([, y]) => y);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}

function centro(poligono) {
  const { x0, x1, y0, y1 } = limites(poligono);
  return [(x0 + x1) / 2, (y0 + y1) / 2];
}

function criarEsquemas(dados, lote) {
  const grupos = Object.fromEntries(ESQUEMAS.map((nome) => {
    const grupo = new THREE.Group();
    grupo.name = `ws5_${nome}_${lote}`;
    grupo.visible = false;
    grupo.userData = { camada: nome, lote, ilustrativo: true, selo: SELO_ILUSTRATIVO };
    return [nome, grupo];
  }));
  const materiais = new Map();
  function malha(camada, tipo, geometria, cor, superficie) {
    if (!materiais.has(cor)) materiais.set(cor, new THREE.MeshBasicMaterial({ color: cor }));
    const objeto = new THREE.Mesh(geometria, materiais.get(cor));
    objeto.name = tipo;
    objeto.userData = { lote, tipo, superficie, ilustrativo: true };
    grupos[camada].add(objeto);
    return objeto;
  }

  function caixa(camada, tipo, [x, y, z], [w, d, h], cor, superficie) {
    const m = malha(camada, tipo, new THREE.BoxGeometry(w, d, h), cor, superficie);
    m.position.set(x, y, z);
  }

  function tubo(camada, tipo, pontos, raio, cor, superficie) {
    for (let i = 1; i < pontos.length; i++) {
      const a = new THREE.Vector3(...pontos[i - 1]);
      const b = new THREE.Vector3(...pontos[i]);
      const vetor = b.clone().sub(a);
      if (vetor.lengthSq() < 1e-12) continue;
      const m = malha(camada, tipo, new THREE.CylinderGeometry(raio, raio, vetor.length(), 8), cor, superficie);
      m.position.copy(a).lerp(b, 0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vetor.normalize());
    }
  }

  const paredes = dados.paredes.filter((parede) => parede.tipo === 'parede');
  if (!paredes.length) return grupos;
  const { x0, x1, y0, y1 } = limites(paredes.flatMap((parede) => parede.poligono));
  const corpoX = (x0 + x1) / 2;
  const corpoY = (y0 + y1) / 2;
  const topo = dados.cobertura.forro_z;
  const estrutura = 0xffb55b;
  const loteLim = limites(dados.lote_poly);
  const pilar = (x, y) => {
    const xa = Math.max(x - 0.33, loteLim.x0), xb = Math.min(x + 0.33, loteLim.x1);
    const ya = Math.max(y - 0.33, loteLim.y0), yb = Math.min(y + 0.33, loteLim.y1);
    caixa('estrutural', 'fundacao', [(xa + xb) / 2, (ya + yb) / 2, -0.08],
      [xb - xa, yb - ya, 0.24], estrutura, 'concreto');
    caixa('estrutural', 'pilar', [x, y, topo / 2], [0.2, 0.2, topo], estrutura, 'concreto');
  };
  for (const y of [y0 + 0.12, y1 - 0.12]) {
    for (const x of [x0 + 0.12, corpoX, x1 - 0.12]) pilar(x, y);
    caixa('estrutural', 'viga', [corpoX, y, topo - 0.14], [x1 - x0, 0.17, 0.25], estrutura, 'concreto');
  }
  for (const x of [x0 + 0.12, corpoX, x1 - 0.12]) {
    caixa('estrutural', 'viga', [x, corpoY, topo - 0.14], [0.17, y1 - y0, 0.25], estrutura, 'concreto');
  }

  const buscar = (nome) => dados.ambientes.find((a) => a.nome === nome);
  const cozinha = buscar('Cozinha/Sala');
  const banheiro = buscar('W.C.');
  const servico = buscar('A. Servico');
  const reservatorio = dados.cobertura.caixa_dagua;
  const agua = 0x32d2ff;
  const esgoto = 0x62dd8d;
  const eletrico = 0xeb9aff;
  const molhados = [cozinha, banheiro, servico].filter(Boolean);
  if (reservatorio) {
    const [x, y, z] = reservatorio.centro;
    const eixo = x + reservatorio.diametro / 2 + 0.08;
    tubo('hidro', 'barrilete', [[eixo, y, z + 0.25], [eixo, y, z - 0.12], [eixo, corpoY, z - 0.12]], 0.045, agua, 'plastico');
    for (const a of molhados) {
      const [ax, ay] = centro(a.poligono);
      tubo('hidro', 'agua_fria', [[eixo, corpoY, z - 0.12], [ax, corpoY, z - 0.12], [ax, ay, z - 0.12], [ax, ay, 0.6]], 0.026, agua, 'plastico');
    }
  }
  if (molhados.length) {
    const [gx, gy] = centro((servico || cozinha || banheiro).poligono);
    caixa('hidro', 'caixa_de_gordura', [gx, gy, 0.09], [0.43, 0.43, 0.26], esgoto, 'polietileno');
    for (const a of molhados) {
      const [ax, ay] = centro(a.poligono);
      tubo('hidro', 'esgoto', [[ax, ay, 0.48], [ax, ay, 0.12], [ax, gy, 0.12], [gx, gy, 0.12]], 0.043, esgoto, 'plastico');
    }
  }

  const [qx, qy] = cozinha ? centro(cozinha.poligono) : [corpoX, corpoY];
  const zEletroduto = topo - 0.36;
  caixa('eletrico', 'qdc', [qx, qy, 1.45], [0.28, 0.16, 0.4], eletrico, 'plastico');
  tubo('eletrico', 'eletroduto', [[qx, qy, 1.65], [qx, qy, zEletroduto]], 0.028, eletrico, 'plastico');
  for (const a of dados.ambientes.filter((ambiente) => ambiente.coberto)) {
    const [x, y] = centro(a.poligono);
    tubo('eletrico', 'eletroduto', [[qx, qy, zEletroduto], [x, qy, zEletroduto], [x, y, zEletroduto]], 0.021, eletrico, 'plastico');
    caixa('eletrico', 'ponto', [x, y, zEletroduto], [0.115, 0.115, 0.10], eletrico, 'plastico');
  }
  return grupos;
}

export function visibilidadeCobertura(estado) {
  return estado.modo === 'engenharia'
    ? Boolean(estado.camadas?.cobertura ?? estado.telhado)
    : Boolean(estado.telhado);
}

/** Grupos das casas e divisa no frame do sítio. As geometrias novas são filhas de cada casa. */
export function criarCamadas({ casas3d, dadosCasas, divisa }) {
  const visibilidadeOriginal = new Map();
  const alvenarias = new Set();
  const substituidas = new Map();
  const materialGhost = new THREE.MeshStandardMaterial({
    color: 0xb9c6cf, roughness: 0.9, transparent: true, opacity: 0.22, depthWrite: false,
  });
  const grupos = {};
  function registrar(grupo, nomes) {
    return nomes.map((nome) => grupo.getObjectByName(nome)).filter(Boolean);
  }
  function visivel(objeto, valor) {
    if (!visibilidadeOriginal.has(objeto)) visibilidadeOriginal.set(objeto, objeto.visible);
    objeto.visible = valor;
  }
  for (const casa of dadosCasas) {
    const dados = casa.dados ?? casa;
    const raiz = casas3d[dados.lote];
    raiz.traverse((m) => {
      // A fabricação de alvenaria revestida usa três materiais na mesma malha.
      if (m.isMesh && ALVENARIA.has(m.name)) alvenarias.add(m);
    });
    const esquemas = criarEsquemas(dados, dados.lote);
    raiz.add(...Object.values(esquemas));
    grupos[dados.lote] = {
      esquemas,
      cobertura: registrar(raiz, COBERTURA),
      caixa: raiz.getObjectByName('caixa'),
    };
  }
  const coberturaDivisa = divisa ? registrar(divisa, COBERTURA) : [];
  divisa?.children.filter((m) => m.isMesh).forEach((m) => alvenarias.add(m));

  function aplicarGhost(ligado) {
    if (ligado) {
      for (const m of alvenarias) {
        if (substituidas.has(m)) continue;
        substituidas.set(m, { material: m.material, castShadow: m.castShadow });
        // Preserva o uso dos índices de material da geometria com múltiplos grupos.
        m.material = Array.isArray(m.material) ? m.material.map(() => materialGhost) : materialGhost;
        m.castShadow = false;
      }
    } else {
      for (const [m, original] of substituidas) Object.assign(m, original);
      substituidas.clear();
    }
  }

  function atualizar(estado) {
    const engenharia = estado.modo === 'engenharia';
    const cobertura = visibilidadeCobertura(estado);
    aplicarGhost(engenharia);
    const hidro = engenharia && Boolean(estado.camadas?.hidro);
    for (const m of coberturaDivisa) visivel(m, cobertura);
    for (const casa of Object.values(grupos)) {
      for (const m of casa.cobertura) visivel(m, cobertura);
      if (casa.caixa) visivel(casa.caixa, cobertura || hidro);
      for (const nome of ESQUEMAS) casa.esquemas[nome].visible = engenharia && Boolean(estado.camadas?.[nome]);
    }
  }

  function descartar() {
    aplicarGhost(false);
    for (const [objeto, estavaVisivel] of visibilidadeOriginal) objeto.visible = estavaVisivel;
    visibilidadeOriginal.clear();
    const materiais = new Set();
    for (const casa of Object.values(grupos)) {
      for (const grupo of Object.values(casa.esquemas)) {
        grupo.traverse((m) => {
          if (!m.isMesh) return;
          m.geometry.dispose();
          materiais.add(m.material);
        });
        grupo.removeFromParent();
      }
    }
    for (const m of materiais) m.dispose();
    materialGhost.dispose();
  }

  return { grupos, atualizar, suspenderGhost: () => aplicarGhost(false), descartar };
}
