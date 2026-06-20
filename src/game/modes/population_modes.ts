import { POP_CITY_KEY, POP_COUNTRY_KEY } from "../../core/geography";
import { Pursuit, PursuitVariant } from "../pursuit";

/**
 * A timed "conquest" variant of the Population pursuit. Unlike a `GameMode` it
 * carries no per-round logic — the `ConquestEngine` owns the clock and the
 * `Matcher` owns correctness. `target` says whether the player names whole
 * countries or individual cities; `regionKey` ties it to the matching datasets.
 */
export interface ConquestMode extends PursuitVariant {
  readonly target: "country" | "city";
}

export const POPULATION_COUNTRIES_MODE: ConquestMode = {
  id: "population-countries",
  title: "Countries",
  blurb: "Name nations against the glass; each fills the bar by its millions.",
  target: "country",
  regionKey: POP_COUNTRY_KEY,
};

export const POPULATION_CITIES_MODE: ConquestMode = {
  id: "population-cities",
  title: "Cities",
  blurb: "Summon cities from memory — the populous fall first, the long tail wins runs.",
  target: "city",
  regionKey: POP_CITY_KEY,
};

export const POPULATION_PURSUIT: Pursuit = {
  id: "population",
  title: "Population",
  kind: "conquest",
  variants: [POPULATION_COUNTRIES_MODE, POPULATION_CITIES_MODE],
};

/** Narrows a variant to a conquest mode (every variant of a conquest pursuit). */
export function asConquestMode(variant: PursuitVariant): ConquestMode {
  return variant as ConquestMode;
}
