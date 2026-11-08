// =============================================================================
// build-data.mjs  (dev-only, run with: npm run build:data)
//
// Fetches public-domain Natural Earth geometry, reshapes each feature into our
// PlaceProperties schema, and writes:
//   - data/geometry/world.json       (countries)
//   - data/geometry/us-states.json   (US states)
//   - data/manifest.json
//   - src/core/countries.ts          (Country enum, from the ISO 3166-1 list)
//
// The large GeoJSON is downloaded and written here so it never has to be pasted
// into source by hand. Outputs are committed; the runtime has no data-build dep.
//
// ── Fixing the data: do it HERE, never in the generated files ────────────────
// Everything under data/geometry/, data/manifest.json, and src/core/countries.ts
// is regenerated from scratch by this script. A hand-edit to those files (e.g.
// correcting a wrong region code) works until the next `npm run build:data`,
// which silently overwrites it. So every correction belongs in source data —
// in one of the override tables below — where it re-applies on every rebuild:
//
//   Country code / name / alias .... reshapeWorld + COUNTRY_ALIASES
//   Two countries sharing one code ... COUNTRY_ID_FIXES
//   Which continent a country sits on  CONTINENT_OVERRIDES
//   Splitting a bundled feature ...... carveFrenchOverseas / FRENCH_DEPARTMENTS
//   Island-chain nation losing isles   ISLAND_NATIONS (re-sourced from 10m)
//   Which sub-country sets exist, and
//     their filter/dissolve/projection ADMIN1_COUNTRIES
//   A wrong sub-country (admin-1) code  ADMIN1_ID_FIXES
//   The canonical ISO country list ... ISO_ALPHA2
//   City inclusion thresholds ........ CITY_POP_FLOOR / CITY_COUNTRY_MIN
//   A capital (national or state) .... scripts/capitals.mjs
//
// No table fits? Add a new override keyed by the smallest stable thing (ISO code
// or name) rather than patching output — see ADMIN1_ID_FIXES for the pattern.
// A duplicate id within any one dataset — the world included — fails the build
// (assertUniqueIds), so a collision like Berlin/Brandenburg can never silently
// ship again.
// =============================================================================

import { writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import mapshaper from "mapshaper";
import { deriveContinentRegions, deriveCityRegions, centroidRotate } from "./continents.mjs";
import {
  NATIONAL_CAPITALS,
  SUBNATIONAL_CAPITALS,
  applyCapitals,
  indexPlaces,
} from "./capitals.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");

const NE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson";
const SOURCES = {
  // 50m countries (roughly 2x the detail of the old 110m set).
  world: `${NE}/ne_50m_admin_0_countries.geojson`,
  // 10m countries — consulted only for the small island-chain nations (see
  // ISLAND_NATIONS). The 50m set renders their scattered atolls as a single
  // speck (Marshall Islands is one tiny triangle); we pull just those countries
  // from here so every island in the source survives into the quiz.
  world10: `${NE}/ne_10m_admin_0_countries.geojson`,
  // 10m *lakes-clipped* admin-1 units for the whole world: the Great Lakes are
  // cut out, so Michigan and friends come through as proper MultiPolygons
  // instead of one blob bridging the water. We fetch this once and slice each
  // country (US states, Brazil states, Russian federal subjects, …) out of it.
  // Simplified down below to keep each committed file lean.
  admin1: `${NE}/ne_10m_admin_1_states_provinces_lakes.geojson`,
  // 10m populated places: ~7.3k cities as Point features carrying NAME, POP_MAX,
  // ISO_A2/ADM0NAME, ADM0CAP (national-capital flag) and NAMEALT. We keep the
  // larger places (and every capital) for the Population pursuit's Cities set,
  // and read each curated capital's coordinates off them (see capitals.mjs).
  cities: `${NE}/ne_10m_populated_places.geojson`,
};

// Cities kept for the Cities target pool: any place this populous, plus every
// national capital (so each country can always be reached even if its capital
// is small). The bar fills to the sum of whatever's kept.
const CITY_POP_FLOOR = 100000;
// Only surface a per-country Cities region once a country has at least this many
// cities in the kept set — below that a single-nation scope isn't worth a row.
const CITY_COUNTRY_MIN = 3;

// Curated colloquial / alternate country names, keyed by ISO 3166-1 alpha-2.
// Folded through the same normaliser as the official name at match time, so case
// and accents need not be exact here — these cover the *other* names a player
// might type for a land (the matcher has no dropdown to lean on).
const COUNTRY_ALIASES = {
  US: ["US", "USA", "U.S.", "U.S.A.", "America", "United States", "the States"],
  GB: ["UK", "U.K.", "Britain", "Great Britain", "England"],
  BA: ["Bosnia"],
  TT: ["Trinidad"],
  AG: ["Antigua"],
  KN: ["St Kitts", "Saint Kitts"],
  VC: ["St Vincent", "Saint Vincent"],
  KP: ["North Korea", "DPRK"],
  KR: ["South Korea", "Republic of Korea"],
  CD: ["DRC", "Congo-Kinshasa", "Democratic Republic of Congo", "Zaire"],
  CG: ["Congo-Brazzaville"],
  CN: ["China", "PRC", "Mainland China"],
  TW: ["Taiwan", "Republic of China"],
  MM: ["Burma"],
  NL: ["Holland", "The Netherlands"],
  CZ: ["Czechia"],
  CI: ["Cote d'Ivoire", "Côte d'Ivoire"],
  TR: ["Turkey", "Türkiye"],
  AE: ["UAE", "Emirates"],
  VA: ["Vatican", "Holy See"],
  SZ: ["Swaziland"],
  MK: ["Macedonia"],
  TL: ["Timor-Leste"],
  CV: ["Cabo Verde"],
  ST: ["Sao Tome", "Sao Tome and Principe"],
  RU: ["Russian Federation"],
  SY: ["Syrian Arab Republic"],
  IR: ["Persia"],
  LA: ["Lao PDR"],
  TZ: ["United Republic of Tanzania"],
  GM: ["Gambia"],
  BS: ["Bahamas"],
  FM: ["Micronesia"],
};

// Country code corrections, keyed by Natural Earth's English name — the world's
// counterpart to ADMIN1_ID_FIXES. A dependency with no ISO code of its own comes
// through `ISO_A2_EH` wearing its sovereign's, so two uninhabited Australian
// territories both arrived as "AU": three features answering to one id, which is
// a feature's whole identity in play (clicking Australia solved a round asking
// for the Ashmore and Cartier Islands, and setting either territory aside set
// Australia aside with it). Each takes its own Natural Earth ADM0_A3 instead.
const COUNTRY_ID_FIXES = {
  "Australian Indian Ocean Territories": "IOA",
  "Ashmore and Cartier Islands": "ATC",
};

// Visvalingam simplification, as a fraction of vertices to *keep*. Tuned so each
// committed dataset lands at roughly twice the old vertex count — detailed
// enough to read, light enough to ship. NB: `keep-shapes` only stops a whole
// *feature* from vanishing — it does NOT protect the small *parts* of a
// multipart feature, so at this aggression a scattered country still sheds
// islands (Tobago, and most of the Marshall/Solomon atolls, disappear). Island
// nations are therefore re-sourced and simplified part-by-part — see
// buildIslandGeometries / ISLAND_NATIONS.
const SIMPLIFY = {
  world: "22%",
  admin1: "40%",
};

// Output coordinate precision (~110 m). Shared vertices stay coincident.
const PRECISION = 0.001;
const PRECISION_DECIMALS = Math.round(-Math.log10(PRECISION)); // 0.001 -> 3

// ISO 3166-1 alpha-2 — the canonical country set used by the Country enum.
const ISO_ALPHA2 = [
  "AD","AE","AF","AG","AI","AL","AM","AO","AQ","AR","AS","AT","AU","AW","AX","AZ",
  "BA","BB","BD","BE","BF","BG","BH","BI","BJ","BL","BM","BN","BO","BQ","BR","BS","BT","BV","BW","BY","BZ",
  "CA","CC","CD","CF","CG","CH","CI","CK","CL","CM","CN","CO","CR","CU","CV","CW","CX","CY","CZ",
  "DE","DJ","DK","DM","DO","DZ",
  "EC","EE","EG","EH","ER","ES","ET",
  "FI","FJ","FK","FM","FO","FR",
  "GA","GB","GD","GE","GF","GG","GH","GI","GL","GM","GN","GP","GQ","GR","GS","GT","GU","GW","GY",
  "HK","HM","HN","HR","HT","HU",
  "ID","IE","IL","IM","IN","IO","IQ","IR","IS","IT",
  "JE","JM","JO","JP",
  "KE","KG","KH","KI","KM","KN","KP","KR","KW","KY","KZ",
  "LA","LB","LC","LI","LK","LR","LS","LT","LU","LV","LY",
  "MA","MC","MD","ME","MF","MG","MH","MK","ML","MM","MN","MO","MP","MQ","MR","MS","MT","MU","MV","MW","MX","MY","MZ",
  "NA","NC","NE","NF","NG","NI","NL","NO","NP","NR","NU","NZ",
  "OM",
  "PA","PE","PF","PG","PH","PK","PL","PM","PN","PR","PS","PT","PW","PY",
  "QA",
  "RE","RO","RS","RU","RW",
  "SA","SB","SC","SD","SE","SG","SH","SI","SJ","SK","SL","SM","SN","SO","SR","SS","ST","SV","SX","SY","SZ",
  "TC","TD","TF","TG","TH","TJ","TK","TL","TM","TN","TO","TR","TT","TV","TW","TZ",
  "UA","UG","UM","US","UY","UZ",
  "VA","VC","VE","VG","VI","VN","VU",
  "WF","WS",
  "YE","YT",
  "ZA","ZM","ZW",
];

const CONTINENTS = new Set([
  "AFRICA","ANTARCTICA","ASIA","EUROPE","NORTH_AMERICA","OCEANIA","SOUTH_AMERICA",
]);

// Continent assignments we override from Natural Earth's `CONTINENT` field.
// Keyed by ISO alpha-2. These are transcontinental countries placed by the
// side most of their landmass / our quiz convention sits on.
const CONTINENT_OVERRIDES = {
  RU: "ASIA",    // Natural Earth tags Russia as Europe; quiz it under Asia.
  TR: "EUROPE",  // Natural Earth tags Türkiye as Asia; quiz it under Europe.
};

// Small island-chain nations (ISO 3166-1 alpha-2). In the 50m set their many
// islands collapse to one or two specks — Marshall Islands is a single triangle,
// Tobago vanishes from Trinidad & Tobago — which makes them near-impossible to
// find or click. Each listed country is re-sourced from the 10m countries set
// (which carries far more islands) and simplified part-by-part so every island
// survives (see buildIslandGeometries). Pair with the renderer's multi-island
// halo, which wraps the scattered isles in one clickable blob. Single-island
// nations (Nauru, Barbados) don't belong here — they have nothing to scatter.
export const ISLAND_NATIONS = [
  "SB", // Solomon Islands
  "MH", // Marshall Islands
  "TT", // Trinidad and Tobago
  "SC", // Seychelles
  "FM", // Federated States of Micronesia
  "KI", // Kiribati
  "TV", // Tuvalu
  "MV", // Maldives
  "PW", // Palau
  "BS", // Bahamas
  "VU", // Vanuatu
  "KM", // Comoros
  "CV", // Cape Verde
  "ST", // São Tomé and Príncipe
  "AG", // Antigua and Barbuda
  "VC", // Saint Vincent and the Grenadines
  "KN", // Saint Kitts and Nevis
  "TO", // Tonga
  "GD", // Grenada
];

// ---- helpers ----------------------------------------------------------------

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Fetch failed ${res.status} for ${url}`);
  return res.json();
}

/** Reads a property tolerant of UPPER/lower casing used across NE files. */
function get(props, ...candidates) {
  for (const c of candidates) {
    for (const key of [c, c.toUpperCase(), c.toLowerCase()]) {
      const v = props[key];
      if (v !== undefined && v !== null && v !== "") return v;
    }
  }
  return undefined;
}

function slug(s) {
  return (
    String(s || "")
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_")
      .replace(/^_|_$/g, "")
      .slice(0, 12) || "UNK"
  );
}

function feature(id, name, adminLevel, hierarchy, geometry, territory = false, extra = {}) {
  return {
    type: "Feature",
    properties: { id: String(id), name: String(name), adminLevel, hierarchy, territory, ...extra },
    geometry,
  };
}

/** Builds the optional {population, names} extras, dropping empty/zero values. */
function popExtra(population, names) {
  const extra = {};
  const pop = Number(population);
  if (Number.isFinite(pop) && pop > 0) extra.population = Math.round(pop);
  const list = (names ?? []).map((n) => String(n).trim()).filter(Boolean);
  if (list.length) extra.names = Array.from(new Set(list));
  return extra;
}

const norm = (s) => String(s || "").trim().toLowerCase();

/**
 * Simplifies a FeatureCollection with mapshaper (Visvalingam, `keep-shapes` so
 * no polygon is ever dropped) and rounds coordinates to PRECISION. Properties
 * — including our nested `hierarchy` array — survive untouched.
 */
async function simplify(fc, keep) {
  // `gj2008` winding is essential. d3-geo predates RFC 7946 and uses the
  // opposite convention (interior to the *left* of the ring). mapshaper's modern
  // default (RFC 7946, right-hand rule) reads inside-out under d3, which fills
  // each ring's *complement* — a giant blob across the whole globe (and a band
  // across the US under albersUsa). gj2008 keeps the source winding d3 expects.
  const out = await mapshaper.applyCommands(
    `-i in.json -simplify ${keep} keep-shapes -o out.json format=geojson gj2008 precision=${PRECISION}`,
    { "in.json": JSON.stringify(fc) }
  );
  return JSON.parse(out["out.json"]);
}

/** Counts the coordinate pairs in a FeatureCollection (for build logging). */
function vertexCount(fc) {
  let n = 0;
  const walk = (c) => (typeof c[0] === "number" ? n++ : c.forEach(walk));
  for (const f of fc.features) if (f.geometry) walk(f.geometry.coordinates);
  return n;
}

// ---- reshapers --------------------------------------------------------------

function reshapeWorld(fc) {
  const features = fc.features.map((f) => {
    const p = f.properties;
    let code = get(p, "ISO_A2_EH", "ISO_A2");
    if (!code || code === "-99") code = get(p, "ISO_A3_EH", "ISO_A3");
    const name = get(p, "NAME_EN", "NAME", "ADMIN", "NAME_LONG") || "Unknown";
    if (!code || code === "-99") code = slug(name);
    // A correction wins over whatever Natural Earth supplied for the code.
    code = COUNTRY_ID_FIXES[name] ?? code;

    const raw = get(p, "CONTINENT", "REGION_UN");
    const derived = raw
      ? String(raw).toUpperCase().replace(/[^A-Z]+/g, "_").replace(/^_|_$/g, "")
      : undefined;
    const cont = CONTINENT_OVERRIDES[code] ?? derived;
    // A country carries its own code at the tail of its hierarchy ([WORLD, cont,
    // code]) so a focus can scope down to a single nation — used by the cities
    // backdrop. Continent focus still keys off hierarchy[1], unaffected.
    const hierarchy =
      cont && CONTINENTS.has(cont) ? ["WORLD", cont, code] : ["WORLD", code];

    // A dependency/territory is governed by a different sovereign than its own
    // name (Guernsey -> United Kingdom, Greenland -> Denmark). Sovereign states
    // (France -> France) compare equal. Lets the quiz omit them by default.
    const sovereignt = get(p, "SOVEREIGNT");
    const admin = get(p, "ADMIN") || name;
    const territory = !!sovereignt && norm(sovereignt) !== norm(admin);

    const extra = popExtra(get(p, "POP_EST"), COUNTRY_ALIASES[code]);
    return feature(code, name, "COUNTRY", hierarchy, f.geometry, territory, extra);
  });
  return { type: "FeatureCollection", features };
}

// Natural Earth bundles France's overseas departments into the single "France"
// feature. Left in, they drag France's area-weighted centroid out to sea — its
// planted flag lands in Spain — and leave each department unclickable on the
// continent it actually sits on. Carve each into its own territory feature, on
// its real continent. Boxes are [minLon, minLat, maxLon, maxLat]; each is tight
// enough to catch only its department and never metropolitan France or Corsica.
const FRENCH_DEPARTMENTS = [
  { id: "GF", name: "French Guiana", continent: "SOUTH_AMERICA", box: [-56, 1, -50, 7] },
  { id: "GP", name: "Guadeloupe", continent: "NORTH_AMERICA", box: [-62, 15.5, -60.8, 17] },
  { id: "MQ", name: "Martinique", continent: "NORTH_AMERICA", box: [-61.5, 14, -60.5, 15.2] },
  { id: "RE", name: "Réunion", continent: "AFRICA", box: [55, -21.5, 56, -20.5] },
];

/** Planar (shoelace) centroid of a polygon's outer ring, [lon, lat]. */
function ringCentroid(ring) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, n = ring.length - 1; i < n; i++) {
    const [x0, y0] = ring[i];
    const [x1, y1] = ring[i + 1];
    const f = x0 * y1 - x1 * y0;
    a += f;
    cx += (x0 + x1) * f;
    cy += (y0 + y1) * f;
  }
  return a === 0 ? ring[0] : [cx / (3 * a), cy / (3 * a)];
}

function inBox([lon, lat], [minLon, minLat, maxLon, maxLat]) {
  return lon >= minLon && lon <= maxLon && lat >= minLat && lat <= maxLat;
}

/**
 * Splits France's overseas departments out of the bundled "France" feature into
 * their own per-continent territory features. Mutates and returns `fc`. A no-op
 * if France carries no such polygons (e.g. it has already been carved).
 */
export function carveFrenchOverseas(fc) {
  const fr = fc.features.find((f) => f.properties.id === "FR");
  if (!fr || fr.geometry?.type !== "MultiPolygon") return fc;

  const mainland = [];
  const carved = new Map(); // department id -> its polygons
  for (const poly of fr.geometry.coordinates) {
    const c = ringCentroid(poly[0]);
    const dept = FRENCH_DEPARTMENTS.find((d) => inBox(c, d.box));
    if (!dept) {
      mainland.push(poly);
      continue;
    }
    if (!carved.has(dept.id)) carved.set(dept.id, []);
    carved.get(dept.id).push(poly);
  }
  if (carved.size === 0) return fc;

  fr.geometry.coordinates = mainland;
  // Sit the carved features right after France so diffs read cleanly.
  let at = fc.features.indexOf(fr) + 1;
  for (const dept of FRENCH_DEPARTMENTS) {
    const polys = carved.get(dept.id);
    if (!polys) continue;
    const geometry = { type: "MultiPolygon", coordinates: polys };
    fc.features.splice(
      at++,
      0,
      feature(dept.id, dept.name, "COUNTRY", ["WORLD", dept.continent, dept.id], geometry, true)
    );
  }
  return fc;
}

/** Flattens whatever mapshaper returned into a list of Polygon coordinate rings. */
function collectPolygons(parsed) {
  const geoms =
    parsed.type === "FeatureCollection"
      ? parsed.features.map((f) => f.geometry)
      : parsed.type === "GeometryCollection"
        ? parsed.geometries
        : [parsed.geometry ?? parsed];
  const coordinates = [];
  for (const g of geoms) {
    if (!g) continue;
    if (g.type === "Polygon") coordinates.push(g.coordinates);
    else if (g.type === "MultiPolygon") coordinates.push(...g.coordinates);
  }
  return coordinates;
}

/** Finds a 10m country feature by ISO code, mirroring reshapeWorld's code rules. */
function findCountry10(fc, code) {
  return fc.features.find((f) => {
    let c = get(f.properties, "ISO_A2_EH", "ISO_A2");
    if (!c || c === "-99") c = get(f.properties, "ISO_A3_EH", "ISO_A3");
    return c === code;
  });
}

/**
 * Builds replacement geometry for every ISLAND_NATIONS country from the richer
 * 10m countries set, keyed by ISO code. The 10m feature is *exploded* into one
 * shape per island before simplifying so that `keep-shapes` protects each island
 * individually (it only guards whole features, so without the explode the small
 * isles would be simplified away just as they are in the 50m bulk). The surviving
 * parts are then recombined into a single MultiPolygon. `gj2008` winding and the
 * shared PRECISION keep the output consistent with the rest of world.json.
 *
 * Returns a Map<isoCode, Geometry>; apply it with applyIslandGeometries.
 */
export async function buildIslandGeometries(world10) {
  const out = new Map();
  for (const code of ISLAND_NATIONS) {
    const f = findCountry10(world10, code);
    if (!f || !f.geometry) {
      console.warn("  ! island nation %s not found in 10m source — skipped", code);
      continue;
    }
    const sub = {
      type: "FeatureCollection",
      features: [{ type: "Feature", properties: {}, geometry: f.geometry }],
    };
    const res = await mapshaper.applyCommands(
      `-i in.json -explode -simplify ${SIMPLIFY.world} keep-shapes ` +
        `-o out.json format=geojson gj2008 precision=${PRECISION}`,
      { "in.json": JSON.stringify(sub) }
    );
    // The propertyless input comes back as a GeometryCollection (mapshaper only
    // emits Features when there are properties to carry), so read either shape.
    out.set(code, { type: "MultiPolygon", coordinates: collectPolygons(JSON.parse(res["out.json"])) });
  }
  return out;
}

/**
 * Overwrites the geometry of each island-nation feature in a world collection
 * with its richer 10m version (from buildIslandGeometries), leaving every other
 * feature — and all properties — untouched. Mutates `worldFc`.
 */
export function applyIslandGeometries(worldFc, geometries) {
  for (const [code, geometry] of geometries) {
    const f = worldFc.features.find((ft) => ft.properties.id === code);
    if (!f) {
      console.warn("  ! %s re-sourced from 10m but absent from world.json", code);
      continue;
    }
    f.geometry = geometry;
  }
}

// The sub-country datasets to carve out of the shared admin-1 source. `continent`
// is *not* listed here — it's read back from world.json at build time (so the
// RU -> ASIA style overrides stay in one place). `noun` is just the label used in
// the title/keywords; whatever Natural Earth actually provides is what's quizzed.
//
// Per-row overrides (all optional):
//   typeFilter   keep only admin-1 rows whose `type_en` equals this.
//   dissolveBy   merge rows sharing this property into one feature. Natural
//                Earth's admin-1 is finer than the top level for a few countries
//                (France -> départements, Spain -> provinces, UK -> districts);
//                their `region` field rolls those up to régions / autonomous
//                communities / regions. (Not uniform: for the US `region` is the
//                census region, so only the countries that need it opt in.)
//   projection   override naturalEarth1 (the US keeps its composite albersUsa).
//   autoCenter   set false to skip the per-country recentering (composites).
//   fixup        a country-specific repair run on the reshaped features, for
//                messes no code table can express — rename a mislabeled unit, or
//                split two units NE gave the same name. See fixRussianSubjects.
const ADMIN1_COUNTRIES = [
  { id: "us-states", iso2: "US", adm0_a3: "USA", noun: "States",
    title: "United States · States", projection: "albersUsa", typeFilter: "State",
    autoCenter: false },
  { id: "br-states", iso2: "BR", adm0_a3: "BRA", noun: "States", title: "Brazil · States" },
  { id: "ca-provinces", iso2: "CA", adm0_a3: "CAN", noun: "Provinces", title: "Canada · Provinces" },
  { id: "cn-provinces", iso2: "CN", adm0_a3: "CHN", noun: "Provinces", title: "China · Provinces" },
  { id: "co-departments", iso2: "CO", adm0_a3: "COL", noun: "Departments", title: "Colombia · Departments" },
  { id: "de-states", iso2: "DE", adm0_a3: "DEU", noun: "States", title: "Germany · States" },
  { id: "es-communities", iso2: "ES", adm0_a3: "ESP", noun: "Autonomous Communities",
    title: "Spain · Autonomous Communities", dissolveBy: "region" },
  { id: "fr-regions", iso2: "FR", adm0_a3: "FRA", noun: "Regions", title: "France · Regions",
    typeFilter: "Metropolitan department", dissolveBy: "region" },
  { id: "gb-regions", iso2: "GB", adm0_a3: "GBR", noun: "Regions",
    title: "United Kingdom · Regions", dissolveBy: "region" },
  { id: "id-provinces", iso2: "ID", adm0_a3: "IDN", noun: "Provinces", title: "Indonesia · Provinces" },
  { id: "in-states", iso2: "IN", adm0_a3: "IND", noun: "States", title: "India · States" },
  { id: "jp-prefectures", iso2: "JP", adm0_a3: "JPN", noun: "Prefectures", title: "Japan · Prefectures" },
  { id: "mx-states", iso2: "MX", adm0_a3: "MEX", noun: "States", title: "Mexico · States" },
  { id: "pt-districts", iso2: "PT", adm0_a3: "PRT", noun: "Districts", title: "Portugal · Districts" },
  { id: "ru-federal-subjects", iso2: "RU", adm0_a3: "RUS", noun: "Federal Subjects",
    title: "Russia · Federal Subjects", fixup: fixRussianSubjects },
];

/** The admin-1 rows for one country, optionally narrowed by `type_en`. */
function selectCountry(fc, adm0_a3, typeFilter) {
  const features = fc.features.filter((f) => {
    if (get(f.properties, "adm0_a3") !== adm0_a3) return false;
    return !typeFilter || get(f.properties, "type_en") === typeFilter;
  });
  return { type: "FeatureCollection", features };
}

/**
 * Geometrically merges features sharing the same `field` value into one feature
 * (mapshaper `-dissolve2` does a real union, so internal borders disappear). The
 * dissolve key survives as a property. `gj2008` winding keeps d3-geo happy.
 */
async function dissolveBy(fc, field) {
  const out = await mapshaper.applyCommands(
    `-i in.json -dissolve2 ${field} -o out.json format=geojson gj2008`,
    { "in.json": JSON.stringify(fc) }
  );
  return JSON.parse(out["out.json"]);
}

// The persistent home for sub-country code corrections, keyed by [iso2][name_en].
// Natural Earth's admin-1 `postal`/`iso_3166_2` fields are occasionally wrong; an
// entry here re-applies on every rebuild, so the fix never has to be re-done by
// hand in the generated geometry (which the build overwrites). Add a row whenever
// a region surfaces with the wrong — or, worse, a duplicate — code.
//
// Every pair below is a *collision*: two units NE gave one code, so clicking
// either selected both (the Berlin/Brandenburg bug). We move the interloper off
// the shared code, leaving it with the unit it really belongs to.
//   DE  Brandenburg tagged "BE" (Berlin's code)   -> BB
//   CO  Bogotá D.C. shares Cundinamarca's "CU"     -> DC   (capital enclave)
//   ID  North Maluku shares Lampung's "LA"         -> MU
//   RU  Sakha Republic shares Chukotka's "CK"      -> SK
//   RU  Arkhangelsk shares Vologda's "VO"          -> AR
// Russia's two same-NAMED messes (the duplicate "Moscow" and "Altai Republic"
// features) can't be told apart by name, so they're repaired geometrically in
// fixRussianSubjects instead.
const ADMIN1_ID_FIXES = {
  CO: { "Bogotá": "DC" },
  DE: { Brandenburg: "BB" },
  ID: { "North Maluku": "MU" },
  RU: { "Sakha Republic": "SK", Arkhangelsk: "AR" },
};

/**
 * Reshapes a country's (already-selected, maybe-dissolved) admin-1 features into
 * our SUB_COUNTRY schema. `continent` fills the middle of the hierarchy
 * ([WORLD, continent, iso2]). When `nameKey` is set (a dissolved set), the name —
 * and a slugged id — come from that field; otherwise the name is `name_en`/`name`
 * and the id prefers the postal code, then the ISO 3166-2 suffix, then a slug.
 */
function reshapeAdmin1(fc, { iso2, continent, nameKey }) {
  const hierarchy = continent ? ["WORLD", continent, iso2] : ["WORLD", iso2];
  const idFixes = ADMIN1_ID_FIXES[iso2] ?? {};
  const features = fc.features
    .map((f) => {
      const p = f.properties;
      const name = nameKey ? get(p, nameKey) : get(p, "name_en", "name");
      let id = nameKey ? undefined : get(p, "postal");
      if (!id || id === "-99") {
        const iso = nameKey ? undefined : get(p, "iso_3166_2");
        id = iso ? String(iso).split("-").pop() : slug(name);
      }
      // A correction wins over whatever Natural Earth supplied for the code.
      if (name && idFixes[name]) id = idFixes[name];
      return feature(id, name || "Unknown", "SUB_COUNTRY", hierarchy, f.geometry);
    })
    // Drop the occasional nameless placeholder/water row Natural Earth carries.
    .filter((f) => f.properties.name && f.properties.name !== "Unknown");
  return { type: "FeatureCollection", features };
}

/** Bounding-box area of a geometry, a cheap stand-in for "how big is this unit". */
function bboxArea(geometry) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const walk = (c) => {
    if (typeof c[0] === "number") {
      if (c[0] < minX) minX = c[0];
      if (c[0] > maxX) maxX = c[0];
      if (c[1] < minY) minY = c[1];
      if (c[1] > maxY) maxY = c[1];
    } else c.forEach(walk);
  };
  walk(geometry.coordinates);
  return (maxX - minX) * (maxY - minY);
}

/**
 * Russia-specific repairs for messes no code table can express, because the two
 * units involved share a *name* (so ADMIN1_ID_FIXES, keyed by name, can't pick
 * one out). Mutates and returns the collection. A no-op once the data is clean.
 *
 *   • Two features are both named "Moscow" with the same code — the federal city
 *     (tiny) and Moscow Oblast that rings it (large). Tell them apart by area:
 *     the big one becomes "Moscow Oblast" (keeps MS); the small one stays
 *     "Moscow" and takes MW. Without this they collide like Berlin/Brandenburg.
 *   • The feature coded "AL" is Altai *Krai*, but NE mislabels it "Altai
 *     Republic" — a name it shares with the genuine republic (the "GA" feature).
 *     Their ids already differ, so this is a name fix, not a collision fix.
 */
function fixRussianSubjects(fc) {
  const moscows = fc.features.filter((f) => f.properties.name === "Moscow");
  if (moscows.length === 2) {
    moscows.sort((a, b) => bboxArea(b.geometry) - bboxArea(a.geometry));
    const [oblast, city] = moscows;
    oblast.properties.name = "Moscow Oblast";
    oblast.properties.id = "MS";
    city.properties.name = "Moscow";
    city.properties.id = "MW";
  }
  const altaiKrai = fc.features.find(
    (f) => f.properties.id === "AL" && f.properties.name === "Altai Republic"
  );
  if (altaiKrai) altaiKrai.properties.name = "Altai Krai";
  return fc;
}

/**
 * Fails the build if any two features in a set share an id. Within one dataset
 * the id is the click target's whole identity, so a duplicate makes both regions
 * respond as one (the Berlin/Brandenburg collision). Better to break the build
 * than to ship a quiz where two lands can't be told apart.
 */
function assertUniqueIds(features, datasetId) {
  const seen = new Map(); // id -> first name that used it
  for (const f of features) {
    const { id, name } = f.properties;
    const prior = seen.get(id);
    if (prior !== undefined) {
      throw new Error(`Duplicate id "${id}" in ${datasetId}: "${prior}" and "${name}"`);
    }
    seen.set(id, name);
  }
}

// ---- cities -----------------------------------------------------------------

/** Rounds a [lon, lat] pair to ~110 m, matching the polygon precision. */
function roundLonLat([lon, lat]) {
  // toFixed, not Math.round(n/PRECISION)*PRECISION: the latter leaves float dust
  // (e.g. 1.2340000000000002) that bloats every city point in the written JSON.
  const r = (n) => Number(n.toFixed(PRECISION_DECIMALS));
  return [r(lon), r(lat)];
}

/**
 * Reshapes Natural Earth populated places into our CITY schema: Point features
 * carrying population, alternate names, and a [WORLD, continent, ISO2] hierarchy
 * (so a continent or single-country focus scopes them). Keeps the larger places
 * and every national capital; drops anything we can't pin to a continent.
 */
function reshapeCities(fc, { continentOf, codeByName }) {
  const used = new Set();
  const features = [];
  for (const f of fc.features) {
    if (f.geometry?.type !== "Point") continue;
    const p = f.properties;
    // POP_MAX is NE's metropolitan estimate, POP_MIN the city-proper one. We do
    // NOT consult POP_OTHER: it's a population spatially joined from the enclosing
    // admin area and is badly corrupted for many South-Asian places (it handed
    // Muzaffarpur 21.5M and Gorakhpur 21M — ranking them above every city but
    // Tokyo). Prefer POP_MAX, falling back to POP_MIN only when it's missing.
    const pop = Number(get(p, "POP_MAX")) || Number(get(p, "POP_MIN")) || 0;
    const capital = Number(get(p, "ADM0CAP")) === 1;
    if (pop < CITY_POP_FLOOR && !capital) continue;

    let iso2 = get(p, "ISO_A2");
    if (!iso2 || iso2 === "-99") iso2 = codeByName.get(norm(get(p, "ADM0NAME")));
    const continent = iso2 ? continentOf.get(iso2) : undefined;
    if (!iso2 || !continent) continue;

    const name = get(p, "NAME", "NAMEASCII") || "Unknown";
    const ascii = get(p, "NAMEASCII") || name;
    const alts = String(get(p, "NAMEALT") || "")
      .split(/[,;]/)
      .map((s) => s.trim())
      .filter((s) => s && norm(s) !== norm(name));

    let id = `${slug(ascii)}-${iso2}`;
    for (let n = 2; used.has(id); n++) id = `${slug(ascii)}-${iso2}-${n}`;
    used.add(id);

    const geometry = { type: "Point", coordinates: roundLonLat(f.geometry.coordinates) };
    features.push(
      feature(id, name, "CITY", ["WORLD", continent, iso2], geometry, false, popExtra(pop, alts))
    );
  }
  // Heaviest first: a stable, readable order, and the matcher's collision
  // tie-break (highest population) lines up with file order.
  features.sort((a, b) => (b.properties.population || 0) - (a.properties.population || 0));
  return { type: "FeatureCollection", features };
}

// ---- outputs ----------------------------------------------------------------

function countriesTs() {
  const body = ISO_ALPHA2.map((c) => `  ${c} = "${c}",`).join("\n");
  return (
    `// AUTO-GENERATED by scripts/build-data.mjs — do not edit by hand.\n` +
    `// ISO 3166-1 alpha-2 country codes (every UN/ISO-recognized country).\n\n` +
    `export enum Country {\n${body}\n}\n`
  );
}

async function writeJson(relPath, value) {
  const full = resolve(ROOT, relPath);
  await mkdir(dirname(full), { recursive: true });
  await writeFile(full, JSON.stringify(value));
}

async function writePretty(relPath, value) {
  const full = resolve(ROOT, relPath);
  await mkdir(dirname(full), { recursive: true });
  await writeFile(full, JSON.stringify(value, null, 2) + "\n");
}

async function writeText(relPath, text) {
  const full = resolve(ROOT, relPath);
  await mkdir(dirname(full), { recursive: true });
  await writeFile(full, text);
}

// ---- main -------------------------------------------------------------------

async function main() {
  console.log("Generating Country enum (%d codes)…", ISO_ALPHA2.length);
  await writeText("src/core/countries.ts", countriesTs());

  // Fetched up front: the Cities set is built from these at the end, but every
  // capital's coordinates are looked up in them along the way.
  console.log("Fetching populated places…");
  const places = await fetchJson(SOURCES.cities);
  const placeIndex = indexPlaces(places);

  console.log("Fetching world countries…");
  const world = await simplify(
    carveFrenchOverseas(reshapeWorld(await fetchJson(SOURCES.world))),
    SIMPLIFY.world
  );
  assertUniqueIds(world.features, "world");
  // Re-source the small island-chain nations from the 10m set so their scattered
  // atolls survive the simplification that the 50m bulk would otherwise drop.
  console.log("Re-sourcing %d island-chain nations from 10m…", ISLAND_NATIONS.length);
  applyIslandGeometries(world, await buildIslandGeometries(await fetchJson(SOURCES.world10)));
  // Stamped on after simplifying, so the capital rides the final geometry.
  applyCapitals(world, NATIONAL_CAPITALS, placeIndex, "world");
  await writeJson("data/geometry/world.json", world);
  console.log("  -> %d countries, %d vertices", world.features.length, vertexCount(world));

  console.log("Describing continent regions…");
  const continents = deriveContinentRegions(world);
  for (const c of continents) {
    console.log("  -> %s (%d countries)", c.name, c.count);
  }

  console.log("Fetching admin-1 units…");
  const admin1 = await fetchJson(SOURCES.admin1);
  // A country's continent is whatever world.json already decided (RU -> ASIA, …),
  // so the sub-country (and city) hierarchies never disagree with the country
  // quiz. hierarchy[1] is the continent only when it's a known continent slug
  // (a country with no continent reads [WORLD, code], so guard against that).
  const continentOf = new Map(
    world.features
      .filter((f) => CONTINENTS.has(f.properties.hierarchy[1]))
      .map((f) => [f.properties.id, f.properties.hierarchy[1]])
  );
  // ADM0NAME on a city is sometimes the only way back to an ISO2 (when its own
  // ISO_A2 is "-99"); match the country by normalised display name.
  const codeByName = new Map(
    world.features.map((f) => [norm(f.properties.name), f.properties.id])
  );

  const subDatasets = [];
  for (const row of ADMIN1_COUNTRIES) {
    const continent = continentOf.get(row.iso2);
    if (!continent) throw new Error(`No continent for ${row.iso2} in world.json`);
    let selected = selectCountry(admin1, row.adm0_a3, row.typeFilter);
    if (row.dissolveBy) selected = await dissolveBy(selected, row.dissolveBy);
    let shaped = reshapeAdmin1(selected, {
      iso2: row.iso2,
      continent,
      nameKey: row.dissolveBy,
    });
    if (row.fixup) shaped = row.fixup(shaped);
    if (shaped.features.length === 0) {
      throw new Error(`No admin-1 features matched ${row.iso2} (${row.adm0_a3})`);
    }
    assertUniqueIds(shaped.features, row.id);
    // Recenter on the country (longitude only) so it frames tightly and crossings
    // of the antimeridian (Russia) don't smear; composites like albersUsa opt out.
    const rotate = row.autoCenter === false ? undefined : centroidRotate(shaped);
    const collection = await simplify(shaped, SIMPLIFY.admin1);
    // A set with a capitals table is also playable under the Capitals pursuit.
    const capitals = SUBNATIONAL_CAPITALS[row.id];
    if (capitals) applyCapitals(collection, capitals, placeIndex, row.id);
    await writeJson(`data/geometry/${row.id}.json`, collection);
    console.log(
      "  -> %s: %d units, %d vertices",
      row.id, collection.features.length, vertexCount(collection)
    );
    subDatasets.push({
      id: row.id,
      title: row.title,
      file: `geometry/${row.id}.json`,
      adminLevel: "SUB_COUNTRY",
      projection: row.projection ?? "naturalEarth1",
      ...(rotate ? { rotate } : {}),
      count: collection.features.length,
      pursuits: capitals ? ["borders", "capitals"] : ["borders"],
      keywords: [continent.toLowerCase().replace(/_/g, " "), row.noun.toLowerCase(), "subdivisions"],
    });
  }

  console.log("Reshaping populated places…");
  const cities = reshapeCities(places, { continentOf, codeByName });
  await writeJson("data/geometry/cities.json", cities);
  console.log("  -> %d cities", cities.features.length);
  // One Cities region for the whole world, one per continent, and one per
  // country with enough cities to be worth a row — all pointing at cities.json,
  // scoped by `focus` (continent slug or ISO2).
  const cityRegions = deriveCityRegions(cities, world, CITY_COUNTRY_MIN);

  // world.json (countries) doubles as the Borders geometry, the Flags and Capitals
  // pursuits' realm list, and the Population pursuit's Countries set; continents
  // inherit all.
  const COUNTRY_PURSUITS = ["borders", "flags", "capitals", "population:country"];
  const manifest = {
    datasets: [
      {
        id: "world",
        title: "The Whole World",
        file: "geometry/world.json",
        adminLevel: "COUNTRY",
        projection: "naturalEarth1",
        count: world.features.filter((f) => !f.properties.territory).length,
        pursuits: COUNTRY_PURSUITS,
      },
      ...continents.map((c) => ({
        id: c.id,
        title: c.name,
        file: "geometry/world.json", // whole world; `focus` picks the active set
        adminLevel: "COUNTRY",
        projection: "naturalEarth1",
        count: c.count,
        rotate: c.rotate,
        focus: c.focus,
        pursuits: COUNTRY_PURSUITS,
        keywords: ["continent"],
      })),
      ...subDatasets,
      ...cityRegions,
    ],
  };
  await writePretty("data/manifest.json", manifest);
  console.log("Wrote data/manifest.json. Done.");
}

// Run only when invoked directly (`node scripts/build-data.mjs`), so the module
// can be imported — e.g. to reuse carveFrenchOverseas — without fetching data.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
