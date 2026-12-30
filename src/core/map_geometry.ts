import { PlaceFeature } from "./geography";
import type { GeoProjection } from "d3-geo";

export const SVG_NS = "http://www.w3.org/2000/svg";

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * The ids of every region that shares a land border with another — i.e. is part
 * of a mainland, not an island. Two regions border each other when their outlines
 * share a vertex; adjacent borders in the source data are topologically exact, so
 * snapping each vertex to a fine grid (≈1 m) and flagging any cell claimed by two
 * different regions finds neighbours without falsely fusing islands across a
 * narrow strait. Used to keep island halos off bordered nations (see render).
 */
export function connectedRegionIds(features: PlaceFeature[]): Set<string> {
  const GRID = 1e5; // ~1 m; shared borders coincide exactly, lone isles never do
  const owner = new Map<string, string>(); // vertex cell -> first region seen
  const connected = new Set<string>();
  for (const f of features) {
    const id = f.properties.id;
    for (const [x, y] of geometryVertices(f.geometry)) {
      const key = Math.round(x * GRID) + "|" + Math.round(y * GRID);
      const held = owner.get(key);
      if (held === undefined) owner.set(key, id);
      else if (held !== id) {
        connected.add(id);
        connected.add(held);
      }
    }
  }
  return connected;
}

/**
 * The stretches of a country's outline that it shares with other lands, as
 * lon/lat lines: its land borders, without its coasts. Relies on the same exact
 * topology as connectedRegionIds.
 */
export function landBorders(home: PlaceFeature, lands: PlaceFeature[]): [number, number][][] {
  const key = ([x, y]: [number, number]) => `${x.toFixed(5)}|${y.toFixed(5)}`;
  const abroad = new Set<string>();
  for (const land of lands) {
    for (const point of geometryVertices(land.geometry)) abroad.add(key(point));
  }
  const runs: [number, number][][] = [];
  for (const ring of geometryRings(home.geometry)) {
    let run: [number, number][] = [];
    for (const point of ring) {
      if (abroad.has(key(point))) {
        run.push(point);
        continue;
      }
      if (run.length > 1) runs.push(run);
      run = [];
    }
    if (run.length > 1) runs.push(run);
  }
  return runs;
}

/** Yields every [lon, lat] vertex of a (multi)polygon; nothing for other types. */
export function* geometryVertices(
  geom: PlaceFeature["geometry"]
): Iterable<[number, number]> {
  for (const ring of geometryRings(geom)) yield* ring;
}

/** Yields every ring of a (multi)polygon; nothing for other types. */
function* geometryRings(geom: PlaceFeature["geometry"]): Iterable<[number, number][]> {
  const polygons =
    geom.type === "Polygon"
      ? [geom.coordinates]
      : geom.type === "MultiPolygon"
        ? geom.coordinates
        : null;
  if (!polygons) return;
  for (const rings of polygons) {
    for (const ring of rings) yield ring as [number, number][];
  }
}

/**
 * Projects a lon/lat polyline, splitting it into runs of consecutively
 * projectable points so a gap (where the projection returned nothing, e.g.
 * outside a composite projection's domain) never draws a segment bridging it.
 */
export function projectRuns(
  points: [number, number][],
  project: (p: [number, number]) => [number, number] | null
): [number, number][][] {
  const runs: [number, number][][] = [];
  let run: [number, number][] = [];
  for (const p of points) {
    const xy = project(p);
    if (xy) {
      run.push(xy);
    } else if (run.length) {
      runs.push(run);
      run = [];
    }
  }
  if (run.length) runs.push(run);
  return runs.filter((r) => r.length >= 2);
}

/** Sizes a mask/rect to cover the whole (viewport-local) plane, so it never clips. */
export function spanEverything<T extends SVGElement>(el: T): T {
  el.setAttribute("x", "-100000");
  el.setAttribute("y", "-100000");
  el.setAttribute("width", "200000");
  el.setAttribute("height", "200000");
  return el;
}

/**
 * The middle vertex of a (multi)line's longest run, projected — a flag anchor
 * that's guaranteed to sit on the river itself (unlike its centroid, which a
 * curved or branching course can throw out into the land or sea).
 */
export function lineMidpoint(
  projection: GeoProjection,
  geom: { type: string; coordinates: number[][] | number[][][] }
): [number, number] | null {
  const runs = (geom.type === "LineString"
    ? [geom.coordinates]
    : geom.coordinates) as [number, number][][];
  let longest: [number, number][] | null = null;
  for (const run of runs) {
    if (!longest || run.length > longest.length) longest = run;
  }
  if (!longest || longest.length === 0) return null;
  const xy = projection(longest[Math.floor(longest.length / 2)]);
  return xy && Number.isFinite(xy[0]) && Number.isFinite(xy[1]) ? [xy[0], xy[1]] : null;
}

/** An SVG path `d` for a polyline. */
export function polyline(points: [number, number][]): string {
  return points
    .map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`)
    .join(" ");
}

/** An SVG path `d` for a closed polygon (a halo hull). */
export function hullPath(points: [number, number][]): string {
  return polyline(points) + " Z";
}

/**
 * A label's tight bounds relative to its anchor (the future translate origin),
 * for sizing the knockout rect. Measured from the live element; falls back to an
 * estimate from the text length when getBBox can't measure (e.g. not yet laid
 * out). The box already encodes the element's text-anchor and baseline.
 */
export function labelBox(
  el: SVGTextElement,
  label: string
): { x: number; y: number; w: number; h: number } {
  try {
    const b = el.getBBox();
    if (b.width > 0) return { x: b.x, y: b.y, w: b.width, h: b.height };
  } catch {
    // getBBox throws if the element isn't rendered; fall through to the estimate.
  }
  const w = label.length * 4.3; // ~7px serif digits/degree marks
  const h = 8;
  const anchorStart = el.getAttribute("text-anchor") === "start";
  return { x: anchorStart ? 0 : -w / 2, y: -h / 2, w, h };
}

/**
 * The position, along the top (`top` = true) or left frame edge, at which to pin
 * a graticule line's label: the screen-x of its topmost in-frame vertex, or the
 * screen-y of its leftmost in-frame vertex — or null if no vertex currently lies
 * within the frame [loX, hiX] × [loY, hiY]. The transform (screen = scale *
 * point + translate) is applied here so the caller needn't reproject on pan.
 */
export function anchorAlongEdge(
  runs: [number, number][][],
  scale: number,
  tx: number,
  ty: number,
  top: boolean,
  loX: number,
  hiX: number,
  loY: number,
  hiY: number
): number | null {
  let bestKey = Infinity; // minimized: screen-y up top, screen-x down the left
  let bestAlong: number | null = null;
  for (const run of runs) {
    for (const p of run) {
      const sx = scale * p[0] + tx;
      const sy = scale * p[1] + ty;
      if (sx < loX || sx > hiX || sy < loY || sy > hiY) continue;
      const key = top ? sy : sx;
      if (key < bestKey) {
        bestKey = key;
        bestAlong = top ? sx : sy;
      }
    }
  }
  return bestAlong;
}
