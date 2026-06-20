/**
 * A faint background graticule: the meridians (constant longitude) and parallels
 * (constant latitude) that overlay the map. The lines are sampled densely enough
 * in lon/lat that, once projected, their straight-segment polylines read as the
 * smooth curves the projection makes of them. The renderer projects this once,
 * drops it in the pan/zoom viewport (so it scales and pans with the land for
 * free), and clips it to the frame — lines outside the mapped region fall away.
 */

/** One meridian or parallel: its degree value and its sampled [lon, lat] path. */
export interface GraticuleLine {
  /** Longitude of a meridian, or latitude of a parallel, in degrees. */
  value: number;
  /** Densely sampled [lon, lat] vertices along the line. */
  points: [number, number][];
}

export interface Graticule {
  meridians: GraticuleLine[];
  parallels: GraticuleLine[];
}

/**
 * Northernmost/southernmost *labelled* parallel. The poles are uninteresting for
 * these country maps and send cylindrical projections (Mercator) toward infinity.
 */
const PARALLEL_LIMIT = 80;
/**
 * How far toward the poles meridians are *drawn* — past the last parallel, so a
 * meridian still reaches (and is labelled at) the top frame edge on a map fitted
 * to mid-latitudes, rather than stopping short inside the frame.
 */
const MERIDIAN_EXTENT = 88;

/**
 * Builds a graticule at `step`-degree spacing between lines, sampled every
 * `sample` degrees along each line. Parallels are sampled in a ±178° window
 * around `centerLon` (the projection's centre longitude) so they never straddle
 * the antimeridian — projecting a wrap directly would streak a line clear across
 * the map. Meridians are single longitudes, so they never wrap.
 */
export function buildGraticule(centerLon = 0, step = 10, sample = 4): Graticule {
  const meridians: GraticuleLine[] = [];
  for (let lon = -180; lon <= 180; lon += step) {
    const points: [number, number][] = [];
    for (let lat = -MERIDIAN_EXTENT; lat <= MERIDIAN_EXTENT; lat += sample) {
      points.push([lon, lat]);
    }
    meridians.push({ value: lon, points });
  }

  const parallels: GraticuleLine[] = [];
  const lonFrom = centerLon - 178;
  const lonTo = centerLon + 178;
  for (let lat = -PARALLEL_LIMIT; lat <= PARALLEL_LIMIT; lat += step) {
    const points: [number, number][] = [];
    for (let lon = lonFrom; lon <= lonTo; lon += sample) points.push([lon, lat]);
    parallels.push({ value: lat, points });
  }

  return { meridians, parallels };
}

/** Formats a meridian's longitude as compact cardinal text: `15°E`, `0°`, `180°`. */
export function formatMeridian(lon: number): string {
  const v = (((lon % 360) + 540) % 360) - 180; // normalize to (-180, 180]
  const deg = Math.round(Math.abs(v));
  if (deg === 0) return "0°";
  if (deg === 180) return "180°";
  return `${deg}°${v > 0 ? "E" : "W"}`;
}

/** Formats a parallel's latitude as compact cardinal text: `45°N`, `0°`, `20°S`. */
export function formatParallel(lat: number): string {
  const deg = Math.round(Math.abs(lat));
  if (deg === 0) return "0°";
  return `${deg}°${lat > 0 ? "N" : "S"}`;
}
