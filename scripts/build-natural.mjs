// =============================================================================
// build-natural.mjs  (dev-only, run with: npm run build:natural)
//
// Generates the Natural Features pursuit's geometry and merges its regions into
// data/manifest.json. Peaks are pure curated points (no network); rivers, lakes,
// and gulfs pull their geometry from Natural Earth by name (see scripts/natural.mjs
// for the curated tables and the "fix it here" note).
//
// Writes:
//   data/geometry/mountains.json        (continent maps — focus-scoped)
//   data/geometry/mountains-world.json  (the tallest 50 worldwide)
//   data/geometry/water.json            (continent maps — focus-scoped)
//   data/geometry/water-world.json      (the curated worldwide set)
//   data/manifest.json                  (natural:* rows replaced in place)
//
// This runs *after* build-data.mjs (which regenerates manifest.json from
// scratch) and augments that manifest, so the two compose: a full rebuild is
//   node scripts/build-data.mjs && node scripts/build-natural.mjs
// (wired as `npm run build:data`). Re-running it alone is idempotent — it strips
// any prior natural:* rows before re-appending.
// =============================================================================

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import mapshaper from "mapshaper";
import {
  buildMountains,
  buildWater,
  extendRiversToCoast,
  greatLakesContext,
  naturalRegions,
} from "./natural.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");

const NE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson";
const SOURCES = {
  rivers: `${NE}/ne_10m_rivers_lake_centerlines.geojson`,
  lakes: `${NE}/ne_10m_lakes.geojson`,
  marine: `${NE}/ne_10m_geography_marine_polys.geojson`,
};

// Visvalingam keep-fraction for water bodies. Unlike borders these are
// independent click targets (no shared topology to hold), so we can thin hard:
// raw Natural Earth ships absurd detail (Lake Saimaa alone was 2,600+ vertices)
// that no map zoom here resolves. PRECISION (~110 m) matches build-data's output.
const WATER_SIMPLIFY = "30%";
const PRECISION = 0.001;

/** Recursively collects every [lon, lat] vertex from a parsed GeoJSON object. */
function allVertices(geojson) {
  const pts = [];
  const walk = (c) => (typeof c[0] === "number" ? pts.push(c) : c.forEach(walk));
  const geoms =
    geojson.geometries ?? (geojson.features ?? []).map((f) => f.geometry).filter(Boolean);
  for (const g of geoms) if (g?.coordinates) walk(g.coordinates);
  return pts;
}

/**
 * The rendered coastline as a vertex cloud: world.json (the exact land the app
 * draws) dissolved into one outline, so internal country borders drop out and
 * only the true land/sea edge (plus enclosed seas like the Caspian) remains. This
 * is what a river must reach to *visibly* meet the water — measuring against the
 * raw NE coastline misses, because world.json is further simplified than it.
 */
async function renderedCoastVertices() {
  const worldJson = await readFile(resolve(ROOT, "data/geometry/world.json"), "utf8");
  const out = await mapshaper.applyCommands(
    "-i in.json -clean -dissolve2 -o out.json format=geojson",
    { "in.json": worldJson }
  );
  return allVertices(JSON.parse(out["out.json"]));
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Fetch failed ${res.status} for ${url}`);
  return res.json();
}

async function writeJson(relPath, value) {
  const full = resolve(ROOT, relPath);
  await mkdir(dirname(full), { recursive: true });
  await writeFile(full, JSON.stringify(value));
}

/**
 * Visvalingam-simplifies a water collection via mapshaper, matching the borders
 * pipeline, and rounds to PRECISION. A mixed line/polygon collection comes back
 * as one mapshaper layer per geometry type, so the pieces are merged back into a
 * single FeatureCollection. `keep-shapes` stops any single body from vanishing,
 * and every property (including the hierarchy[] array) round-trips intact.
 */
async function simplifyWater(fc, keep) {
  const out = await mapshaper.applyCommands(
    `-i in.json -simplify ${keep} keep-shapes -o out.json format=geojson gj2008 precision=${PRECISION}`,
    { "in.json": JSON.stringify(fc) }
  );
  const features = Object.values(out).flatMap((json) => JSON.parse(json).features);
  return { type: "FeatureCollection", features };
}

function vertexCount(fc) {
  let n = 0;
  const walk = (c) => (typeof c[0] === "number" ? n++ : c.forEach(walk));
  for (const f of fc.features) if (f.geometry) walk(f.geometry.coordinates);
  return n;
}

async function main() {
  console.log("Building mountains (curated points)…");
  const mountains = buildMountains();

  console.log("Fetching Natural Earth water geometry…");
  const [rivers, lakes, marine] = await Promise.all([
    fetchJson(SOURCES.rivers),
    fetchJson(SOURCES.lakes),
    fetchJson(SOURCES.marine),
  ]);

  console.log("Matching curated water bodies to Natural Earth…");
  const water = buildWater(rivers, lakes, marine);
  if (water.unmatched.length) {
    console.warn("  !! %d curated water bodies had no NE match:", water.unmatched.length);
    for (const u of water.unmatched) console.warn("       - " + u);
  }

  // Bridge rivers that stop short of the sea to the rendered (world.json) coast.
  const coastPts = await renderedCoastVertices();
  const extended = [
    ...extendRiversToCoast(water.pool.features, coastPts),
    ...extendRiversToCoast(water.world.features, coastPts),
  ];
  console.log("Extended %d river mouths to the coast:", extended.length);
  for (const line of extended) console.log("       - " + line);

  // Thin the curated water (full-resolution Natural Earth) to what the maps
  // actually render. After the coast-bridging above — Visvalingam keeps each
  // line's endpoints, so the snapped river mouths hold — and before the Great
  // Lakes are lifted out as scenery below, so they thin along with the rest.
  const beforeV = vertexCount(water.pool) + vertexCount(water.world);
  water.pool = await simplifyWater(water.pool, WATER_SIMPLIFY);
  water.world = await simplifyWater(water.world, WATER_SIMPLIFY);
  console.log(
    "Simplified water to %s keep (%d -> %d vertices).",
    WATER_SIMPLIFY, beforeV, vertexCount(water.pool) + vertexCount(water.world)
  );

  // The Great Lakes ride along on the mountains pool as inert scenery, so they
  // never go missing on the Mountains · North America map.
  const scenery = greatLakesContext(water.pool);
  mountains.pool.features.push(...scenery);

  await writeJson("data/geometry/mountains.json", mountains.pool);
  await writeJson("data/geometry/mountains-world.json", mountains.world);
  console.log(
    "  -> %d continental peaks (+%d scenery), %d in the World set",
    mountains.pool.features.length - scenery.length,
    scenery.length,
    mountains.world.features.length
  );

  await writeJson("data/geometry/water.json", water.pool);
  await writeJson("data/geometry/water-world.json", water.world);
  console.log(
    "  -> %d continental water bodies (%d vertices), %d in the World set",
    water.pool.features.length,
    vertexCount(water.pool),
    water.world.features.length
  );

  console.log("Merging natural regions into the manifest…");
  const manifestPath = resolve(ROOT, "data/manifest.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  // Strip any prior natural:* rows so a re-run is idempotent, then append fresh.
  const isNatural = (d) => (d.pursuits ?? []).some((p) => p.startsWith("natural:"));
  manifest.datasets = manifest.datasets.filter((d) => !isNatural(d));
  manifest.datasets.push(...naturalRegions(mountains, water));
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
  console.log("Wrote data/manifest.json. Done.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
