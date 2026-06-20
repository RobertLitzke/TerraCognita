// =============================================================================
// build-region-icons.mjs  (dev-only, run with: npm run build:icons)
//
// Generates the tiny region silhouettes shown beside each entry in the intro
// screen's Regions list. Reads the committed Natural Earth geometry
// (data/geometry/world.json) and projects each continent and each country into a
// 24x24 icon box with d3-geo — the same projections the game's map uses — so the
// glyphs are real, recognizable outlines rather than hand-drawn blobs.
//
// Output: src/ui/components/region-shapes.generated.ts
//   export const REGION_SHAPES: Record<string, string>  // key -> SVG path `d`
//     keys: continent ids ("africa", "north-america", …) and ISO 3166-1 alpha-2
//           country codes ("BR", "JP", …).
//
// Which shapes get generated is driven by data/manifest.json: every continent,
// plus every country that appears as a city `focus` or as a sub-country set.
// Outputs are committed; the runtime has no build dependency.
// =============================================================================

import {
  geoPath,
  geoNaturalEarth1,
  geoAlbersUsa,
  geoCentroid,
  geoArea,
  geoDistance,
} from "d3-geo";
import mapshaper from "mapshaper";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");

// Icon box. PAD keeps the silhouette clear of the edges; the rest of the chrome
// icons draw in a 24x24 viewBox too, so these sit consistently.
const BOX = 24;
const PAD = 2;
// Douglas–Peucker tolerance and minimum island area, both in *screen* pixels at
// the 24px box. Tuned so each outline reads cleanly without sub-pixel noise and
// specks too small to see are dropped.
const SIMPLIFY_EPS = 0.35;
const MIN_ISLAND_AREA = 0.6;
// Path coordinates are rounded to this many decimals (≈0.1px) to stay compact.
const DECIMALS = 1;

// Outlier pruning. Far-flung specks (Canary Islands, Azores, Hawaii, Samoa, …)
// drag fitExtent so the mainland shrinks to nothing. Before fitting, drop any
// polygon that is BOTH small (under MIN_KEEP_KM2) AND detached (its centroid more
// than FAR_KM from the nearest point of the largest landmass). Anything sizeable
// (New Zealand, Madagascar, Honshu, Baffin) is kept whatever its distance, and
// near-coast islands (Corsica, Sardinia, Crete) are kept whatever their size.
const EARTH_R_KM = 6371;
const MIN_KEEP_KM2 = 50000;
const FAR_KM = 600;

// Continents offered as regions, keyed by the icon id the UI asks for (see
// regionIconName) and the hierarchy slug carried by each country in world.json.
const CONTINENTS = [
  { id: "africa", slug: "AFRICA" },
  { id: "asia", slug: "ASIA" },
  { id: "europe", slug: "EUROPE" },
  { id: "north-america", slug: "NORTH_AMERICA" },
  { id: "oceania", slug: "OCEANIA" },
  { id: "south-america", slug: "SOUTH_AMERICA" },
];

// --- geometry helpers --------------------------------------------------------

/** Perpendicular distance from p to the segment a→b, in screen units. */
function perpDistance(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Iterative Douglas–Peucker simplification of an open point list. */
function douglasPeucker(points, eps) {
  if (points.length < 3) return points.slice();
  const keep = new Array(points.length).fill(false);
  keep[0] = keep[points.length - 1] = true;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [lo, hi] = stack.pop();
    let dmax = 0;
    let idx = -1;
    for (let i = lo + 1; i < hi; i++) {
      const d = perpDistance(points[i], points[lo], points[hi]);
      if (d > dmax) {
        dmax = d;
        idx = i;
      }
    }
    if (dmax > eps && idx !== -1) {
      keep[idx] = true;
      stack.push([lo, idx], [idx, hi]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** Absolute shoelace area of a screen-space ring. */
function ringArea(ring) {
  let a = 0;
  for (let i = 0, n = ring.length - 1; i < n; i++) {
    a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return Math.abs(a / 2);
}

/** Total coordinate count across a (Multi)Polygon's rings. */
function vertexCount(geometry) {
  let n = 0;
  eachRing(geometry, (ring) => (n += ring.length));
  return n;
}

/** Ranks duplicate same-id features: sovereigns over territories, then by size. */
function rank(feature) {
  const sovereign = feature.properties.territory ? 0 : 1e9;
  return sovereign + vertexCount(feature.geometry);
}

/** Walks a (Multi)Polygon's rings, calling `fn` with each ring's coordinates. */
function eachRing(geometry, fn) {
  if (!geometry) return;
  const polys = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  if (geometry.type !== "Polygon" && geometry.type !== "MultiPolygon") return;
  for (const poly of polys) for (const ring of poly) fn(ring);
}

const round = (n) => {
  const v = Number(n.toFixed(DECIMALS));
  return Object.is(v, -0) ? 0 : v;
};

/**
 * Projects a feature into the icon box and returns a compact SVG path `d`:
 * each ring is projected, simplified in screen space, has sub-pixel islands
 * dropped, and consecutive duplicate points collapsed. Returns "" if nothing
 * survives (e.g. the whole feature is sub-pixel).
 */
function toPath(feature, projection) {
  projection.fitExtent(
    [
      [PAD, PAD],
      [BOX - PAD, BOX - PAD],
    ],
    feature
  );
  const segments = [];
  eachRing(feature.geometry, (ring) => {
    const projected = [];
    for (const lonlat of ring) {
      const xy = projection(lonlat);
      if (!xy || !Number.isFinite(xy[0]) || !Number.isFinite(xy[1])) continue;
      projected.push(xy);
    }
    if (projected.length < 4) return;
    let simplified = douglasPeucker(projected, SIMPLIFY_EPS);
    if (simplified.length < 4 || ringArea(simplified) < MIN_ISLAND_AREA) return;

    const pts = [];
    let prev = null;
    for (const xy of simplified) {
      const p = [round(xy[0]), round(xy[1])];
      if (prev && p[0] === prev[0] && p[1] === prev[1]) continue;
      pts.push(p);
      prev = p;
    }
    if (pts.length < 3) return;
    segments.push(
      "M" + pts.map((p) => `${p[0]},${p[1]}`).join("L") + "Z"
    );
  });
  return segments.join("");
}

/** Great-circle distance (km) from a [lon,lat] point to the nearest ring vertex. */
function nearestVertexKm(point, ring) {
  let min = Infinity;
  for (const v of ring) {
    const d = geoDistance(point, v);
    if (d < min) min = d;
  }
  return min * EARTH_R_KM;
}

/**
 * Prunes far-flung specks from a (Multi)Polygon so the fit frames the mainland.
 * Keeps the largest polygon, every polygon over MIN_KEEP_KM2, and any small one
 * whose centroid is within FAR_KM of the largest landmass; drops the rest.
 * Returns the geometry unchanged when nothing qualifies for pruning.
 */
function mainCluster(geometry) {
  const polys =
    geometry.type === "Polygon"
      ? [geometry.coordinates]
      : geometry.type === "MultiPolygon"
        ? geometry.coordinates
        : null;
  if (!polys || polys.length < 2) return geometry;

  const info = polys.map((poly) => {
    const feature = { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: poly } };
    return { poly, area: geoArea(feature) * EARTH_R_KM * EARTH_R_KM, centroid: geoCentroid(feature) };
  });
  let largest = info[0];
  for (const x of info) if (x.area > largest.area) largest = x;
  const mainland = largest.poly[0];

  const kept = info.filter((x) => {
    if (x === largest) return true;
    if (!Number.isFinite(x.centroid[0])) return false; // degenerate speck
    if (x.area >= MIN_KEEP_KM2) return true; // a real landmass, however distant
    return nearestVertexKm(x.centroid, mainland) <= FAR_KM; // small but near-coast
  });
  if (kept.length === polys.length) return geometry;
  return { type: "MultiPolygon", coordinates: kept.map((x) => x.poly) };
}

/** naturalEarth1, recentred on the feature's longitude so it frames tight. */
function naturalIcon(feature) {
  const clustered = { type: "Feature", properties: {}, geometry: mainCluster(feature.geometry) };
  const projection = geoNaturalEarth1();
  const [lon] = geoCentroid(clustered);
  if (Number.isFinite(lon)) projection.rotate([-lon, 0]);
  return toPath(clustered, projection);
}

/**
 * The US carries Alaska, Hawaii, and Pacific territories; under a plain
 * projection the lower-48 shrinks to a speck. geoAlbersUsa is the composite the
 * game already uses for US states — it tucks Alaska and Hawaii into insets, so
 * the icon reads as the familiar lower-48 silhouette with the two insets.
 */
function albersIcon(feature) {
  return toPath(feature, geoAlbersUsa());
}

/** Dissolves a continent's countries into one outline (no internal borders). */
async function dissolveContinent(worldFc, slug) {
  const features = worldFc.features.filter((f) => f.properties?.hierarchy?.[1] === slug);
  const fc = { type: "FeatureCollection", features };
  // gj2008 winding keeps d3-geo's interior-on-the-left convention (see the note
  // in build-data.mjs); the modern right-hand default reads inside-out under d3.
  const out = await mapshaper.applyCommands(
    `-i in.json -dissolve2 -o out.json format=geojson gj2008`,
    { "in.json": JSON.stringify(fc) }
  );
  const dissolved = JSON.parse(out["out.json"]);
  // With no fields kept, mapshaper emits a GeometryCollection (no properties)
  // rather than a FeatureCollection; accept either and wrap the geometry.
  const geometry = dissolved.features
    ? dissolved.features[0]?.geometry
    : dissolved.geometries?.[0];
  return geometry ? { type: "Feature", properties: {}, geometry } : null;
}

// --- main --------------------------------------------------------------------

async function main() {
  const world = JSON.parse(await readFile(resolve(ROOT, "data/geometry/world.json"), "utf8"));
  // Natural Earth codes a few sovereigns and their far-flung specks under the
  // same ISO2 (e.g. AU = Australia + "Ashmore and Cartier Islands"). For a single
  // icon we want the country itself, so key on the best feature per id: the
  // non-territory sovereign, then whichever has the most vertices (the mainland).
  const byId = new Map();
  for (const f of world.features) {
    const id = f.properties.id;
    const best = byId.get(id);
    if (!best || rank(f) > rank(best)) byId.set(id, f);
  }
  const manifest = JSON.parse(await readFile(resolve(ROOT, "data/manifest.json"), "utf8"));

  // Which country shapes does the menu actually show? Every city `focus` (an
  // ISO2) and every sub-country set (id is "{iso2}-{noun}").
  const countries = new Set();
  for (const d of manifest.datasets) {
    if (d.focus && /^[A-Z]{2}$/.test(d.focus)) countries.add(d.focus);
    if (d.adminLevel === "SUB_COUNTRY") countries.add(d.id.split("-")[0].toUpperCase());
  }

  const shapes = {};

  for (const { id, slug } of CONTINENTS) {
    const feature = await dissolveContinent(world, slug);
    const d = feature ? naturalIcon(feature) : "";
    if (d) shapes[id] = d;
    else console.warn(`! no shape for continent ${id}`);
  }

  for (const iso of [...countries].sort()) {
    const feature = byId.get(iso);
    if (!feature) {
      console.warn(`! no world.json feature for ${iso}`);
      continue;
    }
    const d = iso === "US" ? albersIcon(feature) : naturalIcon(feature);
    if (d) shapes[iso] = d;
    else console.warn(`! empty shape for ${iso}`);
  }

  // Emit: continents first (menu order), then countries A–Z.
  const order = [...CONTINENTS.map((c) => c.id), ...Object.keys(shapes).filter((k) => /^[A-Z]{2}$/.test(k)).sort()];
  const body = order
    .filter((k) => shapes[k])
    .map((k) => `  ${JSON.stringify(k)}: ${JSON.stringify(shapes[k])},`)
    .join("\n");
  const ts =
    `// AUTO-GENERATED by scripts/build-region-icons.mjs — do not edit by hand.\n` +
    `// Tiny continent/country silhouettes for the intro screen's Regions list,\n` +
    `// projected from data/geometry/world.json into a 24x24 icon box. Keys are\n` +
    `// continent ids and ISO 3166-1 alpha-2 country codes; values are SVG path d.\n\n` +
    `export const REGION_SHAPES: Record<string, string> = {\n${body}\n};\n`;

  const outPath = resolve(ROOT, "src/ui/components/region-shapes.generated.ts");
  await writeFile(outPath, ts);

  const bytes = Buffer.byteLength(ts);
  console.log(
    `Wrote ${order.filter((k) => shapes[k]).length} shapes (${(bytes / 1024).toFixed(1)} KB) -> src/ui/components/region-shapes.generated.ts`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
