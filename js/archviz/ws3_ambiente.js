// WS3 ARCHVIZ: carregador unico de HDR. Contrato congelado: carregarAmbiente(renderer) -> Promise<{hdr, env, descartar()}>.
// Reusa o ceu ja publicado (tex/ceu_r04_2k.hdr); uma unica carga por renderer, compartilhada com WS2 e WS4.
import * as THREE from 'three';

const cache = new WeakMap();

export function carregarAmbiente(renderer, { url = new URL('../../tex/ceu_r04_2k.hdr', import.meta.url) } = {}) {
  if (cache.has(renderer)) return cache.get(renderer);
  const p = (async () => {
    const { RGBELoader } = await import('three/addons/loaders/RGBELoader.js');
    const hdr = await new RGBELoader().loadAsync(String(url));
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const alvo = pmrem.fromEquirectangular(hdr);
    pmrem.dispose();
    return {
      hdr, env: alvo.texture,
      descartar() { hdr.dispose(); alvo.dispose(); cache.delete(renderer); },
    };
  })();
  cache.set(renderer, p);
  p.catch(() => cache.delete(renderer));
  return p;
}
