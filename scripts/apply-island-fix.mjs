// =============================================================================
// apply-island-fix.mjs  (run with: node scripts/apply-island-fix.mjs)
//
// A surgical, one-purpose companion to build-data.mjs: it re-sources just the
// small island-chain nations (ISLAND_NATIONS) from the 10m Natural Earth set and
// overwrites *only* those features in the committed data/geometry/world.json.
// Every other feature — and the whole rest of the data tree — is left byte-for-
// byte untouched, so the change stays small and reviewable.
//
// The geometry logic is imported from build-data.mjs (not duplicated), so a full
// `npm run build:data` produces the very same islands. Use this when you want the
// fix without re-downloading and regenerating every committed dataset.
// =============================================================================

import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildIslandGeometries,
  applyIslandGeometries,
  ISLAND_NATIONS,
} from "./build-data.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const NE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson";
const WORLD = resolve(ROOT, "data/geometry/world.json");

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Fetch failed ${res.status} for ${url}`);
  return res.json();
}

function polyCount(g) {
  return g.type === "MultiPolygon" ? g.coordinates.length : 1;
}

async function main() {
  const world = JSON.parse(await readFile(WORLD, "utf8"));
  console.log("Re-sourcing %d island-chain nations from 10m…", ISLAND_NATIONS.length);
  const geometries = await buildIslandGeometries(await fetchJson(`${NE}/ne_10m_admin_0_countries.geojson`));

  for (const code of ISLAND_NATIONS) {
    const before = world.features.find((f) => f.properties.id === code);
    const g = geometries.get(code);
    if (before && g) {
      console.log("  %s: %d -> %d islands", code, polyCount(before.geometry), polyCount(g));
    }
  }

  applyIslandGeometries(world, geometries);
  await writeFile(WORLD, JSON.stringify(world));
  console.log("Patched %s", WORLD);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
