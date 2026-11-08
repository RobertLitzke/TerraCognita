// =============================================================================
// capitals.mjs — the curated seats of government behind the Capitals pursuit
//
// Natural Earth flags national capitals (ADM0CAP) and admin-1 capitals, but not
// well enough to quiz from: it carries no capital at all for most territories,
// names several seats where a country splits its government (South Africa,
// Bolivia), lags behind moves (Burundi -> Gitega, Kazakhstan -> Astana), and its
// admin-1 capitals don't line up with our dissolved sub-country sets. So *which
// city is the capital* is curated here, by hand, and Natural Earth's populated
// places are consulted only for *where it stands* (a [lon, lat] for the star the
// map drops on a solved realm).
//
// Each table is keyed by the feature id the geometry uses. An entry is either a
// bare name or an object:
//
//   name   the capital as prompted and listed in the roll
//   alts   other accepted names/spellings, and the other seats of a split
//          government ("Kiev" for Kyiv; "Cape Town" for Pretoria). Typing one
//          surfaces the entry in the name picker.
//   ne     Natural Earth's own label for the place, when it's neither `name` nor
//          a legitimate alternate ("Andorra" for Andorra la Vella). Used only to
//          find the coordinates; never shown or accepted as an answer.
//   at     [lon, lat], given by hand when Natural Earth has no such place.
//   far    true when the capital really does lie well outside the realm as we
//          draw it, to waive the check that would otherwise call it a mistake.
//
// A feature with no entry simply has no capital: the pursuit sets it aside
// (Antarctica, Hong Kong, the Paracel Islands). A sub-country set with no table
// at all isn't offered under the pursuit — the UK's statistical regions have no
// seats, and every Portuguese district is named for its own.
//
// applyCapitals() stamps the result onto features as `properties.capital`. It's
// called by build-data.mjs on a full rebuild and by apply-capitals.mjs (`npm run
// build:capitals`), which patches the committed geometry in place.
// =============================================================================

import { geoContains, geoDistance } from "d3-geo";

/** National capitals, keyed by the country id in world.json (ISO 3166-1 alpha-2). */
export const NATIONAL_CAPITALS = {
  AD: { name: "Andorra la Vella", ne: "Andorra" },
  AE: "Abu Dhabi",
  AF: "Kabul",
  AG: { name: "St. John's", alts: ["Saint John's"] },
  AL: "Tirana",
  AM: "Yerevan",
  AO: "Luanda",
  AR: "Buenos Aires",
  AT: { name: "Vienna", alts: ["Wien"] },
  AU: "Canberra",
  AZ: "Baku",
  BA: "Sarajevo",
  BB: "Bridgetown",
  BD: "Dhaka",
  BE: { name: "Brussels", alts: ["Bruxelles"] },
  BF: "Ouagadougou",
  BG: "Sofia",
  BH: "Manama",
  // Gitega has been the political capital since 2019; Bujumbura the economic one.
  BI: { name: "Gitega", alts: ["Bujumbura"] },
  BJ: { name: "Porto-Novo", alts: ["Cotonou"] },
  BN: "Bandar Seri Begawan",
  // Sucre is the constitutional capital; La Paz seats the government.
  BO: { name: "Sucre", alts: ["La Paz"] },
  BR: "Brasília",
  BS: "Nassau",
  BT: "Thimphu",
  BW: "Gaborone",
  BY: "Minsk",
  BZ: "Belmopan",
  CA: "Ottawa",
  CD: "Kinshasa",
  CF: "Bangui",
  CG: "Brazzaville",
  CH: { name: "Bern", alts: ["Berne"] },
  CI: { name: "Yamoussoukro", alts: ["Abidjan"] },
  CL: "Santiago",
  CM: "Yaoundé",
  CN: { name: "Beijing", alts: ["Peking"] },
  CO: "Bogotá",
  CR: "San José",
  CU: { name: "Havana", alts: ["La Habana"] },
  CV: "Praia",
  CY: "Nicosia",
  CZ: { name: "Prague", alts: ["Praha"] },
  DE: "Berlin",
  DJ: { name: "Djibouti", alts: ["Djibouti City"] },
  DK: { name: "Copenhagen", alts: ["København"] },
  DM: "Roseau",
  DO: "Santo Domingo",
  DZ: "Algiers",
  EC: "Quito",
  EE: "Tallinn",
  EG: "Cairo",
  // Natural Earth draws only the land east of the berm as Western Sahara; the
  // claimed capital lies in the Moroccan-held west, outside the realm as drawn.
  EH: { name: "Laayoune", alts: ["El Aaiún"], far: true },
  ER: "Asmara",
  ES: "Madrid",
  ET: "Addis Ababa",
  FI: "Helsinki",
  FJ: "Suva",
  FM: "Palikir",
  FR: "Paris",
  GA: "Libreville",
  GB: "London",
  GD: { name: "St. George's", alts: ["Saint George's"] },
  GE: "Tbilisi",
  GH: "Accra",
  GM: "Banjul",
  GN: "Conakry",
  GQ: { name: "Malabo", alts: ["Ciudad de la Paz"] },
  GR: "Athens",
  GT: "Guatemala City",
  GW: "Bissau",
  GY: "Georgetown",
  HN: "Tegucigalpa",
  HR: "Zagreb",
  HT: "Port-au-Prince",
  HU: "Budapest",
  ID: { name: "Jakarta", alts: ["Nusantara"] },
  IE: "Dublin",
  IL: { name: "Jerusalem", alts: ["Tel Aviv"] },
  IN: { name: "New Delhi", alts: ["Delhi"] },
  IQ: "Baghdad",
  IR: "Tehran",
  IS: "Reykjavík",
  IT: { name: "Rome", alts: ["Roma"] },
  JM: "Kingston",
  JO: "Amman",
  JP: "Tokyo",
  KE: "Nairobi",
  KG: "Bishkek",
  KH: "Phnom Penh",
  KI: { name: "South Tarawa", alts: ["Tarawa"] },
  KM: "Moroni",
  KN: "Basseterre",
  KP: "Pyongyang",
  KR: "Seoul",
  KW: { name: "Kuwait City", alts: ["Kuwait"] },
  KZ: { name: "Astana", alts: ["Nur-Sultan"] },
  LA: "Vientiane",
  LB: "Beirut",
  LC: "Castries",
  LI: "Vaduz",
  // Kotte is the official (legislative) capital; Colombo the executive one.
  LK: { name: "Sri Jayawardenepura Kotte", alts: ["Colombo", "Kotte"] },
  LR: "Monrovia",
  LS: "Maseru",
  LT: "Vilnius",
  LU: { name: "Luxembourg", alts: ["Luxembourg City"] },
  LV: "Riga",
  LY: "Tripoli",
  MA: "Rabat",
  MC: { name: "Monaco", alts: ["Monaco-Ville"] },
  MD: { name: "Chișinău", alts: ["Kishinev"] },
  ME: "Podgorica",
  MG: "Antananarivo",
  MH: "Majuro",
  MK: "Skopje",
  ML: "Bamako",
  MM: { name: "Naypyidaw", alts: ["Nay Pyi Taw", "Naypyitaw"] },
  MN: { name: "Ulaanbaatar", alts: ["Ulan Bator"] },
  MR: "Nouakchott",
  MT: "Valletta",
  MU: "Port Louis",
  MV: "Malé",
  MW: "Lilongwe",
  MX: { name: "Mexico City", alts: ["Ciudad de México"] },
  MY: { name: "Kuala Lumpur", alts: ["Putrajaya"] },
  MZ: "Maputo",
  NA: "Windhoek",
  NE: "Niamey",
  NG: "Abuja",
  NI: "Managua",
  NL: { name: "Amsterdam", alts: ["The Hague"] },
  NO: "Oslo",
  NP: "Kathmandu",
  // Nauru names no capital; Yaren district seats the government.
  NR: { name: "Yaren", at: [166.921, -0.547] },
  NZ: "Wellington",
  OM: "Muscat",
  PA: { name: "Panama City", alts: ["Panama"] },
  PE: "Lima",
  PG: "Port Moresby",
  PH: "Manila",
  PK: "Islamabad",
  PL: { name: "Warsaw", alts: ["Warszawa"] },
  PT: { name: "Lisbon", alts: ["Lisboa"] },
  PW: { name: "Ngerulmud", alts: ["Melekeok"] },
  PY: "Asunción",
  QA: "Doha",
  RO: "Bucharest",
  RS: "Belgrade",
  RU: { name: "Moscow", alts: ["Moskva"] },
  RW: "Kigali",
  SA: "Riyadh",
  SB: "Honiara",
  SC: "Victoria",
  SD: "Khartoum",
  SE: "Stockholm",
  SG: "Singapore",
  SI: "Ljubljana",
  SK: "Bratislava",
  SL: "Freetown",
  SM: "San Marino",
  SN: "Dakar",
  SO: "Mogadishu",
  SR: "Paramaribo",
  SS: "Juba",
  ST: "São Tomé",
  SV: "San Salvador",
  SY: "Damascus",
  SZ: { name: "Mbabane", alts: ["Lobamba"] },
  TD: "N'Djamena",
  TG: "Lomé",
  TH: { name: "Bangkok", alts: ["Krung Thep"] },
  TJ: "Dushanbe",
  TL: "Dili",
  TM: "Ashgabat",
  TN: "Tunis",
  TO: "Nuku'alofa",
  TR: "Ankara",
  TT: "Port of Spain",
  TV: "Funafuti",
  TW: "Taipei",
  // Dodoma is the official capital; Dar es Salaam the old one and largest city.
  TZ: { name: "Dodoma", alts: ["Dar es Salaam"] },
  UA: { name: "Kyiv", alts: ["Kiev"] },
  UG: "Kampala",
  US: { name: "Washington, D.C.", alts: ["Washington", "Washington DC"] },
  UY: "Montevideo",
  UZ: "Tashkent",
  VA: "Vatican City",
  VC: "Kingstown",
  VE: "Caracas",
  VN: "Hanoi",
  VU: "Port Vila",
  WS: "Apia",
  XK: { name: "Pristina", alts: ["Prishtina"] },
  YE: { name: "Sanaa", alts: ["Sana'a", "Aden"] },
  // Three seats: Pretoria (executive), Cape Town (legislative), Bloemfontein (judicial).
  ZA: { name: "Pretoria", alts: ["Cape Town", "Bloemfontein", "Tshwane"] },
  ZM: "Lusaka",
  ZW: "Harare",

  // Unrecognised states Natural Earth draws as their own realms (no ISO code).
  SOMALILAND: "Hargeisa",
  TURKISH_REPU: { name: "North Nicosia", alts: ["Lefkoşa"], at: [33.364, 35.19] },

  // Dependencies and territories (only in play with "Include Territories").
  AI: { name: "The Valley", at: [-63.052, 18.217] },
  AS: "Pago Pago",
  AW: "Oranjestad",
  AX: "Mariehamn",
  BL: { name: "Gustavia", at: [-62.85, 17.896] },
  BM: "Hamilton",
  CK: "Avarua",
  CW: "Willemstad",
  FK: { name: "Stanley", alts: ["Port Stanley"] },
  FO: "Tórshavn",
  GF: "Cayenne",
  GG: { name: "Saint Peter Port", alts: ["St. Peter Port"], at: [-2.537, 49.455] },
  GL: { name: "Nuuk", alts: ["Godthåb"] },
  GP: "Basse-Terre",
  GS: { name: "King Edward Point", alts: ["Grytviken"] },
  GU: { name: "Hagåtña", alts: ["Agana"] },
  IM: "Douglas",
  JE: { name: "Saint Helier", alts: ["St. Helier"], at: [-2.105, 49.187] },
  KY: "George Town",
  MF: { name: "Marigot", at: [-63.083, 18.068] },
  MP: { name: "Saipan", alts: ["Capitol Hill"] },
  MQ: "Fort-de-France",
  // Plymouth, the capital in law, lies buried under ash; Brades seats the government.
  MS: { name: "Brades", alts: ["Plymouth"], at: [-62.21, 16.793] },
  NC: "Nouméa",
  NF: { name: "Kingston", at: [167.966, -29.056] },
  NU: "Alofi",
  PF: "Papeete",
  PM: { name: "Saint-Pierre", at: [-56.174, 46.778] },
  // Only Henderson Island survives in our outline; Adamstown is on Pitcairn itself.
  PN: { name: "Adamstown", at: [-130.101, -25.066], far: true },
  PR: "San Juan",
  PS: { name: "Ramallah", alts: ["East Jerusalem"] },
  RE: "Saint-Denis",
  SH: { name: "Jamestown", at: [-5.717, -15.925] },
  SX: { name: "Philipsburg", at: [-63.046, 18.024] },
  TC: { name: "Cockburn Town", at: [-71.139, 21.461] },
  TF: { name: "Port-aux-Français", at: [70.219, -49.35] },
  VG: { name: "Road Town", at: [-64.62, 18.428] },
  VI: { name: "Charlotte Amalie", at: [-64.931, 18.342] },
  // Only Futuna survives in our outline; Mata-Utu is on Wallis, 230 km off.
  WF: { name: "Mata-Utu", alts: ["Matāʻutu"], at: [-176.174, -13.282], far: true },
};

/**
 * Sub-country capitals, keyed by dataset id (see ADMIN1_COUNTRIES in
 * build-data.mjs) and then by feature id. A set listed here is offered under
 * the Capitals pursuit; a set left out isn't.
 */
export const SUBNATIONAL_CAPITALS = {
  "us-states": {
    AL: "Montgomery", AK: "Juneau", AZ: "Phoenix", AR: "Little Rock", CA: "Sacramento",
    CO: "Denver", CT: "Hartford", DE: "Dover", FL: "Tallahassee", GA: "Atlanta",
    HI: "Honolulu", ID: "Boise", IL: "Springfield", IN: "Indianapolis", IA: "Des Moines",
    KS: "Topeka", KY: "Frankfort", LA: "Baton Rouge", ME: "Augusta", MD: "Annapolis",
    MA: "Boston", MI: "Lansing", MN: { name: "Saint Paul", alts: ["St. Paul"] },
    MS: "Jackson", MO: "Jefferson City", MT: "Helena", NE: "Lincoln", NV: "Carson City",
    NH: "Concord", NJ: "Trenton", NM: "Santa Fe", NY: "Albany", NC: "Raleigh",
    ND: "Bismarck", OH: "Columbus", OK: "Oklahoma City", OR: "Salem", PA: "Harrisburg",
    RI: "Providence", SC: "Columbia", SD: "Pierre", TN: "Nashville", TX: "Austin",
    UT: "Salt Lake City", VT: "Montpelier", VA: "Richmond", WA: "Olympia",
    WV: "Charleston", WI: "Madison", WY: "Cheyenne",
  },

  "br-states": {
    AC: "Rio Branco", AL: "Maceió", AM: "Manaus", AP: "Macapá", BA: "Salvador",
    CE: "Fortaleza", DF: "Brasília", ES: "Vitória", GO: "Goiânia", MA: "São Luís",
    MG: "Belo Horizonte", MS: "Campo Grande", MT: "Cuiabá", PA: "Belém",
    PB: "João Pessoa", PE: "Recife", PI: "Teresina", PR: "Curitiba",
    RJ: "Rio de Janeiro", RN: "Natal", RO: "Porto Velho", RR: "Boa Vista",
    RS: "Porto Alegre", SC: "Florianópolis", SE: "Aracaju", SP: "São Paulo", TO: "Palmas",
  },

  "ca-provinces": {
    AB: "Edmonton", BC: "Victoria", MB: "Winnipeg", NB: "Fredericton",
    NL: { name: "St. John's", alts: ["Saint John's"] },
    NS: "Halifax", NT: "Yellowknife", NU: "Iqaluit", ON: "Toronto", PE: "Charlottetown",
    QC: { name: "Quebec City", alts: ["Québec"] },
    SK: "Regina", YT: "Whitehorse",
  },

  // The Paracel Islands (X01~) are drawn in this set but seat no government.
  "cn-provinces": {
    AH: "Hefei", BJ: "Beijing", CQ: "Chongqing", FJ: "Fuzhou",
    GD: { name: "Guangzhou", alts: ["Canton"] },
    GS: "Lanzhou", GX: "Nanning", GZ: "Guiyang", HA: "Haikou", HB: "Shijiazhuang",
    HE: "Zhengzhou", HL: "Harbin", HN: "Changsha", HU: "Wuhan", JL: "Changchun",
    JS: "Nanjing", JX: "Nanchang", LN: { name: "Shenyang", ne: "Shenyeng" },
    NM: "Hohhot", NX: "Yinchuan", QH: "Xining", SA: { name: "Xi'an", alts: ["Xian"] },
    SC: "Chengdu", SD: "Jinan", SH: "Shanghai", SX: "Taiyuan", TJ: "Tianjin",
    XJ: "Ürümqi", XZ: "Lhasa", YN: "Kunming", ZJ: "Hangzhou",
  },

  // Cundinamarca is governed from Bogotá, which is its own district (DC).
  "co-departments": {
    AM: "Leticia", AN: "Medellín", AR: "Arauca", AT: "Barranquilla", BL: "Cartagena",
    BY: "Tunja", CA: "Popayán", CE: "Valledupar", CH: "Quibdó", CL: "Manizales",
    CO: "Montería", CQ: "Florencia", CS: "Yopal", CU: "Bogotá", DC: "Bogotá",
    GN: { name: "Inírida", alts: ["Puerto Inírida"] },
    GV: "San José del Guaviare", HU: "Neiva", LG: "Riohacha", MA: "Santa Marta",
    ME: "Villavicencio", NA: "Pasto", NS: "Cúcuta", PU: "Mocoa", QD: "Armenia",
    RI: "Pereira", SA: "San Andrés", ST: "Bucaramanga", SU: "Sincelejo", TO: "Ibagué",
    VC: "Cali", VD: "Puerto Carreño", VP: "Mitú",
  },

  "de-states": {
    BB: "Potsdam", BE: "Berlin", BW: "Stuttgart", BY: { name: "Munich", alts: ["München"] },
    HB: "Bremen", HE: "Wiesbaden", HH: "Hamburg", MV: "Schwerin",
    NI: { name: "Hanover", alts: ["Hannover"] },
    NW: "Düsseldorf", RP: "Mainz", SH: "Kiel", SL: "Saarbrücken", SN: "Dresden",
    ST: "Magdeburg", TH: "Erfurt",
  },

  // The Canaries share their capital between two cities.
  "es-communities": {
    ANDALUC_A: { name: "Seville", alts: ["Sevilla"] },
    ARAG_N: { name: "Zaragoza", alts: ["Saragossa"] },
    ASTURIAS: "Oviedo",
    CANARY_IS: {
      name: "Santa Cruz de Tenerife",
      alts: ["Las Palmas de Gran Canaria", "Las Palmas"],
    },
    CANTABRIA: "Santander", CASTILLA_LA_: "Toledo", CASTILLA_Y_L: "Valladolid",
    CATALU_A: "Barcelona", CEUTA: "Ceuta", EXTREMADURA: "Mérida", FORAL_DE_NAV: "Pamplona",
    GALICIA: "Santiago de Compostela",
    ISLAS_BALEAR: { name: "Palma", alts: ["Palma de Mallorca"] },
    LA_RIOJA: "Logroño", MADRID: "Madrid", MELILLA: "Melilla", MURCIA: "Murcia",
    PA_S_VASCO: { name: "Vitoria-Gasteiz", alts: ["Vitoria"] },
    VALENCIANA: "Valencia",
  },

  "fr-regions": {
    AUVERGNE_RH_: "Lyon", BOURGOGNE_FR: "Dijon", BRETAGNE: "Rennes",
    CENTRE_VAL_D: "Orléans", CORSE: "Ajaccio", GRAND_EST: "Strasbourg",
    HAUTS_DE_FRA: "Lille", LE_DE_FRANCE: "Paris", NORMANDIE: "Rouen",
    NOUVELLE_AQU: "Bordeaux", OCCITANIE: "Toulouse", PAYS_DE_LA_L: "Nantes",
    PROVENCE_ALP: "Marseille",
  },

  "id-provinces": {
    AC: "Banda Aceh", BA: "Denpasar",
    BB: { name: "Pangkal Pinang", alts: ["Pangkalpinang"] },
    BE: "Bengkulu", BT: "Serang", GO: "Gorontalo", IB: "Manokwari", JA: "Jambi",
    JI: "Surabaya", JK: "Jakarta", JR: "Bandung", JT: "Semarang", KB: "Pontianak",
    KI: "Samarinda", KR: { name: "Tanjung Pinang", alts: ["Tanjungpinang"] },
    // The seat moved from Banjarmasin to Banjarbaru in 2022.
    KS: { name: "Banjarbaru", alts: ["Banjarmasin"], at: [114.831, -3.442] },
    KT: { name: "Palangka Raya", alts: ["Palangkaraya"] },
    LA: "Bandar Lampung", MA: "Ambon", MU: { name: "Sofifi", alts: ["Ternate"] },
    NB: "Mataram", NT: "Kupang", PA: "Jayapura", RI: "Pekanbaru", SB: "Padang",
    SE: "Makassar", SG: "Kendari", SL: "Palembang",
    SR: { name: "Mamuju", at: [118.889, -2.681] }, ST: "Palu",
    SU: "Medan", SW: "Manado", YO: "Yogyakarta",
  },

  // Punjab and Haryana are both governed from Chandigarh, itself a union territory.
  "in-states": {
    AN: { name: "Port Blair", alts: ["Sri Vijaya Puram"] },
    AP: "Amaravati", AR: "Itanagar", AS: "Dispur", BR: "Patna", CH: "Chandigarh",
    CT: "Raipur", DH: "Daman", DL: { name: "New Delhi", alts: ["Delhi"] },
    GA: "Panaji", GJ: "Gandhinagar", HP: { name: "Shimla", alts: ["Simla"] },
    HR: "Chandigarh", JH: "Ranchi", JK: { name: "Srinagar", alts: ["Jammu"] },
    KA: { name: "Bengaluru", alts: ["Bangalore"] },
    KL: { name: "Thiruvananthapuram", alts: ["Trivandrum"] },
    LA: { name: "Leh", alts: ["Kargil"] },
    // Our simplified Lakshadweep keeps only a few far-flung atolls; Kavaratti's isn't one.
    LD: { name: "Kavaratti", far: true }, MH: { name: "Mumbai", alts: ["Bombay"] },
    ML: "Shillong", MN: "Imphal", MP: "Bhopal", MZ: "Aizawl", NL: "Kohima",
    OR: "Bhubaneswar", PB: "Chandigarh",
    PY: { name: "Puducherry", alts: ["Pondicherry"] },
    RJ: "Jaipur", SK: "Gangtok", TG: "Hyderabad", TN: { name: "Chennai", alts: ["Madras"] },
    TR: "Agartala", UP: "Lucknow", UT: { name: "Dehradun", alts: ["Dehra Dun"] },
    WB: { name: "Kolkata", alts: ["Calcutta"] },
  },

  "jp-prefectures": {
    10: "Maebashi", 42: "Nagasaki", 46: "Kagoshima", 47: "Naha", AI: "Nagoya",
    AK: "Akita", AO: "Aomori", CH: { name: "Chiba", at: [140.123, 35.605] },
    EH: "Matsuyama", FI: "Fukui",
    FO: "Fukuoka", FS: "Fukushima", GF: "Gifu", HG: "Kobe", HK: "Sapporo",
    HS: "Hiroshima", IB: "Mito", IS: "Kanazawa", IW: "Morioka", KC: "Kochi",
    KG: "Takamatsu", KM: "Kumamoto", KN: "Yokohama", KY: "Kyoto", ME: "Tsu",
    MG: "Sendai", MZ: "Miyazaki", NI: "Niigata", NN: "Nagano",
    NR: { name: "Nara", at: [135.805, 34.685] },
    OS: "Osaka", OT: "Oita", OY: "Okayama", SG: { name: "Saga", at: [130.299, 33.249] },
    SH: "Otsu", SM: "Matsue", ST: { name: "Saitama", at: [139.649, 35.861] }, SZ: "Shizuoka", TC: "Utsunomiya", TK: "Tokyo", TS: "Tokushima",
    TT: "Tottori", TY: "Toyama", WK: "Wakayama",
    YC: { name: "Yamaguchi", at: [131.471, 34.186] }, YN: "Kofu",
    YT: "Yamagata",
  },

  "mx-states": {
    AG: "Aguascalientes", BC: "Mexicali", BS: "La Paz", CH: "Chihuahua", CL: "Colima",
    CM: "Campeche", CO: "Saltillo", CS: "Tuxtla Gutiérrez",
    DF: { name: "Mexico City", alts: ["Ciudad de México"] },
    DG: "Durango", GJ: "Guanajuato", GR: "Chilpancingo", HG: "Pachuca",
    JA: "Guadalajara", MI: "Morelia", MO: "Cuernavaca", MX: "Toluca", NA: "Tepic",
    NL: "Monterrey", OA: "Oaxaca", PU: "Puebla", QR: "Chetumal", QT: "Querétaro",
    SI: "Culiacán", SL: "San Luis Potosí", SO: "Hermosillo", TB: "Villahermosa",
    TL: "Tlaxcala", TM: "Ciudad Victoria", VE: { name: "Xalapa", alts: ["Jalapa"] },
    YU: "Mérida", ZA: "Zacatecas",
  },

  "ru-federal-subjects": {
    AD: "Maykop", AL: "Barnaul", AM: "Blagoveshchensk",
    AR: { name: "Arkhangelsk", alts: ["Archangel"] },
    AS: "Astrakhan", BK: "Ufa", BL: "Belgorod", BR: "Bryansk", BU: "Ulan-Ude",
    CK: "Anadyr", CL: "Chelyabinsk", CN: "Grozny", CT: "Chita", CV: "Cheboksary",
    DA: "Makhachkala", GA: "Gorno-Altaysk",
    // Magas replaced Nazran as Ingushetia's capital in 2000.
    IN: { name: "Magas", alts: ["Nazran"], at: [44.805, 43.167] },
    IR: "Irkutsk", IV: "Ivanovo", KA: "Petropavlovsk-Kamchatsky", KB: "Nalchik",
    KC: "Cherkessk", KD: "Krasnodar", KE: "Kemerovo", KG: "Kaluga", KH: "Khabarovsk",
    KI: "Petrozavodsk", KK: "Abakan", KL: "Elista", KM: "Khanty-Mansiysk",
    KN: "Kaliningrad", KO: "Syktyvkar", KR: "Simferopol", KS: "Kursk", KT: "Kostroma",
    KU: "Kurgan", KV: "Kirov", KY: "Krasnoyarsk",
    // Leningrad Oblast named Gatchina its capital in 2021; it was long run from St. Petersburg.
    LN: { name: "Gatchina", alts: ["Saint Petersburg"], at: [30.128, 59.565] },
    LP: "Lipetsk", ME: "Yoshkar-Ola", MG: "Magadan", MM: "Murmansk", MR: "Saransk",
    // Moscow Oblast's government sits in Krasnogorsk, just outside the federal city.
    MS: { name: "Krasnogorsk", alts: ["Moscow"], at: [37.33, 55.822] },
    MW: "Moscow", NG: { name: "Veliky Novgorod", alts: ["Novgorod"], ne: "Velikiy Novgorod" },
    NN: "Naryan-Mar", NO: "Vladikavkaz", NS: "Novosibirsk", NZ: "Nizhny Novgorod",
    OB: "Orenburg", OL: { name: "Oryol", alts: ["Orel"] }, OM: "Omsk", PE: "Perm",
    PR: "Vladivostok", PS: "Pskov", PZ: "Penza",
    RO: { name: "Rostov-on-Don", alts: ["Rostov"] },
    RZ: "Ryazan", SA: "Samara", SC: "Sevastopol", SK: "Yakutsk", SL: "Yuzhno-Sakhalinsk",
    SM: "Smolensk", SP: { name: "Saint Petersburg", alts: ["St. Petersburg"] },
    SR: "Saratov", ST: "Stavropol", SV: "Yekaterinburg", TB: "Tambov", TL: "Tula",
    TO: "Tomsk", TT: "Kazan", TU: "Kyzyl", TV: "Tver", TY: "Tyumen", UD: "Izhevsk",
    UL: "Ulyanovsk", VG: "Volgograd", VL: "Vladimir", VO: "Vologda", VR: "Voronezh",
    YN: "Salekhard", YS: "Yaroslavl", YV: "Birobidzhan",
  },
};

// ---- locating a capital ------------------------------------------------------

/**
 * How far (km) a capital may sit from its realm's outline and still be taken as
 * "there". Our geometry is heavily simplified, so a coastal or border capital
 * routinely lands just outside its own polygon, and a few are seated in a
 * neighbouring enclave (Bogotá for Cundinamarca, Chandigarh for Punjab). Tight
 * enough that a same-named city elsewhere in the country never qualifies.
 */
const MAX_OFFSET_KM = 80;
const EARTH_RADIUS_KM = 6371;

/** Folds a place name for comparison: accents, case, and punctuation dropped. */
function fold(name) {
  return String(name ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .map((t) => (t === "saint" ? "st" : t))
    .join(" ");
}

/** Every name Natural Earth gives a populated place, folded. */
function placeKeys(props) {
  const names = [props.NAME, props.NAMEASCII, props.NAMEPAR, props.MEGANAME, props.LS_NAME];
  for (const alt of String(props.NAMEALT ?? "").split(/[|,;]/)) names.push(alt);
  return new Set(names.map(fold).filter(Boolean));
}

/**
 * Indexes Natural Earth's populated places by folded name, so each capital is a
 * lookup rather than a scan of ~7k points. Build once, pass to applyCapitals.
 */
export function indexPlaces(placesFc) {
  const index = new Map();
  for (const f of placesFc.features) {
    if (f.geometry?.type !== "Point") continue;
    for (const key of placeKeys(f.properties)) {
      const list = index.get(key);
      if (list) list.push(f.geometry.coordinates);
      else index.set(key, [f.geometry.coordinates]);
    }
  }
  return index;
}

/** Km from a point to a feature: 0 inside it, else to its nearest vertex. */
function offsetKm(feature, lonlat) {
  if (geoContains(feature, lonlat)) return 0;
  let best = Infinity;
  const walk = (c) => {
    if (typeof c[0] === "number") {
      const d = geoDistance(lonlat, c);
      if (d < best) best = d;
    } else c.forEach(walk);
  };
  walk(feature.geometry.coordinates);
  return best * EARTH_RADIUS_KM;
}

const round3 = (n) => Number(n.toFixed(3));

/**
 * Stamps `properties.capital` ({ name, names?, at }) onto every feature the
 * table names, and clears it from the rest (so a re-run after an entry is
 * removed leaves nothing stale). Coordinates come from the entry's own `at`, or
 * from the Natural Earth place bearing one of its names that lies nearest the
 * feature. Throws — listing every problem at once — if the table names a feature
 * the set doesn't have, or a capital can't be placed on or beside its realm.
 *
 * Returns the names of the features left without a capital, for the build log.
 */
export function applyCapitals(fc, table, placeIndex, label) {
  const problems = [];
  const without = [];
  const ids = new Set(fc.features.map((f) => f.properties.id));
  for (const id of Object.keys(table)) {
    if (!ids.has(id)) problems.push(`"${id}" is not a feature id in ${label}`);
  }

  for (const f of fc.features) {
    const p = f.properties;
    delete p.capital;
    const raw = table[p.id];
    if (!raw) {
      without.push(p.name);
      continue;
    }
    const entry = typeof raw === "string" ? { name: raw } : raw;
    const alts = entry.alts ?? [];

    // The capital's own name is tried before any alternate: an alternate is often
    // a *different* city (the other seat of a split government), and must not win
    // just because the simplified outline happens to contain it.
    const limit = entry.far ? Infinity : MAX_OFFSET_KM;
    let at = entry.at;
    let offset = at ? offsetKm(f, at) : Infinity;
    for (const names of at ? [] : [[entry.name, entry.ne], alts]) {
      for (const key of new Set(names.map(fold).filter(Boolean))) {
        for (const lonlat of placeIndex.get(key) ?? []) {
          const d = offsetKm(f, lonlat);
          if (d < offset) {
            offset = d;
            at = lonlat;
          }
        }
      }
      if (offset <= limit) break;
    }
    if (!at) {
      problems.push(`${p.name} (${p.id}): no Natural Earth place named "${entry.name}" — give it an \`at\``);
      continue;
    }
    if (offset > limit) {
      problems.push(
        `${p.name} (${p.id}): "${entry.name}" lies ${Math.round(offset)} km from its realm — ` +
          `wrong city, a wrong \`at\`, or one to mark \`far\`?`
      );
      continue;
    }

    p.capital = {
      name: entry.name,
      ...(alts.length ? { names: alts } : {}),
      at: [round3(at[0]), round3(at[1])],
    };
  }

  if (problems.length) {
    throw new Error(`Capitals for ${label}:\n  - ${problems.join("\n  - ")}`);
  }
  return without;
}
