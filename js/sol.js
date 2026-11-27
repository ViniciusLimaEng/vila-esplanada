// Posicao do sol (formulas de Spencer, 1971). Sem dependencias e sem rede; deterministico.
// Entrada: data (mes, dia), hora local decimal, latitude/longitude em graus (lat sul negativa), fuso em horas.
// Saida: altura (elevacao) e azimute em graus, azimute medido do norte para o leste.
const RAD = Math.PI / 180;
const DIAS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function diaDoAno(mes, dia) {
  let n = dia;
  for (let m = 0; m < mes - 1; m++) n += DIAS[m];
  return n;
}

// R02 27/11: latitude e longitude em grau inteiro (sol plausivel para a regiao, sem localizar o terreno)
export function posicaoSol(mes, dia, hora, lat = -18, lon = -50, fuso = -3) {
  const N = diaDoAno(mes, dia);
  const g = ((2 * Math.PI) / 365) * (N - 1 + (hora - 12) / 24);
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g)
    + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const eot = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g)
    - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g)); // minutos
  const solar = hora * 60 + eot + 4 * (lon - 15 * fuso); // minutos de tempo solar verdadeiro
  const H = (solar / 4 - 180) * RAD; // angulo horario (negativo de manha)
  const phi = lat * RAD;
  const sinEl = Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(H);
  const el = Math.asin(Math.max(-1, Math.min(1, sinEl)));
  // azimute do norte, positivo para o leste
  const az = Math.atan2(-Math.sin(H) * Math.cos(decl), Math.sin(decl) * Math.cos(phi) - Math.cos(decl) * Math.cos(H) * Math.sin(phi));
  return { el: el / RAD, az: (((az / RAD) % 360) + 360) % 360 };
}
