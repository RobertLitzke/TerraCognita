// =============================================================================
// continents.mjs  (dev-only helper, used by build-data.mjs)
//
// Describes one selectable region per continent (Africa, Asia, Europe, …). Each
// continent quizzes the countries it contains, but renders against the whole
// world: every continent region points at the same world.json and carries a
// `focus` (the continent slug). At runtime, countries in the focus are active
// (quizzed, framed); the rest are drawn as disabled context.
//
// Each regional map is recentered on its continent's spherical centroid
// longitude (`rotate`) so the focus frames tightly — this is what keeps Oceania,
// which straddles the antimeridian, from smearing across the whole globe.
//
// A country's continent is read from its hierarchy ([WORLD, CONTINENT]).
// Antarctica is skipped (a single "country" makes for no quiz).
// =============================================================================

import { geoCentroid } from "d3-geo";

/**
 * Longitude-only rotation that recenters a projection on a FeatureCollection's
 * spherical centroid: `[-lon, 0]` (north stays up). Keeps a focus framed tightly
 * and stops sets that straddle the antimeridian (Oceania, Russia) from smearing
 * across the whole globe. Returns `undefined` for an empty collection.
 */
export function centroidRotate(fc) {
  if (!fc.features.length) return undefined;
  const [lon] = geoCentroid(fc);
  return [-Math.round(lon * 10) / 10, 0];
}

/** Continents offered as regions, in menu order. */
const CONTINENTS = [
  { slug: "AFRICA", name: "Africa", id: "africa" },
  { slug: "ASIA", name: "Asia", id: "asia" },
  { slug: "EUROPE", name: "Europe", id: "europe" },
  { slug: "NORTH_AMERICA", name: "North America", id: "north-america" },
  { slug: "OCEANIA", name: "Oceania", id: "oceania" },
  { slug: "SOUTH_AMERICA", name: "South America", id: "south-america" },
];

/**
 * @param {{features: Array<{properties: {hierarchy: string[]}}>}} worldFc
 *   A reshaped world FeatureCollection (countries) carrying `hierarchy`.
 * @returns {Array<{ id, name, focus, rotate, count }>}
 *   One manifest-ready descriptor per continent (all referencing world.json).
 */
export function deriveContinentRegions(worldFc) {
  return CONTINENTS.map(({ slug, name, id }) => {
    const features = worldFc.features.filter(
      (f) => f.properties?.hierarchy?.[1] === slug
    );
    // Center the projection on the continent (longitude only keeps north up).
    const rotate = centroidRotate({ type: "FeatureCollection", features });
    // Count what's quizzed by default (territories are off unless opted in).
    const count = features.filter((f) => !f.properties?.territory).length;
    return { id, name, focus: slug, rotate, count };
  });
}

/**
 * Manifest-ready Cities regions, all pointing at cities.json and scoped by
 * `focus`: the whole world, each continent that has cities, and each country
 * with at least `minPerCountry` cities. Continent/country maps render world.json
 * as a framed backdrop (the screen swaps the file); the rotate keeps each focus
 * centered. A country's display name comes from the world set.
 *
 * @param {{features: Array<{properties:{hierarchy:string[]}}>}} citiesFc  Cities (CITY features).
 * @param {{features: Array<{properties:{id:string,name:string}}>}} worldFc  Countries, for names.
 * @param {number} minPerCountry  Floor on cities for a per-country region to appear.
 */
export function deriveCityRegions(citiesFc, worldFc, minPerCountry = 3) {
  const cityMeta = (extra) => ({
    file: "geometry/cities.json",
    adminLevel: "CITY",
    projection: "naturalEarth1",
    pursuits: ["population:city"],
    ...extra,
  });
  const within = (features) => ({ type: "FeatureCollection", features });
  const nameById = new Map(worldFc.features.map((f) => [f.properties.id, f.properties.name]));

  const regions = [
    cityMeta({
      id: "cities",
      title: "The Whole World",
      count: citiesFc.features.length,
      keywords: ["cities", "populated places", "world"],
    }),
  ];

  // One region per continent that actually carries cities, in menu order.
  for (const { slug, name, id } of CONTINENTS) {
    const features = citiesFc.features.filter((f) => f.properties.hierarchy[1] === slug);
    if (features.length === 0) continue;
    regions.push(
      cityMeta({
        id: `cities-${id}`,
        title: name,
        focus: slug,
        rotate: centroidRotate(within(features)),
        count: features.length,
        keywords: ["cities", "continent"],
      })
    );
  }

  // One region per country with enough cities, alphabetical by display name.
  const byCountry = new Map();
  for (const f of citiesFc.features) {
    const iso2 = f.properties.hierarchy[2];
    if (!iso2) continue;
    (byCountry.get(iso2) ?? byCountry.set(iso2, []).get(iso2)).push(f);
  }
  const countryRows = [];
  for (const [iso2, features] of byCountry) {
    if (features.length < minPerCountry) continue;
    const name = nameById.get(iso2) || iso2;
    countryRows.push(
      cityMeta({
        id: `cities-${iso2.toLowerCase()}`,
        title: `${name} · Cities`,
        focus: iso2,
        rotate: centroidRotate(within(features)),
        count: features.length,
        keywords: ["cities", name.toLowerCase()],
      })
    );
  }
  countryRows.sort((a, b) => a.title.localeCompare(b.title));
  return [...regions, ...countryRows];
}
