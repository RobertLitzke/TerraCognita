import { PlaceFeature } from "../core/geography";

/**
 * Free-text name matching for the Population pursuit. The player types into a
 * bare box — there is no dropdown of answers to lean on — so this is the whole
 * of "did they name a real place?": fold case/accents/punctuation, honour
 * curated aliases, and forgive small typos *without* letting a near-twin steal a
 * claim (a typo of "Niger" must never land on "Nigeria").
 *
 * Pure and DOM-free, so it can be reasoned about (and tested) on its own.
 */

/** A single place a query resolved to. */
export interface PlaceMatch {
  id: string;
  name: string;
  population: number;
}

/**
 * What a typed query resolved to. An exact (alias/accent-folded) hit claims
 * *every* unclaimed place that shares the name at once — so the two Cartagenas
 * both fall on one guess; `already` means every such place was already held.
 * `none` carries nothing to reveal.
 */
export type ResolveResult =
  | { status: "ok"; matches: PlaceMatch[] }
  | { status: "already"; name: string }
  | { status: "none" };

/** Filler tokens dropped during normalisation ("The Gambia" → "gambia"). */
const STOPWORDS = new Set(["the", "and"]);
/** A few one-way token rewrites that unify common spellings. */
const TOKEN_ALIASES: Record<string, string> = { saint: "st", ste: "st", mount: "mt" };

/**
 * Folds a name to a comparable key: lowercase, accents stripped, punctuation to
 * spaces, filler words dropped, a few tokens unified. "Côte d'Ivoire" →
 * "cote divoire"… → "cote divoire"; "St. Petersburg" → "st petersburg".
 */
export function normalize(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // combining diacritics
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter((t) => t && !STOPWORDS.has(t))
    .map((t) => TOKEN_ALIASES[t] ?? t)
    .join(" ");
}

interface Entry {
  id: string;
  name: string;
  population: number;
  /** Normalised forms of the display name and every alias. */
  keys: string[];
}

export class Matcher {
  private readonly entries: Entry[];
  private readonly byId = new Map<string, Entry>();
  /** Normalised key -> ids that share it (collisions are common for cities). */
  private readonly exact = new Map<string, string[]>();

  constructor(features: PlaceFeature[]) {
    this.entries = features.map((f) => {
      const p = f.properties;
      const keys = Array.from(
        new Set([p.name, ...(p.names ?? [])].map(normalize).filter(Boolean))
      );
      return { id: p.id, name: p.name, population: p.population ?? 0, keys };
    });
    for (const entry of this.entries) {
      this.byId.set(entry.id, entry);
      for (const key of entry.keys) {
        const ids = this.exact.get(key);
        if (ids) ids.push(entry.id);
        else this.exact.set(key, [entry.id]);
      }
    }
  }

  /**
   * Resolves a typed query against the pool. Exact (alias/accent-folded) hits
   * win outright; otherwise a single, unambiguous near-miss within a small edit
   * distance is accepted. `claimedIds` lets an already-held place report back as
   * such (so re-typing it is quietly ignored, not mistaken for nothing).
   */
  resolve(query: string, claimedIds: ReadonlySet<string>): ResolveResult {
    const q = normalize(query);
    if (!q) return { status: "none" };

    // An exact name claims every place that bears it (both Cartagenas at once);
    // a forgiven typo is too risky to multi-claim, so it takes a single place.
    const exactIds = this.exact.get(q);
    if (exactIds) return this.claimAll(exactIds, claimedIds);

    const fuzzyId = this.fuzzy(q);
    return fuzzyId ? this.claimAll([fuzzyId], claimedIds) : { status: "none" };
  }

  /**
   * Claims every still-unclaimed place among `ids` (highest population first, so
   * the roll reads big-to-small). If all of them are already held, reports the
   * biggest as `already` so re-typing the name is quietly ignored, not missed.
   */
  private claimAll(ids: string[], claimedIds: ReadonlySet<string>): ResolveResult {
    const sorted = ids
      .map((id) => this.byId.get(id)!)
      .sort((a, b) => b.population - a.population);
    const fresh = sorted.filter((e) => !claimedIds.has(e.id));
    if (fresh.length === 0) return { status: "already", name: sorted[0].name };
    return {
      status: "ok",
      matches: fresh.map((e) => ({ id: e.id, name: e.name, population: e.population })),
    };
  }

  /**
   * The closest place within tolerance, or null. Accepts a near-miss only when a
   * *single* place owns the best distance — if two different places tie for
   * closest (the Niger/Nigeria trap), nothing is claimed. Very short queries are
   * left to exact matching, where a one-letter slip is too cheap to trust.
   */
  private fuzzy(q: string): string | null {
    if (q.length < 4) return null;
    const tolerance = q.length <= 6 ? 1 : 2;

    let bestDist = Infinity;
    let bestId: string | null = null;
    let tied = false;
    for (const entry of this.entries) {
      for (const key of entry.keys) {
        // Length gap alone already exceeds tolerance — skip the DP.
        if (Math.abs(key.length - q.length) > tolerance) continue;
        const d = editDistance(q, key, tolerance);
        if (d > tolerance) continue;
        if (d < bestDist) {
          bestDist = d;
          bestId = entry.id;
          tied = false;
        } else if (d === bestDist && entry.id !== bestId) {
          tied = true;
        }
      }
    }
    return bestId !== null && !tied ? bestId : null;
  }
}

/**
 * Levenshtein distance, bailing out (returning `limit + 1`) once every cell in a
 * row exceeds `limit` — so a far-off candidate costs only a row or two.
 */
function editDistance(a: string, b: string, limit: number): number {
  const n = a.length;
  const m = b.length;
  if (Math.abs(n - m) > limit) return limit + 1;
  let prev = new Array(m + 1);
  let curr = new Array(m + 1);
  for (let j = 0; j <= m; j++) prev[j] = j;
  for (let i = 1; i <= n; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    for (let j = 1; j <= m; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      if (curr[j] < rowMin) rowMin = curr[j];
    }
    if (rowMin > limit) return limit + 1;
    [prev, curr] = [curr, prev];
  }
  return prev[m];
}
