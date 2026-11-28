// WS3 ARCHVIZ: painel ?debugMaterials=1. Mostra superficie, origem da classificacao e escala (metros por repeticao).
// So texto tecnico; nada de caminho local nem dado de cliente.
export const debugAtivo = (busca = globalThis.location?.search ?? '') => new URLSearchParams(busca).get('debugMaterials') === '1';

export function montarPainelDebug(raiz, cat, resumo) {
  const linhas = new Map();
  raiz.traverse((o) => {
    const w = o.isMesh && o.userData.ws3;
    if (!w) return;
    const k = `${w.sup ?? '-'}${w.variante ? ':' + w.variante : ''} | ${w.origem} | ${w.metros ?? '-'} | ${w.material ?? '-'}`;
    linhas.set(k, (linhas.get(k) || 0) + 1);
  });
  const caixa = document.createElement('pre');
  caixa.id = 'ws3-debug';
  caixa.style.cssText = 'position:fixed;left:8px;bottom:8px;max-height:45vh;overflow:auto;margin:0;padding:8px;font:11px/1.35 monospace;background:rgba(0,0,0,.78);color:#e8f0ff;z-index:99;border-radius:6px;pointer-events:none';
  const est = [...cat.texturas.values()].map((e) => `${e.id}:${e.estado}`).join(' ');
  caixa.textContent = [`materiais: ${resumo.total} malhas`, `origem: ${JSON.stringify(resumo.porOrigem)}`, 'superficie | origem | metros | textura',
    ...[...linhas].sort().map(([k, n]) => `${n} x ${k}`), `texturas: ${est || '-'}`, cat.falhas.length ? `falhas: ${cat.falhas.length}` : ''].join('\n');
  document.getElementById('ws3-debug')?.remove();
  document.body.appendChild(caixa);
  return caixa;
}
