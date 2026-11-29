import * as THREE from 'three';

const CINZA = 'dot(amostra, vec3(0.2126, 0.7152, 0.0722)) * uGanho';

const VARIACAO_TELHA = `
    // 19 colunas e 11 fiadas. A fase segue a junta do atlas.
    vec2 gradeTelha = vMapUv * vec2(19.0, 11.0) - vec2(0.0, 0.635);
    vec2 peca = floor(gradeTelha);
    vec3 h = fract((peca.xyx + vec3(59.0, 137.0, 83.0)) * 0.1031);
    h += dot(h, h.yzx + 33.33);
    float tomTelha = fract((h.x + h.y) * h.z) - 0.5;
    vec2 pegadaTelha = fwidth(gradeTelha);
    float nitidezTelha = 1.0 - smoothstep(0.18, 0.75, max(pegadaTelha.x, pegadaTelha.y));
    diffuseColor.rgb *= 1.0 + 0.38 * tomTelha * nitidezTelha;`;

const TINGIMENTO_MDF = `
    float horizontal = smoothstep(0.15, 0.9, abs(inverseTransformDirection(normal, viewMatrix).y));
    outgoingLight *= mix(vec3(0.90, 0.82, 0.68), vec3(0.78, 0.65, 0.48), horizontal);
    #include <opaque_fragment>`;

function shaderRejunte(junta) {
  const grade = junta.pecas.toFixed(1);
  const placasFonte = junta.placas_fonte.toFixed(1);
  const margem = junta.margem_fonte.toFixed(4);
  const esp = junta.espessura.toFixed(4);
  return `
vec2 uvRejunte(vec2 uv) {
  // Reamostra o interior de uma placa do atlas, sem herdar sua grade de juntas.
  vec2 p = uv * ${grade};
  vec2 placa = mod(floor(p) + vec2(2.0, 3.0), ${placasFonte});
  vec2 dentro = clamp((fract(p) - ${esp}) / (1.0 - 2.0 * ${esp}), 0.0, 1.0);
  return (placa + mix(vec2(${margem}), vec2(1.0 - ${margem}), dentro)) / ${placasFonte};
}
float pesoRejunte(vec2 uv) {
  vec2 p = uv * ${grade};
  vec2 d = abs(fract(p + 0.5) - 0.5);
  vec2 aa = clamp(fwidth(p) * 0.5, vec2(0.0001), vec2(${esp}));
  vec2 borda = smoothstep(vec2(${esp}) - aa, vec2(${esp}) + aa, d);
  return 1.0 - min(borda.x, borda.y);
}`;
}

export function shaderAcabamento(fragmento, rec) {
  const junta = rec.rejunte;
  const cinza = rec.tingimento || rec.telha || junta;
  const uv = junta ? 'uvRejunte(vMapUv)' : 'vMapUv';
  const misturaJunta = junta ? `cinza = mix(cinza, ${junta.tom.toFixed(3)}, pesoRejunte(vMapUv));` : '';
  let shader = fragmento
    .replace('#include <common>', `#include <common>
uniform float uGanho;
uniform float uContraste;
uniform vec4 uRemap;
${junta ? shaderRejunte(junta) : ''}`)
    .replace('#include <map_fragment>', `
#ifdef USE_MAP
    vec3 amostra = texture2D(map, ${uv}).rgb;
    ${cinza ? `float cinza = ${CINZA};
    ${misturaJunta}
    diffuseColor.rgb *= mix(1.0, cinza, ${rec.tingimento ? rec.contraste.toFixed(2) : 'uContraste'});`
    : 'diffuseColor.rgb *= clamp(1.0 + (amostra * uGanho - 1.0) * uContraste, 0.0, 2.0);'}
    ${rec.telha ? VARIACAO_TELHA : ''}
#endif`);

  if (junta) {
    const normal = THREE.ShaderChunk.normal_fragment_maps
      .replaceAll('vNormalMapUv', 'uvRejunte(vNormalMapUv)')
      .replace('mapN.xy *= normalScale;', 'mapN.xy *= normalScale * (1.0 - 0.85 * pesoRejunte(vNormalMapUv));');
    shader = shader.replace('#include <normal_fragment_maps>', normal);
  }
  const rugosidade = junta
    ? THREE.ShaderChunk.roughnessmap_fragment.replaceAll('vRoughnessMapUv', 'uvRejunte(vRoughnessMapUv)')
    : '#include <roughnessmap_fragment>';
  shader = shader.replace('#include <roughnessmap_fragment>', `${rugosidade}
#ifdef USE_ROUGHNESSMAP
    ${rec.telha ? 'roughnessFactor = mix(0.93, 1.0, roughnessFactor);' :
    'if (uRemap.y > uRemap.x) roughnessFactor = mix(uRemap.z, uRemap.w, clamp((texelRoughness.g - uRemap.x) / (uRemap.y - uRemap.x), 0.0, 1.0));'}
#endif`);
  if (rec.ao_da_rugosidade) {
    const ao = THREE.ShaderChunk.aomap_fragment.replace(
      'texture2D( aoMap, vAoMapUv ).r', '1.0 - smoothstep(0.03, 0.25, texture2D(aoMap, vAoMapUv).g)');
    shader = shader.replace('#include <aomap_fragment>', ao);
  }
  if (rec.tingimento) shader = shader.replace('#include <opaque_fragment>', TINGIMENTO_MDF);
  return shader;
}
