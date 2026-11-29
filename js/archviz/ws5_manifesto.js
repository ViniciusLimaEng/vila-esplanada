// Bytes dos arquivos publicados. Atualize esta tabela ao alterar um artefato do pacote.
const MODULOS = [
  ['js/archviz/ws6_caminhar.js', 4807],
  ['js/archviz/ws6_geometria.js', 2638],
  ['js/archviz/ws6_planta.js', 9731],
  ['js/archviz/ws6_tour.js', 5997],
  ['vendor/three-mesh-bvh/LICENSE', 1072],
  ['vendor/three-mesh-bvh/three-mesh-bvh.module.js', 200495],
  ['css/archviz_ws5.css', 10641],
  ['js/archviz/ws1_base.js', 7902],
  ['js/archviz/ws1_decoracao.js', 9662],
  ['js/archviz/ws1_guarnicoes.js', 6782],
  ['js/archviz/ws1_moveis.js', 21896],
  ['js/archviz/ws4_comum.js', 4395],
  ['js/archviz/ws4_entorno.js', 37119],
  ['js/archviz/ws4_noite.js', 12848],
  ['js/archviz/ws5_camadas.js', 8418],
  ['js/archviz/ws5_ficha.js', 3507],
  ['js/archviz/ws5_hud.js', 14635],
  ['js/archviz/ws5_rede.js', 5867],
];
const POS = [
  ['js/archviz/ws2_pos.js', 16434],
  ['vendor/n8ao/N8AO.js', 195575],
  ['vendor/postprocessing/index.js', 618113],
];

const PBR = [
  ['js/archviz/ws3_acabamentos.js', 3914],
  ['js/archviz/ws3_resolver.js', 16345],
  ['tex/anti_skid_tiles_ao.jpg', 541454],
  ['tex/anti_skid_tiles_cor.jpg', 475253],
  ['tex/anti_skid_tiles_normal.jpg', 626196],
  ['tex/anti_skid_tiles_rug.jpg', 862142],
  ['tex/clean_asphalt_ao.jpg', 1105959],
  ['tex/clean_asphalt_cor.jpg', 1016711],
  ['tex/clean_asphalt_normal.jpg', 1228679],
  ['tex/clean_asphalt_rug.jpg', 941834],
  ['tex/concrete_pavement_02_ao.jpg', 980556],
  ['tex/concrete_pavement_02_cor.jpg', 1313487],
  ['tex/concrete_pavement_02_normal.jpg', 2276449],
  ['tex/concrete_pavement_02_rug.jpg', 593063],
  ['tex/concrete_pavement_ao.jpg', 1390031],
  ['tex/concrete_pavement_cor.jpg', 1153643],
  ['tex/concrete_pavement_normal.jpg', 2117416],
  ['tex/concrete_pavement_rug.jpg', 471769],
  ['tex/cotton_jersey_ao.jpg', 1072676],
  ['tex/cotton_jersey_cor.jpg', 749754],
  ['tex/cotton_jersey_normal.jpg', 1006759],
  ['tex/cotton_jersey_rug.jpg', 1572964],
  ['tex/granite002a_cor.jpg', 1415992],
  ['tex/granite002a_normal.jpg', 56562],
  ['tex/granite002a_rug.jpg', 449363],
  ['tex/laminate_floor_02_ao.jpg', 392888],
  ['tex/laminate_floor_02_cor.jpg', 924045],
  ['tex/laminate_floor_02_normal.jpg', 594182],
  ['tex/laminate_floor_02_rug.jpg', 769052],
  ['tex/leafy_grass_ao.jpg', 1775876],
  ['tex/leafy_grass_cor.jpg', 1558826],
  ['tex/leafy_grass_normal.jpg', 2764720],
  ['tex/leafy_grass_rug.jpg', 567202],
  ['tex/metal009_cor.jpg', 389735],
  ['tex/metal009_normal.jpg', 599267],
  ['tex/metal009_rug.jpg', 616464],
  ['tex/metal011_cor.jpg', 397585],
  ['tex/metal011_normal.jpg', 245195],
  ['tex/metal011_rug.jpg', 398477],
  ['tex/oak_veneer_01_ao.jpg', 416283],
  ['tex/oak_veneer_01_cor.jpg', 750785],
  ['tex/oak_veneer_01_normal.jpg', 527962],
  ['tex/oak_veneer_01_rug.jpg', 1650287],
  ['tex/painted_metal_shutter_ao.jpg', 262418],
  ['tex/painted_metal_shutter_cor.jpg', 640893],
  ['tex/painted_metal_shutter_normal.jpg', 983408],
  ['tex/painted_metal_shutter_rug.jpg', 655434],
  ['tex/painted_plaster_wall_ao.jpg', 597748],
  ['tex/painted_plaster_wall_cor.jpg', 958340],
  ['tex/painted_plaster_wall_normal.jpg', 1388954],
  ['tex/painted_plaster_wall_rug.jpg', 255062],
  ['tex/pbr/fabric036_2k_cor.jpg', 975519],
  ['tex/pbr/fabric036_2k_normal.jpg', 4683212],
  ['tex/pbr/fabric036_2k_rug.jpg', 1140849],
  ['tex/pbr/metal010_2k_cor.jpg', 762988],
  ['tex/pbr/metal010_2k_normal.jpg', 840277],
  ['tex/pbr/metal010_2k_rug.jpg', 832436],
  ['tex/pbr/pbr.json', 14992],
  ['tex/pbr/plaster003_2k_cor.jpg', 1800797],
  ['tex/pbr/plaster003_2k_normal.jpg', 3841418],
  ['tex/pbr/plaster003_2k_rug.jpg', 253543],
  ['tex/pbr/plastic013a_2k_cor.jpg', 634082],
  ['tex/pbr/plastic013a_2k_normal.jpg', 2728813],
  ['tex/pbr/plastic013a_2k_rug.jpg', 1279503],
  ['tex/plaster001_cor.jpg', 573919],
  ['tex/plaster001_normal.jpg', 2569988],
  ['tex/plaster001_rug.jpg', 270584],
  ['tex/roofingtiles014a_ao.jpg', 318401],
  ['tex/roofingtiles014a_cor.jpg', 397237],
  ['tex/roofingtiles014a_normal.jpg', 597070],
  ['tex/roofingtiles014a_rug.jpg', 581127],
  ['tex/rough_linen_ao.jpg', 1574379],
  ['tex/rough_linen_cor.jpg', 1043335],
  ['tex/rough_linen_normal.jpg', 1398010],
  ['tex/rough_linen_rug.jpg', 1574379],
  ['tex/tiles107_ao.jpg', 86712],
  ['tex/tiles107_cor.jpg', 154712],
  ['tex/tiles107_normal.jpg', 336055],
  ['tex/tiles107_rug.jpg', 178086],
];

const ALTA = [
  ['tex/pbr/tiles105_4k_cor.jpg', 484111],
  ['tex/pbr/tiles105_4k_normal.jpg', 1675898],
  ['tex/pbr/tiles105_4k_rug.jpg', 737542],
];

const LEVE = [
  ['tex/pbr/tiles105_2k_cor.jpg', 174759],
  ['tex/pbr/tiles105_2k_normal.jpg', 427671],
  ['tex/pbr/tiles105_2k_rug.jpg', 213888],
];

const AMBIENTE = [
  ['js/archviz/ws3_ambiente.js', 1034],
  ['tex/ceu_r04_2k.hdr', 4624289],
];

const DEBUG = [
  ['js/archviz/ws3_debug.js', 1457],
];

export function manifestoCompleto(qualidade, { texturas = true, ambiente = true, debug = false } = {}) {
  const arquivos = [...MODULOS];
  if (texturas) {
    arquivos.push(...PBR, ...(qualidade === 'leve' ? LEVE : ALTA));
    if (ambiente) arquivos.push(...AMBIENTE);
    if (debug) arquivos.push(...DEBUG);
  }
  return {
    arquivos: [
      ...arquivos.map(([url, bytes]) => ({ url, bytes })),
      ...POS.map(([url, bytes]) => ({ url, bytes, pos: true })),
    ],
    totalBytes: [...arquivos, ...POS].reduce((total, [, bytes]) => total + bytes, 0),
  };
}
