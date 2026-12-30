import type { Feature, FeatureCollection, Geometry } from "geojson";
import { Country } from "./countries";

/**
 * Core geography model.
 *
 * `AdminLevel` describes *what a quizzed feature is*. Continent and country are
 * organizational levels that appear in a feature's `hierarchy` but are not, by
 * themselves, admin levels.
 */
export enum AdminLevel {
  Country = "COUNTRY",
  SubCountry = "SUB_COUNTRY", // states, provinces, regions
  City = "CITY", // populated places (Point features), for the Population pursuit
  Peak = "PEAK", // mountains (Point features), for the Natural Features pursuit
  WaterBody = "WATER_BODY", // rivers (LineString), lakes/bays (Polygon)
  // SubState = "SUB_STATE",  // planned (counties, etc.)
}

/** Continents — used only as hierarchy entries, never as an admin level. */
export enum Continent {
  Africa = "AFRICA",
  Antarctica = "ANTARCTICA",
  Asia = "ASIA",
  Europe = "EUROPE",
  NorthAmerica = "NORTH_AMERICA",
  Oceania = "OCEANIA",
  SouthAmerica = "SOUTH_AMERICA",
}

/** The root that sits above every hierarchy. */
export const WORLD = "WORLD";
export type WorldRoot = typeof WORLD;

/**
 * A single entry in a feature's containment path. Ordered broad -> narrow, e.g.
 * a country: [WORLD, EUROPE]; a US state: [WORLD, NORTH_AMERICA, US].
 */
export type HierarchyId = WorldRoot | Continent | Country;

/**
 * A place's seat of government, for the Capitals pursuit. Curated in
 * scripts/capitals.mjs and stamped onto the feature it governs.
 */
export interface Capital {
  /** The capital as prompted and listed in the roll. */
  name: string;
  /**
   * Other accepted names — alternate spellings ("Kiev"), and the other seats of
   * a split government ("Cape Town" for Pretoria). Typing one surfaces `name`.
   */
  names?: string[];
  /** Where it stands, as [lon, lat] — the star dropped on a solved realm. */
  at: [number, number];
}

/** Properties carried on every GeoJSON feature in our datasets. */
export interface PlaceProperties {
  /** Stable key: ISO code (countries) or postal/FIPS (sub-country). */
  id: string;
  /** Display name. */
  name: string;
  adminLevel: AdminLevel;
  hierarchy: HierarchyId[];
  /**
   * A dependency/territory governed by another sovereign (Guernsey, Greenland,
   * Puerto Rico…). Omitted from the quiz by default; see `PlayOptions`.
   */
  territory?: boolean;
  /**
   * Resident population. Carried by countries and cities for the Population
   * pursuit; absent on geometry that has no head-count (most sub-country sets).
   */
  population?: number;
  /**
   * Accepted alternate/colloquial names beyond `name` — "America" for the US,
   * "Burma" for Myanmar, "Saigon" for Ho Chi Minh City. Feeds the free-text
   * matcher (which has no dropdown to lean on); ignored by round modes.
   */
  names?: string[];
  /**
   * The place's capital. Carried by countries and by the sub-country sets that
   * have seats worth quizzing; a place without one (Antarctica, Hong Kong) is
   * set aside by the Capitals pursuit.
   */
  capital?: Capital;
  /**
   * Drawn-as-scenery, never quizzed: a landmark rendered for orientation but not
   * a target (the Great Lakes on the Mountains map). Excluded from the round pool
   * and drawn inert by the renderer.
   */
  context?: boolean;
}

export type PlaceFeature = Feature<Geometry, PlaceProperties>;
export type PlaceCollection = FeatureCollection<Geometry, PlaceProperties>;

/** Named projections resolved by the projection factory. */
export type ProjectionName =
  | "naturalEarth1"
  | "albersUsa"
  | "equalEarth"
  | "mercator";

/** One entry in data/manifest.json. */
export interface DatasetMeta {
  id: string;
  title: string;
  file: string;
  adminLevel: AdminLevel;
  projection: ProjectionName;
  count: number;
  /**
   * Optional projection rotation `[lambda, phi]` (degrees). Used to recenter a
   * regional map on its subject — e.g. each continent on its own longitude.
   */
  rotate?: [number, number];
  /**
   * Optional containment focus. When set, only features whose `hierarchy`
   * includes it are *active* (quizzed and framed); the rest of the dataset is
   * drawn as disabled context. Continent regions point at the whole world and
   * focus on one continent; a country focus (an ISO2 code) scopes a cities
   * dataset down to a single nation.
   */
  focus?: Continent | Country;
  /**
   * Which pursuit/variant keys this dataset can be played under — `"borders"`,
   * `"capitals"`, `"population:country"`, `"population:city"`. Drives the region
   * list per pursuit. Absent ⇒ treated as `["borders"]` (every legacy geometry set).
   */
  pursuits?: string[];
  /** Extra search terms (beyond the title) that surface this dataset. */
  keywords?: string[];
}

export interface Manifest {
  datasets: DatasetMeta[];
}

/** A fully-loaded dataset: its manifest entry plus parsed geometry. */
export interface Dataset {
  meta: DatasetMeta;
  collection: PlaceCollection;
}

/**
 * Features a mode sets aside: not quizzed, and drawn greyed with a hover reason
 * rather than as a playable land. Used by the Flags pursuit for the few realms
 * with no flag on file (Somaliland, N. Cyprus) and by the Capitals pursuit for
 * those with no capital — still drawn so the map reads whole, but plainly out
 * of play.
 */
export interface ExcludedFeatures {
  /** Feature ids to drop from play and grey out. */
  ids: ReadonlySet<string>;
  /** Hover explanation, shown after the feature's name on the greyed land. */
  reason: string;
}

/** Player-chosen options that shape which features are in play. */
export interface PlayOptions {
  /** Include dependencies/territories (Guernsey, Greenland, …). Default false. */
  includeTerritories: boolean;
  /** Features the active mode can't quiz (e.g. realms with no flag or capital). Optional. */
  excluded?: ExcludedFeatures;
}

export const DEFAULT_PLAY_OPTIONS: PlayOptions = { includeTerritories: false };

/** The pursuit/variant key a dataset must list to appear under that pursuit. */
export const BORDERS_KEY = "borders";
export const FLAGS_KEY = "flags";
export const CAPITALS_KEY = "capitals";
export const POP_COUNTRY_KEY = "population:country";
export const POP_CITY_KEY = "population:city";
export const NATURAL_MOUNTAINS_KEY = "natural:mountains";
export const NATURAL_WATER_KEY = "natural:water";

/**
 * Whether a dataset is a Natural Features set (peaks or water bodies). These play
 * over a national-borders backdrop drawn beneath them, so the screen loads that
 * backdrop and the renderer draws the features (points/lines/polygons) on top.
 */
export function isNaturalDataset(meta: DatasetMeta): boolean {
  return meta.adminLevel === AdminLevel.Peak || meta.adminLevel === AdminLevel.WaterBody;
}

/**
 * The lands around a sub-country set, taken from the world's: every country but
 * the one the set divides up. The US projection is a cone fitted to one country
 * and can't hold the far side of the world, so there only the Americas are kept.
 */
export function neighbouringLands(
  dataset: Dataset,
  world: Dataset
): { home: PlaceFeature | undefined; lands: PlaceFeature[] } {
  const { hierarchy } = (dataset.collection.features[0] as PlaceFeature).properties;
  const country = hierarchy[hierarchy.length - 1];
  const all = world.collection.features as PlaceFeature[];
  return {
    home: all.find((f) => f.properties.id === country),
    lands: all.filter(
      ({ properties: p }) =>
        p.id !== country &&
        (dataset.meta.projection !== "albersUsa" ||
          p.hierarchy.includes(Continent.NorthAmerica) ||
          p.hierarchy.includes(Continent.SouthAmerica))
    ),
  };
}

/**
 * Whether a dataset may be played under a given pursuit/variant key. Legacy
 * geometry sets carry no `pursuits` field and are borders-only by default.
 */
export function datasetSupports(meta: DatasetMeta, key: string): boolean {
  return (meta.pursuits ?? [BORDERS_KEY]).includes(key);
}

/**
 * Whether a feature is *active* (in the focus) for a dataset. Datasets with no
 * `focus` treat every feature as active; a focused (continent) dataset activates
 * only the features that contain the focus in their hierarchy.
 */
export function isActiveFeature(meta: DatasetMeta, feature: PlaceFeature): boolean {
  return !meta.focus || feature.properties.hierarchy.includes(meta.focus);
}

/**
 * Whether a feature is actually *quizzed*: active for the dataset and not a
 * territory the player chose to omit. Non-quizzed features still get drawn —
 * just as muted, inert context.
 */
export function isQuizzable(
  meta: DatasetMeta,
  feature: PlaceFeature,
  opts: PlayOptions
): boolean {
  if (feature.properties.context) return false; // scenery, never a target
  if (!isActiveFeature(meta, feature)) return false;
  if (!opts.includeTerritories && feature.properties.territory) return false;
  if (opts.excluded?.ids.has(feature.properties.id)) return false; // set aside by the mode
  return true;
}

/** The features the quiz draws its rounds from, honouring the play options. */
export function activeFeatures(dataset: Dataset, opts: PlayOptions): PlaceFeature[] {
  return (dataset.collection.features as PlaceFeature[]).filter((f) =>
    isQuizzable(dataset.meta, f, opts)
  );
}
