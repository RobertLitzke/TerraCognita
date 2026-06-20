import {
  geoPath,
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
