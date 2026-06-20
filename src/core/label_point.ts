import type { Geometry } from "geojson";

/** Projects a [lon, lat] to screen [x, y], or null if it can't be projected. */
type Projector = (lonlat: [number, number]) => [number, number] | null;

type Point = [number, number];
/** A polygon ring; the outer ring first, any holes after. */
type Ring = Point[];

/**
 * A label anchor for a (multi)polygon, in *projected* (screen) units: the pole
 * of inaccessibility — the interior point farthest from any edge — of the
 * feature's largest polygon.
 *
 * An area-weighted centroid is a poor anchor for a wiggly or scattered region:
 * curved Vietnam's lands in Laos, and an archipelago's drifts out to sea
 * between its islands. The pole of inaccessibility is always well inside the
 * land, so a planted flag or name never strays into a neighbour. Picking the
 * largest polygon first keeps the anchor on the mainland rather than a stray
 * islet.
 *
 * Returns null if the geometry carries no projectable polygon — callers should
 * fall back to the centroid then.
 */
export function labelPoint(project: Projector, geometry: Geometry): Point | null {
  const polygons =
    geometry.type === "Polygon"
      ? [geometry.coordinates]
      : geometry.type === "MultiPolygon"
        ? geometry.coordinates
        : null;
  if (!polygons) return null;

  // Project every polygon, then keep whichever has the largest outer ring; its
  // pole is the natural home for the label.
  let best: Ring[] | null = null;
  let bestArea = -Infinity;
  for (const rings of polygons) {
    const projected: Ring[] = [];
    for (const ring of rings) {
      const out: Ring = [];
      for (const coord of ring) {
        const p = project(coord as Point);
        if (p && Number.isFinite(p[0]) && Number.isFinite(p[1])) out.push(p);
      }
      if (out.length >= 3) projected.push(out);
    }
    if (projected.length === 0) continue;
    const area = ringArea(projected[0]);
    if (area > bestArea) {
      bestArea = area;
      best = projected;
    }
  }
  if (!best) return null;
  return polylabel(best);
}

/** A circle in projected (screen) units: centre and radius. */
export type Disc = { x: number; y: number; r: number };

/**
 * One enclosing disc per polygon of a (multi)polygon, in *projected* units —
 * the building blocks of an archipelago's clickable halo. Each disc is centred
 * on its island's projected bounding box and sized to cover it (with a small
 * pad), but never smaller than `minRadius` so a one-vertex speck still gets a
 * comfortable target. Polygons that don't project are skipped; a non-polygon
 * geometry yields an empty list.
 *
 * These discs aren't drawn directly; `islandHulls` clusters and wraps them.
 */
export function polygonDiscs(
  project: Projector,
  geometry: Geometry,
  minRadius: number,
  pad = 1
): Disc[] {
  const polygons =
    geometry.type === "Polygon"
      ? [geometry.coordinates]
      : geometry.type === "MultiPolygon"
        ? geometry.coordinates
        : null;
  if (!polygons) return [];

  const discs: Disc[] = [];
  for (const rings of polygons) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const coord of rings[0]) {
      const p = project(coord as Point);
      if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minY) minY = p[1];
      if (p[1] > maxY) maxY = p[1];
    }
    if (!Number.isFinite(minX)) continue;
    const halfDiag = Math.hypot(maxX - minX, maxY - minY) / 2;
    discs.push({
      x: (minX + maxX) / 2,
      y: (minY + maxY) / 2,
      r: Math.max(minRadius, halfDiag + pad),
    });
  }
  return discs;
}

/** Points sampled around each disc's rim when tracing a hull around a cluster. */
const HULL_SAMPLES = 12;

/**
 * One clickable hull per cluster of nearby islands, in *projected* units — the
 * archipelago equivalent of a small region's single halo circle. Scattered
 * circles read as confetti (you can't tell which speck belongs to which
 * nation); a hull drawn around each *group* of islands turns a chain into one
 * legible, clickable shape.
 *
 * Islands are first reduced to padded discs (`polygonDiscs`), then union-found
 * into clusters whose discs lie within `mergeGap` of one another, so a compact
 * nation (Marshall Is.) becomes one hull while a truly dispersed one (Kiribati's
 * three island groups, oceans apart) stays as a few. Each cluster's hull is the
 * convex hull of points sampled around its discs, so it fits snugly *around the
 * circles* with the same generous margin. Hulls of fewer than three points are
 * dropped. A non-polygon geometry yields an empty list.
 */
export function islandHulls(
  project: Projector,
  geometry: Geometry,
  minRadius: number,
  mergeGap: number,
  pad = 1
): Ring[] {
  const discs = polygonDiscs(project, geometry, minRadius, pad);
  if (discs.length === 0) return [];

  const hulls: Ring[] = [];
  for (const cluster of clusterDiscs(discs, mergeGap)) {
    const rim: Ring = [];
    for (const i of cluster) {
      const d = discs[i];
      for (let k = 0; k < HULL_SAMPLES; k++) {
        const a = (2 * Math.PI * k) / HULL_SAMPLES;
        rim.push([d.x + d.r * Math.cos(a), d.y + d.r * Math.sin(a)]);
      }
    }
    const hull = convexHull(rim);
    if (hull.length >= 3) hulls.push(hull);
  }
  return hulls;
}

/**
 * Groups discs into clusters by proximity (union-find): two discs join when the
 * gap between their rims is at most `mergeGap`, so a string of near-touching
 * isles becomes one cluster while a disc oceans away stands alone. Returns each
 * cluster as a list of indices into `discs`.
 */
function clusterDiscs(discs: Disc[], mergeGap: number): number[][] {
  const parent = discs.map((_, i) => i);
  const find = (x: number): number => {
    while (parent[x] !== x) x = parent[x] = parent[parent[x]];
    return x;
  };
  for (let i = 0; i < discs.length; i++) {
    for (let j = i + 1; j < discs.length; j++) {
      const a = discs[i], b = discs[j];
      if (Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r <= mergeGap) {
        parent[find(i)] = find(j);
      }
    }
  }
  const groups = new Map<number, number[]>();
  for (let i = 0; i < discs.length; i++) {
    const root = find(i);
    const g = groups.get(root);
    if (g) g.push(i);
    else groups.set(root, [i]);
  }
  return [...groups.values()];
}

/** Convex hull (Andrew's monotone chain) of a point set, counter-clockwise. */
function convexHull(points: Ring): Ring {
  if (points.length < 3) return points.slice();
  const pts = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Point, a: Point, b: Point) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (source: Ring): Ring => {
    const out: Ring = [];
    for (const p of source) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) {
        out.pop();
      }
      out.push(p);
    }
    out.pop(); // drop the last point; it's the first of the other half
    return out;
  };
  return half(pts).concat(half(pts.slice().reverse()));
}

/** Absolute shoelace area of a ring (in projected units). */
function ringArea(ring: Ring): number {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    sum += (ring[j][0] - ring[i][0]) * (ring[j][1] + ring[i][1]);
  }
  return Math.abs(sum) / 2;
}

/**
 * Pole of inaccessibility of a polygon, after Mapbox's `polylabel`: the point
 * deepest inside the polygon, found by recursively quartering the bounding box
 * and pruning cells that can't beat the best interior point found so far.
 * `precision` is the stopping tolerance, in the same (projected) units.
 */
function polylabel(polygon: Ring[], precision = 1): Point {
  const outer = polygon[0];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of outer) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }

  const width = maxX - minX;
  const height = maxY - minY;
  const cellSize = Math.min(width, height);
  // A degenerate (zero-extent) polygon has nowhere to search; use a corner.
  if (cellSize === 0) return [minX, minY];

  const h = cellSize / 2;
  // A max-heap on each cell's optimistic best (`max`); explore the most
  // promising cell first so pruning bites early.
  const queue = new Heap<Cell>((a, b) => b.max - a.max);

  // Seed with a grid of cells covering the bounding box.
  for (let x = minX; x < maxX; x += cellSize) {
    for (let y = minY; y < maxY; y += cellSize) {
      queue.push(new Cell(x + h, y + h, h, polygon));
    }
  }

  // Take the centroid as a first guess, and the bbox centre as another.
  let best = centroidCell(polygon);
  const bboxCell = new Cell(minX + width / 2, minY + height / 2, 0, polygon);
  if (bboxCell.d > best.d) best = bboxCell;

  while (queue.length) {
    const cell = queue.pop() as Cell;
    if (cell.d > best.d) best = cell;
    // No child of this cell can beat the incumbent by more than `precision`.
    if (cell.max - best.d <= precision) continue;
    const child = cell.h / 2;
    queue.push(new Cell(cell.x - child, cell.y - child, child, polygon));
    queue.push(new Cell(cell.x + child, cell.y - child, child, polygon));
    queue.push(new Cell(cell.x - child, cell.y + child, child, polygon));
    queue.push(new Cell(cell.x + child, cell.y + child, child, polygon));
  }

  return [best.x, best.y];
}

/** A candidate square: its centre, half-size, and distance to the polygon. */
class Cell {
  readonly d: number; // signed distance from centre to polygon (>0 inside)
  readonly max: number; // best distance any point in this cell could have

  constructor(
    readonly x: number,
    readonly y: number,
    readonly h: number,
    polygon: Ring[]
  ) {
    this.d = pointToPolygonDist(x, y, polygon);
    this.max = this.d + this.h * Math.SQRT2;
  }
}

/** A zero-size cell at the polygon's area-weighted centroid. */
function centroidCell(polygon: Ring[]): Cell {
  let area = 0, x = 0, y = 0;
  const ring = polygon[0];
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    const f = a[0] * b[1] - b[0] * a[1];
    x += (a[0] + b[0]) * f;
    y += (a[1] + b[1]) * f;
    area += f * 3;
  }
  if (area === 0) return new Cell(ring[0][0], ring[0][1], 0, polygon);
  return new Cell(x / area, y / area, 0, polygon);
}

/**
 * Signed distance from (x, y) to the polygon: positive when the point is
 * inside, negative when outside, magnitude = distance to the nearest edge.
 */
function pointToPolygonDist(x: number, y: number, polygon: Ring[]): number {
  let inside = false;
  let minDistSq = Infinity;
  for (const ring of polygon) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i], b = ring[j];
      if (a[1] > y !== b[1] > y &&
          x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) {
        inside = !inside;
      }
      minDistSq = Math.min(minDistSq, segDistSq(x, y, a, b));
    }
  }
  return (inside ? 1 : -1) * Math.sqrt(minDistSq);
}

/** Squared distance from (px, py) to segment a–b. */
function segDistSq(px: number, py: number, a: Point, b: Point): number {
  let x = a[0], y = a[1];
  let dx = b[0] - x, dy = b[1] - y;
  if (dx !== 0 || dy !== 0) {
    const t = ((px - x) * dx + (py - y) * dy) / (dx * dx + dy * dy);
    if (t > 1) {
      x = b[0];
      y = b[1];
    } else if (t > 0) {
      x += dx * t;
      y += dy * t;
    }
  }
  dx = px - x;
  dy = py - y;
  return dx * dx + dy * dy;
}

/** Minimal binary heap; pops the element ranked first by `compare`. */
class Heap<T> {
  private readonly items: T[] = [];
  constructor(private readonly compare: (a: T, b: T) => number) {}

  get length(): number {
    return this.items.length;
  }

  push(item: T): void {
    this.items.push(item);
    let i = this.items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.compare(this.items[i], this.items[parent]) >= 0) break;
      [this.items[i], this.items[parent]] = [this.items[parent], this.items[i]];
      i = parent;
    }
  }

  pop(): T | undefined {
    const top = this.items[0];
    const last = this.items.pop();
    if (this.items.length > 0 && last !== undefined) {
      this.items[0] = last;
      let i = 0;
      const n = this.items.length;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let smallest = i;
        if (l < n && this.compare(this.items[l], this.items[smallest]) < 0) smallest = l;
        if (r < n && this.compare(this.items[r], this.items[smallest]) < 0) smallest = r;
        if (smallest === i) break;
        [this.items[i], this.items[smallest]] = [this.items[smallest], this.items[i]];
        i = smallest;
      }
    }
    return top;
  }
}
