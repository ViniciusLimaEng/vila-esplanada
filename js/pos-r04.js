const LIMITE_MS = 33;
const DURACAO_MS = 2000;

export function vigiarQuadros() {
  let anterior, acima, soma = 0;
  const janela = [];
  function reiniciar() {
    anterior = acima = undefined;
    janela.length = 0;
    soma = 0;
  }
  return {
    media: 0,
    reiniciar,
    amostrar(t) {
      const dt = t - anterior;
      anterior = t;
      if (!(dt > 0)) return false;
      janela.push({ t, dt });
      soma += dt;
      while (janela.length > 1 && t - janela[0].t >= 250) soma -= janela.shift().dt;
      this.media = soma / janela.length;
      if (this.media <= LIMITE_MS) { acima = undefined; return false; }
      acima ??= t;
      return t - acima >= DURACAO_MS;
    },
  };
}

const VERTICE = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const OCLUSAO = `
varying vec2 vUv;
uniform sampler2D profundidade;
uniform mat4 projecao, inversa;
uniform vec2 texel;

vec3 reconstruir(vec2 uv) {
  float z = texture2D(profundidade, uv).x;
  vec4 p = inversa * vec4(uv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}

float contato() {
  vec3 p = reconstruir(vUv);
  // Nos contornos, escolhe a derivada do lado que pertence à mesma superfície.
  vec3 direita = reconstruir(vUv + vec2(texel.x, 0.0)) - p;
  vec3 esquerda = p - reconstruir(vUv - vec2(texel.x, 0.0));
  vec3 cima = reconstruir(vUv + vec2(0.0, texel.y)) - p;
  vec3 baixo = p - reconstruir(vUv - vec2(0.0, texel.y));
  vec3 dx = abs(direita.z) < abs(esquerda.z) ? direita : esquerda;
  vec3 dy = abs(cima.z) < abs(baixo.z) ? cima : baixo;
  vec3 normal = normalize(cross(dx, dy));
  float raio = 0.27;
  vec2 alcance = 0.5 * raio * vec2(projecao[0][0], projecao[1][1]) / max(0.25, -p.z);
  float oclusao = 0.0;
  float fase = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  for (int i = 0; i < 24; ++i) {
    float angulo = float(i) * 2.399963 + fase * 6.283185;
    vec2 direcao = vec2(cos(angulo), sin(angulo));
    float passo = sqrt((float(i) + 0.4 + 0.6 * fase) / 24.0);
    vec3 d = reconstruir(clamp(vUv + direcao * alcance * passo, texel, 1.0 - texel)) - p;
    float distancia = length(d);
    oclusao += max(0.0, dot(normal, d) - 0.012) / max(0.035, distancia)
      * (1.0 - smoothstep(0.04, raio, distancia));
  }
  return 1.0 - min(0.29, oclusao * 0.18);
}

void main() {
  float fator = texture2D(profundidade, vUv).x < 0.99995 ? contato() : 1.0;
  gl_FragColor = vec4(fator, fator, fator, 1.0);
}`;

const COMPOSICAO = `
varying vec2 vUv;
uniform sampler2D imagem, profundidade, oclusao;
uniform mat4 inversa;
uniform vec2 texel;
uniform bool aoLocal;

float distancia(vec2 uv) {
  vec4 p = inversa * vec4(0.0, 0.0, texture2D(profundidade, uv).x * 2.0 - 1.0, 1.0);
  return -p.z / p.w;
}

float contatoSuave() {
  float z = distancia(vUv);
  float soma = 2.0 * texture2D(oclusao, vUv).r;
  float peso = 2.0;
  for (int i = 0; i < 12; ++i) {
    float angulo = float(i) * 2.399963;
    float raio = 1.6 + 0.45 * float(i);
    vec2 deslocamento = vec2(cos(angulo), sin(angulo)) * texel * raio;
    vec2 uv = clamp(vUv + deslocamento, texel * 0.5, 1.0 - texel * 0.5);
    float p = 1.0 - smoothstep(0.025, max(0.15, z * 0.045), abs(distancia(uv) - z));
    soma += p * texture2D(oclusao, uv).r;
    peso += p;
  }
  return soma / peso;
}

vec3 brilho(vec2 uv) { return max(texture2D(imagem, uv).rgb - 1.7, vec3(0.0)); }

void main() {
  vec3 cor = texture2D(imagem, vUv).rgb;
  if (aoLocal && texture2D(profundidade, vUv).x < 0.99995) cor *= contatoSuave();
  vec2 blur = texel * 3.0;
  cor += 0.008 * (brilho(vUv + blur) + brilho(vUv - blur) +
    brilho(vUv + vec2(blur.x, -blur.y)) + brilho(vUv + vec2(-blur.x, blur.y)));
  cor = min(cor, vec3(0.8)) + 0.2 * (1.0 - exp(-max(cor - 0.8, 0.0) / 0.2));
  gl_FragColor = vec4(cor, 1.0);
  #include <colorspace_fragment>
}`;

export async function carregarSAO() {
  try {
    const { SAOPass } = await import('three/addons/postprocessing/SAOPass.js');
    return SAOPass || null;
  } catch {
    return null;
  }
}

export function criarPos(THREE, renderer, scene, camera, SAOPass) {
  const principal = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
    samples: renderer.capabilities.isWebGL2 ? 2 : 0,
  });
  const sao = SAOPass ? new SAOPass(scene, camera, new THREE.Vector2(1, 1)) : null;
  if (sao) {
    // O depth/normal do r160 é produzido com material de substituição.
    // Forros e paredes usam duas faces no passe de cor.
    sao.normalMaterial.side = THREE.DoubleSide;
    Object.assign(sao.params, { saoIntensity: 0.035, saoBias: 0.5, saoScale: 12, saoKernelRadius: 18 });
  }
  const alvoAO = !sao ? new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false }) : null;
  const texel = { value: new THREE.Vector2() };
  const profundidade = { value: principal.depthTexture };
  const inversa = { value: camera.projectionMatrixInverse };
  const materialAO = alvoAO && new THREE.ShaderMaterial({
    uniforms: { profundidade, inversa, texel, projecao: { value: camera.projectionMatrix } },
    vertexShader: VERTICE, fragmentShader: OCLUSAO, depthTest: false, depthWrite: false,
  });
  const material = new THREE.ShaderMaterial({
    uniforms: {
      imagem: { value: principal.texture },
      profundidade, inversa, texel,
      oclusao: { value: alvoAO?.texture ?? null },
      aoLocal: { value: !sao },
    },
    vertexShader: VERTICE, fragmentShader: COMPOSICAO, depthTest: false, depthWrite: false,
  });
  const geo = new THREE.PlaneGeometry(2, 2), quad = new THREE.Mesh(geo, material);
  quad.frustumCulled = false;
  const tela = new THREE.Scene(), orto = new THREE.Camera();
  tela.add(quad);

  const transparentes = [];
  if (sao) scene.traverse((o) => {
    if (o.isMesh && o.material.transparent && !o.material.depthWrite) transparentes.push(o);
  });

  const tamanho = new THREE.Vector2();
  return {
    modo: sao ? 'sao' : 'ao-local',
    render() {
      renderer.getDrawingBufferSize(tamanho);
      const { x: w, y: h } = tamanho;
      if (principal.width !== w || principal.height !== h) {
        principal.setSize(w, h);
        texel.value.set(1 / w, 1 / h);
        alvoAO?.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
        sao?.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
      }
      try {
        renderer.setRenderTarget(principal);
        renderer.render(scene, camera);
        if (sao) {
          // Os passes de profundidade do SAO substituem o material do vidro.
          const visiveis = transparentes.filter(o => o.visible);
          for (const o of visiveis) o.visible = false;
          try {
            sao.render(renderer, null, principal);
          } finally {
            for (const o of visiveis) o.visible = true;
          }
        } else {
          renderer.setRenderTarget(alvoAO);
          quad.material = materialAO;
          renderer.render(tela, orto);
        }
      } finally {
        quad.material = material;
        renderer.setRenderTarget(null);
      }
      renderer.render(tela, orto);
    },
    dispose() {
      sao?.dispose();
      principal.dispose();
      principal.depthTexture.dispose();
      alvoAO?.dispose();
      materialAO?.dispose();
      material.dispose();
      geo.dispose();
    },
  };
}
