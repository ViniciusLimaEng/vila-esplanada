import { centroide } from './planta.js';

export const luzDia = { value: 1 };
export const luzNoite = { value: 0 };
export const luzNoturnaLocal = { value: 0 };

// Atribui a cada face as fontes do seu cômodo, isolando os outros ambientes.
export function fontesInternas(dados, roofZ, dentro) {
  const salas = dados.ambientes.filter(a => a.coberto).map(a => {
    const [x, y] = centroide(a.poligono);
    const z = Math.min(dados.cobertura.forro_z, roofZ(x, y) - 0.2) - 0.12;
    const aberturas = dados.aberturas.filter(porta => {
      if (porta.tipo !== 'janela' && porta.material !== 'blindex') return false;
      const dx = -Math.sin(porta.angulo) * 0.16, dy = Math.cos(porta.angulo) * 0.16;
      return [-1, 1].some(s => dentro(porta.centro[0] + s * dx, porta.centro[1] + s * dy, a.poligono));
    }).map(a => [...a.centro, a.peitoril + a.altura * 0.55, Math.min(1, a.largura * a.altura)]);
    const xs = a.poligono.map(p => p[0]), ys = a.poligono.map(p => p[1]);
    const faixa = dados.cobertura.forro_inclinado;
    const inclinado = faixa?.ambiente === a.nome;
    return {
      poligono: a.poligono, ponto: [x, y, z], aberturas,
      limites: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
      teto: [dados.cobertura.forro_z, inclinado ? Math.abs(faixa.y_inicio) : 0, inclinado ? faixa.inclinacao : 0],
    };
  });

  return (x, y) => salas.find(a => dentro(x, y, a.poligono));
}

export function atributosLuz(THREE, geo, fonte, verticesPorFace, deslocar = false) {
  const pos = geo.getAttribute('position'), nor = geo.getAttribute('normal');
  const plafons = new Float32Array(pos.count * 3);
  const limites = new Float32Array(pos.count * 4), tetos = new Float32Array(pos.count * 3);
  const aberturas = Array.from({ length: 4 }, () => new Float32Array(pos.count * 4));
  for (let i = 0; i < pos.count; i += verticesPorFace) {
    let x = 0, y = 0;
    for (let j = i; j < i + verticesPorFace; j++) {
      x += pos.getX(j) / verticesPorFace;
      y += pos.getY(j) / verticesPorFace;
    }
    const sala = fonte(x + (deslocar ? nor.getX(i) * 0.06 : 0), y + (deslocar ? nor.getY(i) * 0.06 : 0));
    if (!sala) continue;
    for (let j = i; j < i + verticesPorFace; j++) {
      plafons.set(sala.ponto, j * 3);
      limites.set(sala.limites, j * 4);
      tetos.set(sala.teto, j * 3);
      for (let k = 0; k < Math.min(sala.aberturas.length, aberturas.length); k++) {
        aberturas[k].set(sala.aberturas[k], j * 4);
      }
    }
  }
  geo.setAttribute('limitesComodo', new THREE.BufferAttribute(limites, 4));
  geo.setAttribute('tetoComodo', new THREE.BufferAttribute(tetos, 3));
  geo.setAttribute('pontoComodo', new THREE.BufferAttribute(plafons, 3));
  for (const [i, abertura] of aberturas.entries()) {
    geo.setAttribute('aberturaComodo' + i, new THREE.BufferAttribute(abertura, 4));
  }
}

export function iluminarAcabamento(mat, forro = false) {
  mat.customProgramCacheKey = () => forro ? 'r04-luz-forro' : 'r04-luz-parede';
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.luzDia = luzDia;
    sh.uniforms.luzNoite = luzNoite;
    sh.uniforms.luzNoturnaLocal = luzNoturnaLocal;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `
#include <common>
attribute vec3 pontoComodo, tetoComodo;
attribute vec4 limitesComodo;
attribute vec4 aberturaComodo0, aberturaComodo1, aberturaComodo2, aberturaComodo3;
varying vec3 vPontoComodo, vPosComodo, vTetoComodo;
varying vec4 vLimitesComodo;
varying vec4 vAbertura0, vAbertura1, vAbertura2, vAbertura3;`).replace('#include <begin_vertex>', `
#include <begin_vertex>
vPosComodo = position;
vPontoComodo = pontoComodo;
vTetoComodo = tetoComodo;
vLimitesComodo = limitesComodo;
vAbertura0 = aberturaComodo0;
vAbertura1 = aberturaComodo1;
vAbertura2 = aberturaComodo2;
vAbertura3 = aberturaComodo3;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `
#include <common>
uniform float luzDia, luzNoite, luzNoturnaLocal;
varying vec3 vPontoComodo, vPosComodo, vTetoComodo;
varying vec4 vLimitesComodo;
varying vec4 vAbertura0, vAbertura1, vAbertura2, vAbertura3;
float ceuAbertura(vec4 abertura) {
  vec3 d = abertura.xyz - vPosComodo;
  return abertura.w / (1.0 + 0.31 * dot(d, d));
}`).replace('#include <lights_fragment_end>', `
float neutra = dot(irradiance, vec3(0.2126, 0.7152, 0.0722));
vec3 plafon = vPontoComodo - vPosComodo;
float ceuTotal = ceuAbertura(vAbertura0) + ceuAbertura(vAbertura1) + ceuAbertura(vAbertura2) + ceuAbertura(vAbertura3);
float ceu = ${forro ? '0.55' : '0.47'} * ceuTotal / (0.75 + ceuTotal);
float ponto = ${forro ? '0.18' : '0.32'} / (1.0 + 0.6 * dot(plafon, plafon));
bool interno = vTetoComodo.x > 0.0 ${forro ? '&& cameraPosition.y < vPosComodo.z' : ''};
if (interno) {
  float luzComodo = ${forro ? '2.56 + 0.22 * ceu + ponto' : 'min(neutra, 1.55) + 0.84 + ceu + ponto'};
  float luzPlafon = ${forro ? '0.23 + 2.30 / (1.0 + 3.6 * dot(plafon.xy, plafon.xy))'
    : '0.19 + 1.90 / (1.0 + 0.95 * dot(plafon, plafon))'};
  irradiance = mix(irradiance, vec3(luzComodo), luzDia);
  vec3 noiteLegada = vec3(1.0, 0.66, 0.39) * luzPlafon;
  vec3 noiteLocal = vec3(0.67, 0.57, 0.48) * (0.14 + 0.52 * max(luzPlafon - 0.19, 0.0));
  irradiance = mix(irradiance, mix(noiteLegada, noiteLocal, luzNoturnaLocal), luzNoite);
}
#include <lights_fragment_end>
if (interno) {
  vec2 d = min(vPosComodo.xy - vLimitesComodo.xy, vLimitesComodo.zw - vPosComodo.xy);
  float teto = vTetoComodo.x - vTetoComodo.z * max(0.0, abs(vPosComodo.y) - vTetoComodo.y);
  float aresta = ${forro ? 'min(d.x, d.y)' : 'min(abs(teto - vPosComodo.z), vPosComodo.z)'};
  float contato = mix(${forro ? '0.79' : '0.88'}, 1.0, smoothstep(0.0, ${forro ? '0.44' : '0.33'}, aresta));
  reflectedLight.indirectDiffuse *= contato;
  reflectedLight.directDiffuse *= contato * (1.0 - luzNoite * mix(${forro ? '1.0' : '0.65'}, ${forro ? '0.72' : '0.15'}, luzNoturnaLocal));
}`);
  };
}

export function reflexoGranito(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.luzDia = luzDia;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float luzDia;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 difuso = totalDiffuse * vec3(0.36, 0.42, 0.19);
      vec3 reflexo = totalSpecular;
      #ifdef USE_CLEARCOAT
        reflexo = reflexo * (1.0 - material.clearcoat * Fcc)
          + (clearcoatSpecularDirect + clearcoatSpecularIndirect) * material.clearcoat;
      #endif
      float brilho = dot(reflexo, vec3(0.2126, 0.7152, 0.0722));
      vec3 polido = vec3(0.88, 0.97, 0.83) * (0.42 * brilho / (0.34 + brilho));
      #ifdef USE_ENVMAP
        // Lóbulo largo de céu sobre o verniz. A orientação acompanha o
        // raio refletido, preservando a leitura do grão e do fundo escuro.
        vec3 vista = normalize(vViewPosition);
        vec3 raio = inverseTransformDirection(reflect(-vista, nonPerturbedNormal), viewMatrix);
        vec2 desvio = vec2(raio.x / 0.10, (raio.y - 0.39) / 0.095);
        float lobo = exp(-dot(desvio, desvio));
        vec3 ceu = getIBLRadiance(vista, nonPerturbedNormal, 0.15);
        polido += (ceu / (vec3(0.4) + ceu)) * vec3(0.77, 1.0, 0.65) * (0.30 * lobo * luzDia);
      #endif
      outgoingLight = difuso + polido;
      #include <opaque_fragment>`);
  };
}
