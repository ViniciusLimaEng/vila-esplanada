// R03 27/11: regra unica "texto do acabamentos.json -> tipo de piso", usada pela planta e pelo 3D (sem dependencias).
// O piso do ambiente vem do acabamentos.json (texto livre); o do JSON do desenho so vale se faltar.
export function tipoPiso(a, acab) {
  const t = String((acab && acab[a.nome] && acab[a.nome].piso) || a.piso || '').toLowerCase();
  return t.startsWith('porcel') ? 'porcelanato' : t.startsWith('cer') ? 'ceramica' : t.startsWith('gram') ? 'grama' : t.startsWith('concr') ? 'concreto' : a.piso;
}

// cor aprovada de cada tipo de piso (a mesma no material do 3D e no preenchimento da planta)
export const COR_PISO = { porcelanato: '#e0d1b0', ceramica: '#e0d1b0', concreto: '#b4b4b0', grama: '#9dc27a' };
export const NOME_PISO = { porcelanato: 'Porcelanato bege areia', ceramica: 'Cerâmica antiderrapante bege areia', concreto: 'Concreto', grama: 'Grama (área permeável)' };
