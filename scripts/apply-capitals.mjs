// =============================================================================
// apply-capitals.mjs  (run with: npm run build:capitals)
//
// A surgical companion to build-data.mjs for the Capitals pursuit: it stamps the
// curated capitals (scripts/capitals.mjs) onto the *committed* geometry — the
// countries in world.json and each sub-country set that has a table — and marks
// those sets as playable under the pursuit in data/manifest.json. Geometry and
// every other property are left untouched, so the change stays small and
// reviewable.
//
// The logic is imported from capitals.mjs (not duplicated), so a full `npm run
// build:data` produces the very same capitals. Use this after editing a capital
// when you don't want to re-download and regenerate every committed dataset.
// =============================================================================

import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  NATIONAL_CAPITALS,
  SUBNATIONAL_CAPITALS,
  applyCapitals,
  indexPlaces,
} from "./capitals.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const NE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson";
const CAPITALS_KEY = "capitals";

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Fetch failed ${res.status} for ${url}`);
  return res.json();
}

/** Stamps one committed geometry file in place; returns how many capitals it holds. */
async function patch(file, table, placeIndex, label) {
  const full = resolve(ROOT, "data", file);
  const fc = JSON.parse(await readFile(full, "utf8"));
  const without = applyCapitals(fc, table, placeIndex, label);
  await writeFile(full, JSON.stringify(fc));
  const count = fc.features.length - without.length;
  console.log("  %s: %d capitals", label, count);
  if (without.length) console.log("    none for: %s", without.join(", "));
  return count;
}

/** Adds or drops the pursuit key on a manifest row, keeping the rest in order. */
function setPlayable(dataset, playable) {
  const pursuits = (dataset.pursuits ?? ["borders"]).filter((k) => k !== CAPITALS_KEY);
  if (playable) {
    // Sit beside the other "what is this realm's…" pursuit when there is one.
    const after = pursuits.indexOf("flags");
    pursuits.splice(after === -1 ? pursuits.length : after + 1, 0, CAPITALS_KEY);
  }
  dataset.pursuits = pursuits;
}

async function main() {
  console.log("Fetching populated places…");
  const placeIndex = indexPlaces(await fetchJson(`${NE}/ne_10m_populated_places.geojson`));

  const manifestPath = resolve(ROOT, "data/manifest.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));

  console.log("Stamping capitals…");
  await patch("geometry/world.json", NATIONAL_CAPITALS, placeIndex, "world");
  for (const dataset of manifest.datasets) {
    if (dataset.adminLevel === "COUNTRY") {
      setPlayable(dataset, true); // the world and each continent share world.json
    } else if (dataset.adminLevel === "SUB_COUNTRY") {
      const table = SUBNATIONAL_CAPITALS[dataset.id];
      if (table) await patch(dataset.file, table, placeIndex, dataset.id);
      setPlayable(dataset, !!table);
    }
  }

  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
  console.log("Updated data/manifest.json. Done.");
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
