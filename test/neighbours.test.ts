import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AdminLevel, Dataset, PlaceFeature, ProjectionName, neighbouringLands } from "../src/core/geography";
import { landBorders } from "../src/core/map_geometry";

/** A unit square with its lower-left corner at (x, 0). */
function square(id: string, x: number, hierarchy: string[]): PlaceFeature {
  const ring = [[x, 0], [x, 1], [x + 1, 1], [x + 1, 0], [x, 0]];
  return {
    type: "Feature",
    geometry: { type: "Polygon", coordinates: [ring] },
    properties: { id, name: id, adminLevel: AdminLevel.Country, hierarchy },
  } as unknown as PlaceFeature;
}

function set(projection: ProjectionName, features: PlaceFeature[]): Dataset {
  return {
    meta: { id: "t", title: "T", file: "", adminLevel: AdminLevel.SubCountry, projection, count: 1 },
    collection: { type: "FeatureCollection", features },
  };
}

const WORLD_SET = set("naturalEarth1", [
  square("CA", 0, ["WORLD", "NORTH_AMERICA", "CA"]),
  square("US", 1, ["WORLD", "NORTH_AMERICA", "US"]),
  square("FR", 9, ["WORLD", "EUROPE", "FR"]),
]);
const PROVINCE = square("AB", 0, ["WORLD", "NORTH_AMERICA", "CA"]);

describe("the lands around a set of provinces", () => {
  it("are every country but the one divided up", () => {
    const { home, lands } = neighbouringLands(set("naturalEarth1", [PROVINCE]), WORLD_SET);
    assert.equal(home?.properties.id, "CA");
    assert.deepEqual(lands.map((f) => f.properties.id), ["US", "FR"]);
  });

  it("keep to the Americas on the composite US projection", () => {
    const { lands } = neighbouringLands(set("albersUsa", [PROVINCE]), WORLD_SET);
    assert.deepEqual(lands.map((f) => f.properties.id), ["US"]);
  });

  it("share only the land border, never the coast", () => {
    const { home, lands } = neighbouringLands(set("naturalEarth1", [PROVINCE]), WORLD_SET);
    assert.deepEqual(landBorders(home!, lands), [[[1, 1], [1, 0]]]);
  });
});
