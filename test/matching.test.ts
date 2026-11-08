import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { AdminLevel, PlaceCollection, PlaceFeature, WORLD } from "../src/core/geography";
import { Matcher, normalize, ResolveResult } from "../src/game/matching";

/** Compiled to dist-test/test/, so the repo root is two levels up. */
const DATA_DIR = join(__dirname, "..", "..", "data", "geometry");

function loadFeatures(file: string): PlaceFeature[] {
  const collection: PlaceCollection = JSON.parse(readFileSync(join(DATA_DIR, file), "utf8"));
  return collection.features;
}

function place(id: string, name: string, population = 0, names?: string[]): PlaceFeature {
  return {
    type: "Feature",
    geometry: { type: "Point", coordinates: [0, 0] },
    properties: { id, name, adminLevel: AdminLevel.City, hierarchy: [WORLD], population, names },
  };
}

const NONE: ReadonlySet<string> = new Set();

/** The ids a query claimed, in roll order — or the bare status when it claimed none. */
function claim(matcher: Matcher, query: string, claimed: ReadonlySet<string> = NONE): string[] | string {
  const result: ResolveResult = matcher.resolve(query, claimed);
  return result.status === "ok" ? result.matches.map((m) => m.id) : result.status;
}

describe("normalize", () => {
  it("folds case, accents and punctuation", () => {
    assert.equal(normalize("Côte d'Ivoire"), "cote d ivoire");
    assert.equal(normalize("  SÃO   Tomé & Príncipe "), "sao tome principe");
  });

  it("drops filler words", () => {
    assert.equal(normalize("The Gambia"), "gambia");
    assert.equal(normalize("Trinidad and Tobago"), "trinidad tobago");
  });

  it("unifies saint/mount spellings", () => {
    assert.equal(normalize("St. Petersburg"), "st petersburg");
    assert.equal(normalize("Saint Petersburg"), "st petersburg");
    assert.equal(normalize("Mount Everest"), "mt everest");
  });

  it("reduces punctuation-only input to nothing", () => {
    assert.equal(normalize(" -- ' "), "");
  });
});

describe("Matcher", () => {
  const matcher = new Matcher([
    place("NE", "Niger", 23),
    place("NG", "Nigeria", 200),
    place("AT", "Austria", 9),
    place("AU", "Australia", 25),
    place("MM", "Myanmar", 54, ["Burma"]),
    place("CART-ES", "Cartagena", 2),
    place("CART-CO", "Cartagena", 9),
    place("CHAD", "Chad", 16),
  ]);

  it("matches the display name and its aliases", () => {
    assert.deepEqual(claim(matcher, "myanmar"), ["MM"]);
    assert.deepEqual(claim(matcher, "Burma"), ["MM"]);
  });

  it("carries the name and population of what it claimed", () => {
    assert.deepEqual(matcher.resolve("Burma", NONE), {
      status: "ok",
      matches: [{ id: "MM", name: "Myanmar", population: 54 }],
    });
  });

  it("claims every place sharing an exact name, biggest first", () => {
    assert.deepEqual(claim(matcher, "Cartagena"), ["CART-CO", "CART-ES"]);
  });

  it("claims only what is still unclaimed", () => {
    assert.deepEqual(claim(matcher, "Cartagena", new Set(["CART-CO"])), ["CART-ES"]);
  });

  it("reports `already` once every bearer of the name is held", () => {
    assert.deepEqual(matcher.resolve("Cartagena", new Set(["CART-CO", "CART-ES"])), {
      status: "already",
      name: "Cartagena",
    });
  });

  it("forgives a small typo", () => {
    assert.deepEqual(claim(matcher, "australa"), ["AU"]);
    assert.deepEqual(claim(matcher, "myanmr"), ["MM"]);
  });

  it("reports a typo of a held place as `already`", () => {
    assert.equal(claim(matcher, "australa", new Set(["AU"])), "already");
  });

  it("never lets an exact name fall to its near-twin", () => {
    assert.deepEqual(claim(matcher, "Niger"), ["NE"]);
    assert.deepEqual(claim(matcher, "Nigeria"), ["NG"]);
  });

  it("claims nothing when two places tie for closest", () => {
    assert.equal(claim(matcher, "austrlia"), "none");
  });

  it("does not multi-claim on a typo of a shared name", () => {
    assert.equal(claim(matcher, "cartagna"), "none");
  });

  it("leaves short queries to exact matching", () => {
    assert.deepEqual(claim(matcher, "chad"), ["CHAD"]);
    assert.equal(claim(matcher, "cha"), "none");
  });

  it("claims nothing for gibberish or empty input", () => {
    assert.equal(claim(matcher, "xqzzy"), "none");
    assert.equal(claim(matcher, ""), "none");
    assert.equal(claim(matcher, " ' "), "none");
  });
});

describe("Matcher on the shipped datasets", () => {
  const countries = new Matcher(loadFeatures("world.json"));
  const cities = new Matcher(loadFeatures("cities.json"));

  it("resolves the common names for a country", () => {
    for (const name of ["USA", "America", "United States", "the states"]) {
      assert.deepEqual(claim(countries, name), ["US"], name);
    }
    assert.deepEqual(claim(countries, "china"), ["CN"]);
    assert.deepEqual(claim(countries, "People's Republic of China"), ["CN"]);
    assert.deepEqual(claim(countries, "Burma"), ["MM"]);
    assert.deepEqual(claim(countries, "Gambia"), ["GM"]);
  });

  it("accepts accented and plain spellings alike", () => {
    assert.deepEqual(claim(countries, "Côte d'Ivoire"), ["CI"]);
    assert.deepEqual(claim(countries, "cote d'ivoire"), ["CI"]);
    assert.deepEqual(claim(countries, "ivory coast"), ["CI"]);
  });

  it("keeps Niger and Nigeria apart", () => {
    assert.deepEqual(claim(countries, "Niger"), ["NE"]);
    assert.deepEqual(claim(countries, "Nigeria"), ["NG"]);
  });

  it("forgives a typo only when one country is closest", () => {
    assert.deepEqual(claim(countries, "australa"), ["AU"]);
    assert.equal(claim(countries, "austrlia"), "none");
  });

  it("claims both cities of a shared name, biggest first", () => {
    assert.deepEqual(claim(cities, "Cartagena"), ["CARTAGENA-CO", "CARTAGENA-ES"]);
    assert.deepEqual(claim(cities, "San Jose"), ["SAN_JOSE-US", "SAN_JOSE-CR"]);
    assert.deepEqual(claim(cities, "London", new Set(["LONDON-GB"])), ["LONDON-CA"]);
  });
});
