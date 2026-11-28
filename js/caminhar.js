// R03 27/11: caminhar por dentro da casa (primeira pessoa). Colisao em planta, a partir do dado: paredes, muros e muretas do
// JSON (capsula com a espessura da parede), vaos de janela (fechados pelo peitoril) e as divisas do lote (muros e portoes
// fechados). Os vaos de porta e os vaos abertos por decisao sao as falhas entre as paredes do dado: ficam livres.
// Sem dependencias: so matematica em coordenadas de sitio (x rua, y divisa, z para cima).
export const OLHO = 1.6;       // altura do olho acima do piso do ambiente
export const RAIO = 0.2;       // raio do corpo (passa em porta de 0,80 m)
const PASSO = 0.08;            // avanco maximo por subpasso (menor que raio + meia parede: nao atravessa)
const VEL = 1.4, GIRO = 1.7;   // m/s e rad/s
const ESP_VAO = 0.13;

function dentro(x, y, q) {
  let d = false;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
    if ((q[i][1] > y) !== (q[j][1] > y) && x < ((q[j][0] - q[i][0]) * (y - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0]) d = !d;
  }
  return d;
}

/** Obstaculos da casa: [{a, b, r, tipo}] (segmento a-b engrossado de r). */
export function obstaculos(d) {
  const obs = [];
  for (const p of d.paredes) obs.push({ a: p.a, b: p.b, r: p.esp / 2, tipo: p.tipo });
  for (const ab of d.aberturas) {
    if (ab.tipo !== 'janela') continue;
    const ux = Math.cos(ab.angulo) * ab.largura / 2, uy = Math.sin(ab.angulo) * ab.largura / 2;
    obs.push({ a: [ab.centro[0] - ux, ab.centro[1] - uy], b: [ab.centro[0] + ux, ab.centro[1] + uy], r: ESP_VAO / 2, tipo: 'janela' });
  }
  const L = d.lote_poly;
  for (let i = 0; i < L.length; i++) obs.push({ a: L[i], b: L[(i + 1) % L.length], r: 0.075, tipo: 'divisa' });
  return obs;
}

/** Empurra o ponto para fora de todo obstaculo (circulo de raio RAIO contra capsulas). */
export function resolver(x, y, obs, raio = RAIO) {
  for (let volta = 0; volta < 4; volta++) {
    let mexeu = false;
    for (const o of obs) {
      const dx = o.b[0] - o.a[0], dy = o.b[1] - o.a[1], L2 = dx * dx + dy * dy || 1e-9;
      const t = Math.max(0, Math.min(1, ((x - o.a[0]) * dx + (y - o.a[1]) * dy) / L2));
      const px = o.a[0] + dx * t, py = o.a[1] + dy * t;
      let ex = x - px, ey = y - py, dist = Math.hypot(ex, ey);
      const min = raio + o.r;
      if (dist >= min) continue;
      if (dist < 1e-6) { ex = -dy; ey = dx; dist = Math.hypot(ex, ey) || 1; } // em cima do eixo: sai pela normal
      x = px + (ex / dist) * min;
      y = py + (ey / dist) * min;
      mexeu = true;
    }
    if (!mexeu) break;
  }
  return [x, y];
}

/** Anda de (x,y) o deslocamento (dx,dy) deslizando nos obstaculos; nunca sai do poligono do lote. */
export function andar(x, y, dx, dy, obs, lote) {
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / PASSO));
  for (let k = 0; k < n; k++) {
    const [nx, ny] = resolver(x + dx / n, y + dy / n, obs);
    if (lote && !dentro(nx, ny, lote)) break;
    x = nx; y = ny;
  }
  return [x, y];
}

/** Parte da garagem, mirando o centro da porta da frente. */
export function entrada(d, entradaObliqua = false) {
  const portas = d.aberturas.filter((a) => a.tipo === 'porta');
  const xf = Math.max(...d.lote_poly.map((p) => p[0]));
  const p = portas.sort((m, n) => (xf - m.centro[0]) - (xf - n.centro[0]))[0];
  const nx = -Math.sin(p.angulo), ny = Math.cos(p.angulo);
  const s = nx >= 0 ? 1 : -1; // lado da rua
  // Na Casa 2, o olhar segue pela abertura em diagonal, para além da parede da divisa.
  const recuo = entradaObliqua ? 0.8 : 1.1;
  const lateral = entradaObliqua ? -0.34 * Math.sign(p.centro[1]) : 0;
  const [x, y] = resolver(p.centro[0] + s * nx * recuo, p.centro[1] + s * ny * recuo + lateral, obstaculos(d));
  return { x, y, rumo: Math.atan2(p.centro[1] - y, p.centro[0] - x), porta: p };
}

/**
 * ctx: { dados (JSON da casa), nivel(x, y) -> nivel do piso do 3D naquele ponto (ou null), aoMover({x, y, z, rumo, inclina}), aoAmbiente(ambiente) }
 * Devolve o controle: passo(dt, {frente, lado, giro}), olhar(dRumo, dInclina), colocar(x, y, rumo), estado().
 */
export function criarCaminhada(ctx) {
  const d = ctx.dados, obs = obstaculos(d);
  const e = entrada(d, ctx.entradaObliqua);
  let x = e.x, y = e.y, rumo = e.rumo, inclina = 0, amb = null, nivel = 0;
  const localizar = () => {
    const a = d.ambientes.find((q) => dentro(x, y, q.poligono));
    if (a && a !== amb) { amb = a; ctx.aoAmbiente && ctx.aoAmbiente(a); }
    const n = ctx.nivel ? ctx.nivel(x, y) : null;
    if (n != null) nivel = n; // na espessura da parede (soleira) fica o nivel do ultimo ambiente
  };
  const avisar = () => { localizar(); ctx.aoMover({ x, y, z: nivel + OLHO, rumo, inclina }); };
  const api = {
    passo(dt, { frente = 0, lado = 0, giro = 0 } = {}) {
      rumo += giro * GIRO * dt;
      const n = Math.hypot(frente, lado);
      if (n > 1e-6) {
        const k = (VEL * dt) / Math.max(1, n), c = Math.cos(rumo), s = Math.sin(rumo);
        // frente = direcao do olhar; lado positivo = direita de quem olha
        [x, y] = andar(x, y, (c * frente + s * lado) * k, (s * frente - c * lado) * k, obs, d.lote_poly);
      }
      avisar();
      return api.estado();
    },
    olhar(dRumo, dInclina) {
      rumo += dRumo;
      inclina = Math.max(-1.2, Math.min(1.2, inclina + dInclina));
      avisar();
    },
    colocar(nx, ny, nr = rumo) { [x, y] = resolver(nx, ny, obs); rumo = nr; avisar(); return api.estado(); },
    estado: () => ({ x, y, z: nivel + OLHO, rumo, inclina, nivel, ambiente: amb ? amb.nome : null }),
    obstaculos: obs,
    entrada: e,
  };
  avisar();
  return api;
}
