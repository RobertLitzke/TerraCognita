// =============================================================================
// natural.mjs  (dev-only helper, used by build-natural.mjs)
//
// The Natural Features pursuit's curated source data + the pure transforms that
// turn it into geometry FeatureCollections and manifest rows. No network here —
// build-natural.mjs fetches the Natural Earth water geometry and hands it in.
//
// ── Curation note ────────────────────────────────────────────────────────────
// Natural Earth carries no ranking of peaks by height, rivers by length, or
// lakes by area, so these lists are hand-curated. The marquee summits and the
// major rivers/lakes/gulfs are accurate; the lesser Karakoram/Andes peaks carry
// approximate coordinates/elevations (good enough to place a clickable marker —
// correct one by editing its row here, never the generated JSON).
//
//   MOUNTAINS ....... [name, lat, lng, elevation_m] grouped by continent. The
//                     pursuit shows each continent's tallest 25 (Oceania: 10);
//                     the World map shows the tallest 50 across the whole table.
//   WATER ........... { name, type, cont, alt? } — geometry is pulled from
//                     Natural Earth by name (alt = extra names to match on).
//   WORLD_WATER ..... the curated worldwide set (longest rivers, largest lakes,
//                     biggest gulfs) shown on the Water · World map.
// =============================================================================

import { geoCentroid } from "d3-geo";

export const PEAKS_PER_CONTINENT = { default: 25, OCEANIA: 10 };
export const WORLD_PEAK_COUNT = 50;

// Continent slugs (Antarctica is excluded — a lone ice sheet makes no quiz).
const AF = "AFRICA";
const AS = "ASIA";
const EU = "EUROPE";
const NA = "NORTH_AMERICA";
const OC = "OCEANIA";
const SA = "SOUTH_AMERICA";

// ---- Mountains --------------------------------------------------------------
// [name, lat, lng, elevation_m]. Roughly elevation-ordered within a continent.

const PEAKS = {
  // Asia carries 50 so the World map's "tallest 50" (all Himalaya/Karakoram) is
  // complete; the Asia continent map shows the top 25 of these.
  [AS]: [
    ["Mount Everest", 27.9881, 86.925, 8849],
    ["K2", 35.8808, 76.5133, 8611],
    ["Kangchenjunga", 27.7025, 88.1475, 8586],
    ["Lhotse", 27.9617, 86.9333, 8516],
    ["Makalu", 27.8897, 87.0883, 8485],
    ["Cho Oyu", 28.0942, 86.6608, 8188],
    ["Dhaulagiri I", 28.6967, 83.4875, 8167],
    ["Manaslu", 28.5497, 84.5597, 8163],
    ["Nanga Parbat", 35.2375, 74.5894, 8126],
    ["Annapurna I", 28.5961, 83.8203, 8091],
    ["Gasherbrum I", 35.7239, 76.6964, 8080],
    ["Broad Peak", 35.8108, 76.5667, 8051],
    ["Gasherbrum II", 35.7583, 76.6536, 8035],
    ["Shishapangma", 28.3525, 85.7792, 8027],
    ["Gyachung Kang", 28.0981, 86.7444, 7952],
    ["Gasherbrum III", 35.7597, 76.6433, 7946],
    ["Annapurna II", 28.5358, 84.1222, 7937],
    ["Gasherbrum IV", 35.7608, 76.6156, 7925],
    ["Himalchuli", 28.4342, 84.6403, 7893],
    ["Distaghil Sar", 36.33, 75.1869, 7884],
    ["Ngadi Chuli", 28.505, 84.5689, 7871],
    ["Nuptse", 27.9667, 86.8889, 7861],
    ["Khunyang Chhish", 36.2058, 75.6308, 7823],
    ["Masherbrum", 35.6411, 76.305, 7821],
    ["Nanda Devi", 30.3744, 79.9703, 7816],
    ["Chomo Lonzo", 27.93, 87.1075, 7804],
    ["Batura Sar", 36.5119, 74.5239, 7795],
    ["Rakaposhi", 36.1442, 74.4892, 7788],
    ["Namcha Barwa", 29.6306, 95.0553, 7782],
    ["Kanjut Sar", 36.2056, 75.4244, 7760],
    ["Saltoro Kangri", 35.3994, 76.8456, 7742],
    ["Tirich Mir", 36.2558, 71.8419, 7708],
    ["Saser Kangri I", 34.87, 77.7522, 7672],
    ["Chogolisa", 35.6975, 76.5697, 7665],
    ["Yukshin Gardan Sar", 36.2522, 75.4253, 7641],
    ["Jengish Chokusu", 42.0375, 80.1239, 7439],
    ["Shispare", 36.4406, 74.6808, 7611],
    ["Trivor", 36.2925, 75.0883, 7577],
    ["Gangkhar Puensum", 28.0497, 90.4544, 7570],
    ["Muztagh Ata", 38.2772, 75.1158, 7546],
    ["Mamostong Kangri", 35.145, 77.5781, 7516],
    ["Ismoil Somoni Peak", 38.9433, 72.0156, 7495],
    ["Noshaq", 36.4319, 71.8281, 7492],
    ["Passu Sar", 36.4906, 75.4889, 7478],
    ["Malubiting", 35.9389, 74.8336, 7458],
    ["Kongur Tagh", 38.5917, 75.3131, 7649],
    ["Haramosh", 35.835, 74.8975, 7409],
    ["Istor-o-Nal", 36.3789, 71.9006, 7403],
    ["Saraghrar", 36.5483, 72.11, 7349],
    ["Ultar Sar", 36.403, 74.6611, 7388],
  ],
  [AF]: [
    ["Kilimanjaro", -3.0758, 37.3533, 5895],
    ["Mount Kenya", -0.1521, 37.3084, 5199],
    ["Mount Stanley", 0.3856, 29.8722, 5109],
    ["Mount Speke", 0.4528, 29.9219, 4890],
    ["Mount Baker", 0.3819, 29.8722, 4844],
    ["Mount Emin", 0.4147, 29.8556, 4798],
    ["Mount Gessi", 0.4017, 29.8978, 4715],
    ["Mount Meru", -3.2469, 36.7544, 4566],
    ["Ras Dashen", 13.235, 38.3742, 4550],
    ["Mount Karisimbi", -1.5072, 29.4469, 4507],
    ["Mount Elgon", 1.1361, 34.5589, 4321],
    ["Toubkal", 31.0606, -7.9153, 4167],
    ["Mount Cameroon", 4.2031, 9.1708, 4040],
    ["Mount Satima", -0.1667, 36.6167, 4001],
    ["Thabana Ntlenyana", -29.4716, 29.2682, 3482],
    ["Emi Koussi", 19.7925, 18.5503, 3445],
    ["Mount Nyiragongo", -1.5217, 29.2492, 3470],
    ["Jbel Toubkal Ouanoukrim", 31.0567, -7.95, 4089],
    ["Pico do Fogo", 14.9489, -24.3478, 2829],
    ["Mont Mohi", -2.0833, 28.4333, 3480],
    ["Mount Cameroon Fako", 4.22, 9.17, 4095],
    ["Sapitwa Peak", -15.9544, 35.5872, 3002],
    ["Mount Moco", -12.4667, 15.1667, 2620],
    ["Tahat", 23.2997, 5.5286, 2908],
    ["Mont Mabu", -16.2917, 36.3958, 1700],
  ],
  [EU]: [
    ["Mount Elbrus", 43.355, 42.4392, 5642],
    ["Dykh-Tau", 43.0517, 43.1242, 5205],
    ["Shkhara", 43.0019, 43.1117, 5193],
    ["Koshtan-Tau", 43.0789, 43.2061, 5152],
    ["Dzhangi-Tau", 43.0192, 43.0739, 5085],
    ["Kazbek", 42.6967, 44.5167, 5054],
    ["Mont Blanc", 45.8326, 6.8652, 4808],
    ["Dufourspitze", 45.9369, 7.8669, 4634],
    ["Dom", 46.0939, 7.8589, 4545],
    ["Liskamm", 45.9219, 7.835, 4527],
    ["Weisshorn", 46.1014, 7.7167, 4506],
    ["Matterhorn", 45.9763, 7.6586, 4478],
    ["Dent Blanche", 46.0347, 7.6119, 4357],
    ["Grand Combin", 45.9411, 7.2992, 4314],
    ["Finsteraarhorn", 46.5372, 8.1261, 4274],
    ["Zinalrothorn", 46.0608, 7.6886, 4221],
    ["Jungfrau", 46.5367, 7.9625, 4158],
    ["Mönch", 46.5586, 7.9961, 4107],
    ["Barre des Écrins", 44.9217, 6.3597, 4102],
    ["Gran Paradiso", 45.5169, 7.2683, 4061],
    ["Piz Bernina", 46.3828, 9.9083, 4049],
    ["Grossglockner", 47.0744, 12.6939, 3798],
    ["Mulhacén", 37.0536, -3.3119, 3479],
    ["Aneto", 42.6311, 0.6575, 3404],
    ["Etna", 37.751, 14.9934, 3357],
  ],
  [NA]: [
    ["Denali", 63.0692, -151.0064, 6190],
    ["Mount Logan", 60.5672, -140.4053, 5959],
    ["Pico de Orizaba", 19.0303, -97.2683, 5636],
    ["Mount Saint Elias", 60.2933, -140.9311, 5489],
    ["Popocatépetl", 19.0225, -98.6275, 5393],
    ["Mount Foraker", 62.9608, -151.3997, 5304],
    ["Iztaccíhuatl", 19.1789, -98.6422, 5230],
    ["Mount Lucania", 61.0186, -140.4636, 5226],
    ["King Peak", 60.5817, -140.6453, 5173],
    ["Mount Bona", 61.3856, -141.7494, 5044],
    ["Mount Steele", 61.0931, -140.3142, 5020],
    ["Mount Blackburn", 61.7308, -143.4031, 4996],
    ["Mount Sanford", 62.2133, -144.1292, 4949],
    ["Mount Wood", 61.155, -140.5347, 4842],
    ["Mount Vancouver", 60.3367, -139.6997, 4812],
    ["Mount Churchill", 61.4253, -141.4239, 4766],
    ["Mount Fairweather", 58.9064, -137.5267, 4671],
    ["Mount Whitney", 36.5786, -118.2922, 4421],
    ["Mount Elbert", 39.1178, -106.4453, 4401],
    ["Mount Rainier", 46.8523, -121.7603, 4392],
    ["Mount Shasta", 41.4092, -122.1949, 4322],
    ["Mount Massive", 39.1875, -106.4757, 4398],
    ["Nevado de Toluca", 19.1086, -99.7581, 4680],
    ["La Malinche", 19.2311, -98.0314, 4461],
    ["Mauna Kea", 19.8208, -155.4681, 4207],
  ],
  [SA]: [
    ["Aconcagua", -32.6533, -70.0109, 6961],
    ["Ojos del Salado", -27.1092, -68.5417, 6893],
    ["Monte Pissis", -27.755, -68.7969, 6793],
    ["Cerro Bonete", -27.9956, -68.7686, 6759],
    ["Tres Cruces Sur", -27.0939, -68.7775, 6748],
    ["Huascarán", -9.1217, -77.6042, 6768],
    ["Llullaillaco", -24.7211, -68.5367, 6739],
    ["Mercedario", -31.9786, -70.1186, 6720],
    ["Cerro Tupungato", -33.3578, -69.77, 6570],
    ["Nevado Sajama", -18.1064, -68.8836, 6542],
    ["El Muerto", -27.0631, -68.4769, 6510],
    ["Nevado Tres Cruces Central", -27.0833, -68.7667, 6629],
    ["Incahuasi", -27.0342, -68.2956, 6621],
    ["Yerupajá", -10.2672, -76.9069, 6635],
    ["Cerro Galán", -25.9167, -66.8833, 6100],
    ["Coropuna", -15.5181, -72.6447, 6377],
    ["Ausangate", -13.7878, -71.2294, 6384],
    ["Illimani", -16.6394, -67.7822, 6438],
    ["Chimborazo", -1.4692, -78.8175, 6263],
    ["Nevado Ampato", -15.8214, -71.8856, 6288],
    ["Illampu", -15.8617, -68.5392, 6368],
    ["Cotopaxi", -0.6807, -78.4378, 5897],
    ["Cayambe", 0.0292, -77.9861, 5790],
    ["Antofalla", -25.5667, -67.8833, 6440],
    ["Nevado del Huila", 2.925, -76.03, 5364],
  ],
  // Oceania carries 10 (the pursuit shows all of them).
  [OC]: [
    ["Puncak Jaya", -4.0784, 137.1588, 4884],
    ["Puncak Mandala", -4.7142, 140.2911, 4760],
    ["Puncak Trikora", -4.2517, 138.6889, 4750],
    ["Mount Wilhelm", -5.7833, 145.0297, 4509],
    ["Mount Giluwe", -6.0425, 143.8869, 4367],
    ["Mount Kubor", -5.8167, 144.65, 4359],
    ["Aoraki / Mount Cook", -43.595, 170.1417, 3724],
    ["Mount Tasman", -43.5675, 170.1581, 3497],
    ["Mount Kosciuszko", -36.4558, 148.2634, 2228],
    ["Mount Ruapehu", -39.2817, 175.5685, 2797],
  ],
};

// ---- Water bodies -----------------------------------------------------------
// Geometry is pulled from Natural Earth by name; `alt` lists extra names that NE
// may use (matched case/space-insensitively against name / name_en / name_alt).

const RIVERS = {
  [AF]: ["Nile", "Congo", "Niger", "Zambezi", "Orange", "Limpopo", "Senegal", "Okavango", "Ubangi", "Kasai"],
  [AS]: [
    ["Yangtze", ["Chang Jiang"]], ["Yellow", ["Huang He"]], "Mekong", "Ganges", "Brahmaputra",
    "Indus", "Ob", "Yenisey", "Lena", "Amur",
  ],
  [EU]: ["Volga", "Danube", "Dnieper", "Don", "Rhine", "Elbe", "Vistula", "Loire", "Rhône", "Oder"],
  [NA]: ["Mississippi", "Missouri", "Yukon", "Rio Grande", "Colorado", "Columbia", "Mackenzie", ["Saint Lawrence", ["St. Lawrence"]], "Arkansas", "Ohio"],
  [SA]: ["Amazon", "Paraná", "Madeira", "São Francisco", "Orinoco", "Magdalena", "Tocantins", "Purus", "Uruguay", "Pilcomayo"],
  [OC]: ["Murray", "Darling", "Daly", "Lachlan", ["Cooper Creek", ["Cooper"]], "Clutha", "Fitzroy", "Fly", "Sepik", "Waikato"],
};

const LAKES = {
  [AF]: ["Lake Victoria", "Lake Tanganyika", ["Lake Malawi", ["Lake Nyasa"]], "Lake Turkana", "Lake Albert", "Lake Kivu", "Lake Edward", "Lake Chad", "Lake Tana", "Lake Mweru"],
  [AS]: [["Caspian Sea", ["Caspian"]], "Lake Baikal", ["Aral Sea", ["South Aral Sea", "North Aral Sea"]], "Lake Balkhash", ["Issyk-Kul", ["Ozero Issyk-Kul"]], "Lake Khanka", "Tonle Sap", ["Qinghai Lake", ["Koko Nor"]], ["Lake Van", ["Van Golu"]], ["Lake Urmia", ["Urmia"]]],
  [EU]: ["Lake Ladoga", "Lake Onega", "Vänern", "Saimaa", ["Lake Peipus", ["Peipus"]], "Vättern", ["Lake Geneva", ["Lac Leman"]], ["Lake Constance", ["Bodensee"]], "Lake Balaton", "Lough Neagh"],
  [NA]: ["Lake Superior", "Lake Huron", "Lake Michigan", "Great Bear Lake", "Great Slave Lake", "Lake Erie", "Lake Ontario", "Lake Winnipeg", "Great Salt Lake", ["Lake Nicaragua", ["Lago de Nicaragua"]]],
  [SA]: [["Lake Titicaca", ["Lago Titicaca"]], "Lake Maracaibo", ["Lake Poopó", ["Lago Poopó"]], ["Lago Argentino", ["Argentino"]], ["General Carrera Lake", ["Lago Buenos Aires", "General Carrera", "Lake Buenos Aires"]], ["Lake Llanquihue", ["Lago Llanquihue"]], ["Lagoa dos Patos", ["Patos"]], ["Nahuel Huapi", ["Lake Nahuel Huapi"]], ["Lago Viedma", ["Viedma"]], ["Mar Chiquita", ["Laguna Mar Chiquita"]]],
  [OC]: [["Lake Eyre", ["Lake Eyre North", "Lake Eyre South"]], "Lake Torrens", "Lake Gairdner", "Lake Mackay", "Lake Frome", ["Lake Taupo", ["Taupo"]], "Lake Te Anau", "Lake Wakatipu", "Lake Argyle", "Lake Gordon"],
};

const BAYS = {
  [AF]: ["Gulf of Guinea", "Gulf of Aden", ["Gulf of Sidra", ["Gulf of Sirte"]], "Gulf of Suez", "Gulf of Aqaba"],
  [AS]: ["Persian Gulf", "Bay of Bengal", "Gulf of Thailand", "Gulf of Oman", "Gulf of Tonkin"],
  [EU]: ["Bay of Biscay", "Gulf of Bothnia", "Gulf of Finland", "Gulf of Riga", "Gulf of Lion"],
  [NA]: ["Gulf of Mexico", "Hudson Bay", "Gulf of California", "Gulf of Alaska", "Baffin Bay"],
  [SA]: ["Río de la Plata", ["Gulf of Guayaquil", ["Golfo de Guayaquil"]], ["Gulf of San Jorge", ["Golfo San Jorge"]], ["Gulf of San Matías", ["Golfo San Matias"]], ["Bahía Grande", ["Grande Bay"]]],
  [OC]: ["Gulf of Carpentaria", "Great Australian Bight", ["Gulf of Papua", ["Papua"]], ["Gulf St Vincent", ["Gulf Saint Vincent", "Gulf St. Vincent"]], "Shark Bay"],
};

// The curated worldwide set for the Water · World map (the ~50 largest/longest):
// [name, type, continent, alt?]. Names mirror the continental tables; alts cover
// NE's name variants. All five Great Lakes are present so none ever goes missing.
const WORLD_WATER = [
  // ~20 longest rivers
  ["Nile", "river", AF], ["Amazon", "river", SA], ["Yangtze", "river", AS, ["Chang Jiang"]],
  ["Mississippi", "river", NA], ["Yenisey", "river", AS], ["Yellow", "river", AS, ["Huang He"]],
  ["Ob", "river", AS], ["Paraná", "river", SA], ["Congo", "river", AF], ["Amur", "river", AS],
  ["Lena", "river", AS], ["Mekong", "river", AS], ["Mackenzie", "river", NA], ["Niger", "river", AF],
  ["Volga", "river", EU], ["Indus", "river", AS], ["Ganges", "river", AS], ["Danube", "river", EU],
  ["Orinoco", "river", SA], ["Brahmaputra", "river", AS],
  // ~20 largest lakes (every Great Lake included)
  ["Caspian Sea", "lake", AS, ["Caspian"]], ["Lake Superior", "lake", NA], ["Lake Victoria", "lake", AF],
  ["Lake Huron", "lake", NA], ["Lake Michigan", "lake", NA], ["Lake Tanganyika", "lake", AF],
  ["Lake Baikal", "lake", AS], ["Great Bear Lake", "lake", NA], ["Lake Malawi", "lake", AF, ["Lake Nyasa"]],
  ["Great Slave Lake", "lake", NA], ["Lake Erie", "lake", NA], ["Lake Winnipeg", "lake", NA],
  ["Lake Ontario", "lake", NA], ["Lake Ladoga", "lake", EU], ["Lake Balkhash", "lake", AS],
  ["Lake Maracaibo", "lake", SA], ["Lake Onega", "lake", EU], ["Lake Titicaca", "lake", SA, ["Lago Titicaca"]],
  ["Lake Nicaragua", "lake", NA, ["Lago de Nicaragua"]], ["Lake Turkana", "lake", AF],
  // ~10 largest gulfs/bays
  ["Bay of Bengal", "bay", AS], ["Gulf of Mexico", "bay", NA], ["Hudson Bay", "bay", NA],
  ["Persian Gulf", "bay", AS], ["Gulf of Alaska", "bay", NA], ["Gulf of Guinea", "bay", AF],
  ["Gulf of Carpentaria", "bay", OC], ["Gulf of Oman", "bay", AS], ["Gulf of Thailand", "bay", AS],
  ["Gulf of Aden", "bay", AF],
];

// The Great Lakes — always drawn as scenery (even on maps where they aren't a
// target, e.g. Mountains · North America), since their absence reads as wrong.
const GREAT_LAKES = ["Lake Superior", "Lake Huron", "Lake Michigan", "Lake Erie", "Lake Ontario"];

// Rough continent bounding boxes [minLon, minLat, maxLon, maxLat], used to keep a
// name match on the right landmass: "Colorado" names rivers in both the US and
// Argentina, "Don" in Russia and elsewhere — without this they'd merge into one.
const CONTINENT_BBOX = {
  [AF]: [-20, -37, 52, 38],
  [AS]: [25, 1, 180, 82],
  [EU]: [-25, 34, 60, 72],
  [NA]: [-172, 7, -48, 84],
  [OC]: [110, -50, 180, 0],
  [SA]: [-82, -56, -34, 13],
};

// Continents in menu order (matches the Borders pursuit).
export const CONTINENTS = [
  { slug: AF, name: "Africa", id: "africa" },
  { slug: AS, name: "Asia", id: "asia" },
  { slug: EU, name: "Europe", id: "europe" },
  { slug: NA, name: "North America", id: "north-america" },
  { slug: OC, name: "Oceania", id: "oceania" },
  { slug: SA, name: "South America", id: "south-america" },
];

// ---- helpers ----------------------------------------------------------------

const PRECISION = 0.001; // ~110 m; matches build-data's polygon precision
const PRECISION_DECIMALS = Math.round(-Math.log10(PRECISION)); // 0.001 -> 3

function slug(s) {
  return (
    String(s || "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_")
      .replace(/^_|_$/g, "")
      .slice(0, 18) || "UNK"
  );
}

export const norm = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

function round([lon, lat]) {
  // Snap to the PRECISION grid with toFixed, not Math.round(n/PRECISION)*PRECISION:
  // the latter reintroduces float-multiplication dust (e.g. 23.955000000000002),
  // which balloons every coordinate to ~18 chars in the written JSON.
  const r = (n) => Number(n.toFixed(PRECISION_DECIMALS));
  return [r(lon), r(lat)];
}

function feature(id, name, adminLevel, cont, geometry, extra = {}) {
  return {
    type: "Feature",
    properties: { id, name, adminLevel, hierarchy: ["WORLD", cont], territory: false, ...extra },
    geometry,
  };
}

/** Longitude-only rotation centering a projection on a collection's centroid. */
export function centroidRotate(features) {
  if (!features.length) return undefined;
  const [lon] = geoCentroid({ type: "FeatureCollection", features });
  return Number.isFinite(lon) ? [-Math.round(lon * 10) / 10, 0] : undefined;
}

/** A unique-id minter for one output file (slug, with -2/-3 on collision). */
function idMinter() {
  const used = new Set();
  return (name) => {
    let id = slug(name);
    for (let n = 2; used.has(id); n++) id = `${slug(name)}_${n}`;
    used.add(id);
    return id;
  };
}

// ---- mountains --------------------------------------------------------------

/** All curated peaks as flat rows, tallest first. */
function allPeaks() {
  const rows = [];
  for (const [cont, list] of Object.entries(PEAKS)) {
    for (const [name, lat, lng, m] of list) rows.push({ name, lat, lng, m, cont });
  }
  return rows.sort((a, b) => b.m - a.m);
}

function peakFeature(p, id) {
  return feature(id, p.name, "PEAK", p.cont, { type: "Point", coordinates: round([p.lng, p.lat]) }, {
    elevation: p.m,
  });
}

/**
 * Builds the two mountain collections:
 *   pool  — each continent's tallest N (default 25, Oceania 10), for the
 *           continent maps (scoped by `focus`).
 *   world — the tallest WORLD_PEAK_COUNT across the whole table.
 * Ids are minted per file so each is self-consistently unique.
 */
export function buildMountains() {
  const byCont = new Map();
  for (const p of allPeaks()) (byCont.get(p.cont) ?? byCont.set(p.cont, []).get(p.cont)).push(p);

  const poolMint = idMinter();
  const poolPeaks = [];
  for (const { slug: cont } of CONTINENTS) {
    const list = (byCont.get(cont) ?? []).slice().sort((a, b) => b.m - a.m);
    const n = PEAKS_PER_CONTINENT[cont] ?? PEAKS_PER_CONTINENT.default;
    for (const p of list.slice(0, n)) poolPeaks.push(p);
  }
  const pool = { type: "FeatureCollection", features: poolPeaks.map((p) => peakFeature(p, poolMint(p.name))) };

  const worldMint = idMinter();
  const worldPeaks = allPeaks().slice(0, WORLD_PEAK_COUNT);
  const world = { type: "FeatureCollection", features: worldPeaks.map((p) => peakFeature(p, worldMint(p.name))) };

  return { pool, world };
}

// ---- water ------------------------------------------------------------------

/** Normalizes one curated water entry ("Name" | ["Name", [alts]]) to an object. */
function waterEntry(raw, type, cont) {
  const [name, alt] = Array.isArray(raw) ? raw : [raw, []];
  return { name, type, cont, alt: alt ?? [] };
}

/**
 * The display name shown in the quiz: a river gets a "River" suffix and a lake a
 * "Lake" prefix, unless its name already reads as one (Rio Grande, Cooper Creek,
 * Caspian Sea, Lough Neagh, Lago Argentino…). Gulfs/bays are left as-is. The
 * *match* against Natural Earth still uses the bare curated name, not this.
 */
function displayName(name, type) {
  if (type === "river") {
    return /\b(river|creek|rio|río)\b/i.test(name) ? name : `${name} River`;
  }
  if (type === "lake") {
    return /\b(lake|lago|lagoa|lough|loch|sea|mar|ozero|sap)\b/i.test(name) ? name : `Lake ${name}`;
  }
  return name;
}

/** Every curated continental water entry, flat. */
function continentalWater() {
  const out = [];
  const add = (table, type) => {
    for (const [cont, list] of Object.entries(table)) {
      for (const raw of list) out.push(waterEntry(raw, type, cont));
    }
  };
  add(RIVERS, "river");
  add(LAKES, "lake");
  add(BAYS, "bay");
  return out;
}

/** Drops consecutive points closer than PRECISION, keeping endpoints. */
function thinLine(coords) {
  const out = [];
  for (const c of coords) {
    const r = round(c);
    const last = out[out.length - 1];
    if (!last || Math.abs(last[0] - r[0]) >= PRECISION || Math.abs(last[1] - r[1]) >= PRECISION) {
      out.push(r);
    }
  }
  return out.length >= 2 ? out : coords.map(round);
}

function roundRing(ring) {
  return ring.map(round);
}

function roundPolygon(geometry) {
  if (geometry.type === "Polygon") {
    return { type: "Polygon", coordinates: geometry.coordinates.map(roundRing) };
  }
  return { type: "MultiPolygon", coordinates: geometry.coordinates.map((poly) => poly.map(roundRing)) };
}

/** Bounding-box area of a polygon/multipolygon, to pick the largest match. */
function bboxArea(geometry) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const walk = (c) => {
    if (typeof c[0] === "number") {
      minX = Math.min(minX, c[0]); maxX = Math.max(maxX, c[0]);
      minY = Math.min(minY, c[1]); maxY = Math.max(maxY, c[1]);
    } else c.forEach(walk);
  };
  walk(geometry.coordinates);
  return (maxX - minX) * (maxY - minY);
}

/** Builds a name -> features index over a NE collection's name fields. */
function nameIndex(fc) {
  const index = new Map();
  for (const f of fc.features) {
    if (!f.geometry) continue;
    const names = [f.properties?.name, f.properties?.name_en, f.properties?.name_alt, f.properties?.label];
    for (const nm of names) {
      for (const part of String(nm || "").split(/[,;/]/)) {
        const key = norm(part);
        if (!key) continue;
        (index.get(key) ?? index.set(key, []).get(key)).push(f);
      }
    }
  }
  return index;
}

/** All NE features matching an entry's name or any alt (deduped). */
function lookup(index, entry) {
  const keys = [entry.name, ...entry.alt].map(norm);
  const seen = new Set();
  const hits = [];
  for (const k of keys) {
    for (const f of index.get(k) ?? []) {
      if (!seen.has(f)) { seen.add(f); hits.push(f); }
    }
  }
  return hits;
}

/** The first [lon, lat] of any geometry — a cheap "where is this" probe. */
function firstCoord(geometry) {
  let c = geometry.coordinates;
  while (Array.isArray(c[0])) c = c[0];
  return c;
}

/**
 * Keeps only matches that sit on the entry's continent, so a same-named feature
 * on another landmass (the Argentine Colorado for the US one) isn't folded in.
 * Falls back to all matches if the box would drop everything (a tight bbox should
 * never lose a legitimate body).
 */
function onContinent(feats, cont) {
  const box = CONTINENT_BBOX[cont];
  if (!box) return feats;
  const inside = feats.filter((f) => {
    const [lon, lat] = firstCoord(f.geometry);
    return lon >= box[0] && lat >= box[1] && lon <= box[2] && lat <= box[3];
  });
  return inside.length ? inside : feats;
}

/** Merges matched river segments into one (Multi)LineString geometry. */
function mergeRiver(features) {
  const lines = [];
  for (const f of features) {
    const g = f.geometry;
    if (g.type === "LineString") lines.push(thinLine(g.coordinates));
    else if (g.type === "MultiLineString") for (const l of g.coordinates) lines.push(thinLine(l));
  }
  if (lines.length === 0) return null;
  return lines.length === 1
    ? { type: "LineString", coordinates: lines[0] }
    : { type: "MultiLineString", coordinates: lines };
}

/** The largest matched polygon (lake or gulf), rounded. */
function largestPolygon(features) {
  let best = null;
  let bestArea = -Infinity;
  for (const f of features) {
    const g = f.geometry;
    if (g.type !== "Polygon" && g.type !== "MultiPolygon") continue;
    const a = bboxArea(g);
    if (a > bestArea) { bestArea = a; best = g; }
  }
  return best ? roundPolygon(best) : null;
}

/** Resolves an entry's geometry from the relevant NE index. */
function resolveWater(entry, indexes) {
  const onCont = (feats) => onContinent(feats, entry.cont);
  if (entry.type === "river") return mergeRiver(onCont(lookup(indexes.rivers, entry)));
  const fromLakes = largestPolygon(onCont(lookup(indexes.lakes, entry)));
  if (fromLakes) return fromLakes;
  // Gulfs/bays live in the marine set; some "lakes" (Caspian) may too.
  return largestPolygon(onCont(lookup(indexes.marine, entry)));
}

/**
 * Builds the two water collections from Natural Earth geometry:
 *   pool  — every continent's curated rivers/lakes/gulfs (scoped by `focus`).
 *   world — the curated worldwide set (WORLD_WATER).
 * Returns the collections plus the list of names that found no NE geometry.
 */
export function buildWater(neRivers, neLakes, neMarine) {
  const indexes = {
    rivers: nameIndex(neRivers),
    lakes: nameIndex(neLakes),
    marine: nameIndex(neMarine),
  };
  const unmatched = [];

  const buildSet = (entries) => {
    const mint = idMinter();
    const features = [];
    for (const entry of entries) {
      const geometry = resolveWater(entry, indexes);
      if (!geometry) { unmatched.push(`${entry.type}: ${entry.name} (${entry.cont})`); continue; }
      features.push(
        feature(mint(entry.name), displayName(entry.name, entry.type), "WATER_BODY", entry.cont, geometry, {
          waterType: entry.type,
        })
      );
    }
    return { type: "FeatureCollection", features };
  };

  const pool = buildSet(continentalWater());
  const world = buildSet(
    WORLD_WATER.map(([name, type, cont, alt]) => waterEntry(alt ? [name, alt] : name, type, cont))
  );
  return { pool, world, unmatched };
}

// River-mouth bridging: a Natural Earth river centerline often stops short of
// the sea, leaving the drawn line ending inside the land. We extend the
// downstream end (the endpoint nearest the coast) with a straight connector that
// crosses the coast into open water. The reference is the *rendered* coast — the
// dissolved world.json land outline (see build-natural.mjs) — not a raw NE
// coastline: world.json is further simplified, so its drawn shore sits a few km
// off the raw line, and a connector aimed at the raw line can still land under
// the painted land. The gap window skips rivers already at the water and never
// drags an endorheic river to the sea (the Okavango ends in a desert delta
// ~880 km out); the outline includes the Caspian shore, so the Volga reads joined.
const RIVER_GAP_MIN_KM = 2; // below this the mouth already sits on the coast
const RIVER_GAP_MAX_KM = 240; // above this, leave it inland (endorheic / data gap)
const RIVER_MOUTH_OVERSHOOT_KM = 8; // push the connector past the coast into open sea

// Rivers that don't reach the open sea on their own — endorheic basins or
// tributaries that end at a confluence. The "nearest coast" heuristic can't tell
// these apart from true mouths (the Lachlan rises near the east coast yet flows
// inland), so they're listed out of the bridging by name.
const INLAND_RIVERS = new Set(
  ["Darling", "Lachlan", "Murrumbidgee", "Cooper Creek", "Okavango", "Pilcomayo",
   "Ubangi", "Kasai", "Missouri", "Arkansas", "Ohio", "Madeira", "Purus"].map(norm)
);

function haversineKm(a, b) {
  const R = 6371;
  const t = Math.PI / 180;
  const dLat = (b[1] - a[1]) * t;
  const dLon = (b[0] - a[0]) * t;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a[1] * t) * Math.cos(b[1] * t) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** First & last vertex of each sub-line — a river's candidate termini. */
function lineEndpoints(geom) {
  const lines = geom.type === "LineString" ? [geom.coordinates] : geom.coordinates;
  const pts = [];
  for (const l of lines) if (l.length) pts.push(l[0], l[l.length - 1]);
  return pts;
}

/** Nearest coastline point to `p` (cheap lat-corrected degree search). */
function nearestCoast(p, coastPts) {
  const cosLat = Math.cos((p[1] * Math.PI) / 180);
  let best = Infinity;
  let pt = null;
  for (const c of coastPts) {
    const dx = (c[0] - p[0]) * cosLat;
    const dy = c[1] - p[1];
    const d2 = dx * dx + dy * dy;
    if (d2 < best) { best = d2; pt = c; }
  }
  return pt;
}

/**
 * Extends each river that stops short of the sea with a straight connector to
 * the nearest coastline point, so it visibly flows to water. Mutates river
 * geometries in place; returns a log line per river extended (for review).
 */
export function extendRiversToCoast(features, coastPts) {
  const log = [];
  for (const f of features) {
    if (f.properties.waterType !== "river") continue;
    // Skip rivers known to drain inland — the nearest coast would be wrong.
    if ([...INLAND_RIVERS].some((n) => norm(f.properties.name).startsWith(n))) continue;
    let mouth = null, target = null, best = Infinity;
    for (const p of lineEndpoints(f.geometry)) {
      const c = nearestCoast(p, coastPts);
      if (!c) continue;
      const dKm = haversineKm(p, c);
      if (dKm < best) { best = dKm; mouth = p; target = c; }
    }
    if (mouth && best > RIVER_GAP_MIN_KM && best <= RIVER_GAP_MAX_KM) {
      // Extend through the coast point and a little past it, so the river clearly
      // crosses into the open sea rather than just grazing the rendered shore.
      const f2 = (best + RIVER_MOUTH_OVERSHOOT_KM) / best;
      const tip = [
        mouth[0] + (target[0] - mouth[0]) * f2,
        mouth[1] + (target[1] - mouth[1]) * f2,
      ];
      const connector = [round(mouth), round(tip)];
      if (f.geometry.type === "LineString") {
        f.geometry = { type: "MultiLineString", coordinates: [f.geometry.coordinates, connector] };
      } else {
        f.geometry.coordinates.push(connector);
      }
      log.push(
        `${f.properties.name}: +${Math.round(best)} km -> [${target[0].toFixed(1)}, ${target[1].toFixed(1)}]`
      );
    }
  }
  return log;
}

/**
 * The Great Lakes as inert scenery features (`context: true`), cloned from the
 * built water pool so the geometry is shared. Appended to the mountains pool so
 * they're drawn — but never quizzed — on the Mountains · North America map.
 */
export function greatLakesContext(waterPool) {
  const names = new Set(GREAT_LAKES.map(norm));
  return waterPool.features
    .filter((f) => f.properties.hierarchy[1] === "NORTH_AMERICA" && names.has(norm(f.properties.name)))
    .map((f) => ({ ...f, properties: { ...f.properties, context: true } }));
}

// ---- manifest rows ----------------------------------------------------------

/** A continent's *quizzable* features (excludes inert scenery like the Great Lakes). */
function continentFeatures(features, cont) {
  return features.filter((f) => f.properties.hierarchy[1] === cont && !f.properties.context);
}

/** Counts a continent's quizzable features. */
function countIn(features, cont) {
  return continentFeatures(features, cont).length;
}

/**
 * Manifest rows for one natural variant: a World map (its own file, no focus)
 * plus one map per continent that carries any features (scoped by `focus`).
 */
function variantRegions({ key, idBase, worldTitle, worldId, poolFile, worldFile, pool, world, adminLevel, keywords }) {
  const rows = [
    {
      id: worldId,
      title: worldTitle,
      file: worldFile,
      adminLevel,
      projection: "naturalEarth1",
      rotate: centroidRotate(world.features),
      count: world.features.length,
      pursuits: [key],
      keywords: [...keywords, "world"],
    },
  ];
  for (const { slug: cont, name, id } of CONTINENTS) {
    const feats = continentFeatures(pool.features, cont);
    if (feats.length === 0) continue;
    rows.push({
      id: `${idBase}-${id}`,
      title: name,
      file: poolFile,
      adminLevel,
      projection: "naturalEarth1",
      rotate: centroidRotate(feats),
      focus: cont,
      count: countIn(pool.features, cont),
      pursuits: [key],
      keywords: [...keywords, "continent"],
    });
  }
  return rows;
}

/** All Natural Features manifest rows (mountains then water). */
export function naturalRegions(mountains, water) {
  return [
    ...variantRegions({
      key: "natural:mountains",
      idBase: "mountains",
      worldId: "mountains",
      worldTitle: "The Whole World",
      poolFile: "geometry/mountains.json",
      worldFile: "geometry/mountains-world.json",
      pool: mountains.pool,
      world: mountains.world,
      adminLevel: "PEAK",
      keywords: ["mountains", "peaks", "summits"],
    }),
    ...variantRegions({
      key: "natural:water",
      idBase: "water",
      worldId: "water",
      worldTitle: "The Whole World",
      poolFile: "geometry/water.json",
      worldFile: "geometry/water-world.json",
      pool: water.pool,
      world: water.world,
      adminLevel: "WATER_BODY",
      keywords: ["water", "rivers", "lakes", "gulfs"],
    }),
  ];
}
