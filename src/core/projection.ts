import {
  geoPath,
  geoAlbers,
  geoNaturalEarth1,
  geoAlbersUsa,
  geoEqualEarth,
  geoMercator,
  GeoProjection,
  GeoPath,
} from "d3-geo";
import { PlaceCollection, ProjectionName } from "./geography";

const FACTORIES: Record<ProjectionName, () => GeoProjection> = {
  naturalEarth1: geoNaturalEarth1,
  albersUsa: geoAlbersUsa,
  equalEarth: geoEqualEarth,
  mercator: geoMercator,
};

/** Builds a fresh d3 projection by name (falls back to Natural Earth). */
export function createProjection(name: ProjectionName): GeoProjection {
  const factory = FACTORIES[name] ?? geoNaturalEarth1;
  return factory();
}

/** A box in projected units: left, top, right, bottom. */
export type Box = [number, number, number, number];

/**
 * How to draw the lands around a fitted map. The composite `albersUsa` cuts
 * everything outside its own three panels, so its neighbours are drawn with the
 * plain conic that its main panel is made from, and must be kept out of the
 * boxes where it sets Alaska and Hawaii. Any other projection serves as it is.
 */
export function surroundings(
  name: ProjectionName,
  fitted: GeoProjection
): { path: GeoPath; insets: Box[] } {
  if (name !== "albersUsa") return { path: geoPath(fitted), insets: [] };
  const k = fitted.scale();
  const [x, y] = fitted.translate();
  // d3's own panel bounds, as fractions of the scale (see d3-geo albersUsa.js).
  const box = (l: number, t: number, r: number, b: number): Box => [
    x + l * k,
    y + t * k,
    x + r * k,
    y + b * k,
  ];
  return {
    path: geoPath(geoAlbers().scale(k).translate([x, y])),
    insets: [box(-0.425, 0.12, -0.214, 0.234), box(-0.214, 0.166, -0.115, 0.234)],
  };
}

/**
 * Returns a `GeoPath` whose projection is fitted to a `width` x `height` box
 * (with padding) so the whole dataset frames itself nicely. An optional
 * `rotate` recenters the projection before fitting (e.g. per-continent maps).
 */
export function createFittedPath(
  name: ProjectionName,
  collection: PlaceCollection,
  width: number,
  height: number,
  padding = 12,
  rotate?: [number, number]
): GeoPath {
  const projection = createProjection(name);
  // geoAlbersUsa (a composite) has no .rotate; only rotate when supported.
  if (rotate && typeof projection.rotate === "function") {
    projection.rotate([rotate[0], rotate[1]]);
  }
  projection.fitExtent(
    [
      [padding, padding],
      [width - padding, height - padding],
    ],
    collection as never
  );
  return geoPath(projection);
}
