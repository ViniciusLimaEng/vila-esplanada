import { centroide } from './planta.js';

export const luzDia = { value: 1 };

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
    return { poligono: a.poligono, ponto: [x, y, z], aberturas };
  });

  return (x, y) => salas.find(a => dentro(x, y, a.poligono));
}

export function atributosLuz(THREE, geo, fonte, verticesPorFace, deslocar = false) {
  const pos = geo.getAttribute('position'), nor = geo.getAttribute('normal');
  const plafons = new Float32Array(pos.count * 3);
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
      for (let k = 0; k < Math.min(sala.aberturas.length, aberturas.length); k++) {
        aberturas[k].set(sala.aberturas[k], j * 4);
      }
    }
  }
  geo.setAttribute('pontoComodo', new THREE.BufferAttribute(plafons, 3));
  for (const [i, abertura] of aberturas.entries()) {
    geo.setAttribute('aberturaComodo' + i, new THREE.BufferAttribute(abertura, 4));
  }
}

export function iluminarAcabamento(mat, forro = false) {
  mat.customProgramCacheKey = () => forro ? 'r04-luz-forro' : 'r04-luz-parede';
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.luzDia = luzDia;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `
#include <common>
attribute vec3 pontoComodo;
attribute vec4 aberturaComodo0, aberturaComodo1, aberturaComodo2, aberturaComodo3;
varying vec3 vPontoComodo, vPosComodo;
varying vec4 vAbertura0, vAbertura1, vAbertura2, vAbertura3;`).replace('#include <begin_vertex>', `
#include <begin_vertex>
vPosComodo = position;
vPontoComodo = pontoComodo;
vAbertura0 = aberturaComodo0;
vAbertura1 = aberturaComodo1;
vAbertura2 = aberturaComodo2;
vAbertura3 = aberturaComodo3;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `
#include <common>
uniform float luzDia;
varying vec3 vPontoComodo, vPosComodo;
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
float luzComodo = ${forro ? `
  cameraPosition.y < vPosComodo.z
    ? clamp(2.23 + 0.20 * neutra + ceu + ponto, 2.40, 2.70)
    : neutra` : 'min(neutra, 1.65) + 0.84 + ceu + ponto'};
irradiance = mix(irradiance, vec3(luzComodo), luzDia);
#include <lights_fragment_end>`);
  };
}
