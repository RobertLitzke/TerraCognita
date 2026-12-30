import { UrlParamManager } from "./core/url_params";
import { SettingsSelection, StoredSettings } from "./ui/settings_screen";

/**
 * Persistence + sharing for the settings screen: serialise a selection to ids,
 * stash the last-used one in localStorage, track a per-region/permutation top
 * score, and encode a selection into (and out of) a shareable URL.
 *
 * Storage is best-effort — every read/write is wrapped so private-mode or a
 * disabled store degrades to "nothing saved", never an error (mirrors the
 * conquest best-share helpers in conquest_engine.ts).
 */

const SETTINGS_KEY = "terracognita.settings.last";
const SCORE_PREFIX = "terracognita.score.best.";

// --- selection <-> stored ----------------------------------------------------

/** Strips a resolved selection down to the ids worth persisting. */
export function toStored(sel: SettingsSelection): StoredSettings {
  return {
    dataset: sel.dataset.id,
    pursuit: sel.pursuit.id,
    mode: sel.mode.id,
    challenges: sel.challenges.map((c) =>
      c.param !== undefined ? { id: c.id, param: c.param } : { id: c.id }
    ),
    includeTerritories: sel.includeTerritories,
    durationMin: Math.round(sel.durationMs / 60_000),
    // Carried only when the user chose it; undefined keys drop out of JSON, and
    // the share/load paths treat absence as "follow the per-pursuit default".
    plantCountryFlag: sel.plantCountryFlag,
    rounds: sel.rounds,
    showTimer: sel.showTimer,
  };
}

/**
 * The localStorage key a run's best score lives under: region + permutation +
 * whether territories were in play + the length, when cut short. Trials are deliberately excluded, so a run
 * with or without perils competes for the same mark.
 */
export function topScoreKey(s: StoredSettings): string {
  const length = s.rounds ? `:n${s.rounds}` : "";
  return `${s.pursuit}:${s.mode}:${s.dataset}:t${s.includeTerritories ? 1 : 0}${length}`;
}

// --- last-used settings ------------------------------------------------------

export function saveSettings(s: StoredSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // Private mode / storage disabled: settings simply won't persist.
  }
}

export function loadSettings(): StoredSettings | null {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    return raw ? coerceStored(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

// --- top score ---------------------------------------------------------------

export function loadTopScore(key: string): number {
  try {
    const raw = window.localStorage.getItem(SCORE_PREFIX + key);
    const n = raw ? parseInt(raw, 10) : 0;
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

export function saveTopScore(key: string, score: number): void {
  try {
    window.localStorage.setItem(SCORE_PREFIX + key, String(score));
  } catch {
    // Private mode / storage disabled: a best simply won't persist.
  }
}

// --- share URL ---------------------------------------------------------------

/** A readable, extensible query schema for a stored selection. */
function settingsToParams(s: StoredSettings): Record<string, string | undefined> {
  return {
    region: s.dataset,
    pursuit: s.pursuit,
    mode: s.mode,
    terr: s.includeTerritories ? "1" : undefined,
    dur: String(s.durationMin),
    rounds: s.rounds ? String(s.rounds) : undefined,
    trials: s.challenges.length ? s.challenges.map(serializeTrial).join(",") : undefined,
    // Tri-state: absent ⇒ per-pursuit default, "1" ⇒ on, "0" ⇒ off.
    flag: s.plantCountryFlag === undefined ? undefined : s.plantCountryFlag ? "1" : "0",
  };
}

/** Builds a shareable link to the current page that pre-fills this selection. */
export function buildShareUrl(s: StoredSettings): string {
  return UrlParamManager.buildUrl(settingsToParams(s));
}

/**
 * Reads a shared selection from the URL, or null when the link carries none
 * (no `region`). Missing/invalid pieces are left blank or sentinel so the
 * settings screen's own validation falls back to its defaults.
 */
export function readSharedSettings(mgr: UrlParamManager): StoredSettings | null {
  const region = mgr.get("region");
  if (!region) return null;
  return {
    dataset: region,
    pursuit: mgr.get("pursuit") ?? "",
    mode: mgr.get("mode") ?? "",
    challenges: parseTrials(mgr.get("trials")),
    includeTerritories: mgr.getBool("terr"),
    durationMin: mgr.getInt("dur") ?? 0,
    plantCountryFlag: parseTriBool(mgr.get("flag")),
    rounds: mgr.getInt("rounds") ?? undefined,
  };
}

// --- helpers -----------------------------------------------------------------

/** A share-link tri-state flag: "1" ⇒ true, "0" ⇒ false, anything else ⇒ unset. */
function parseTriBool(raw: string | null): boolean | undefined {
  if (raw === "1") return true;
  if (raw === "0") return false;
  return undefined;
}

function serializeTrial(c: { id: string; param?: number }): string {
  return c.param !== undefined ? `${c.id}:${c.param}` : c.id;
}

function parseTrials(raw: string | null): { id: string; param?: number }[] {
  if (!raw) return [];
  const out: { id: string; param?: number }[] = [];
  for (const part of raw.split(",")) {
    if (!part) continue;
    const [id, paramRaw] = part.split(":");
    if (!id) continue;
    const param = paramRaw !== undefined ? parseInt(paramRaw, 10) : undefined;
    out.push(param !== undefined && Number.isFinite(param) ? { id, param } : { id });
  }
  return out;
}

/** Narrows an unknown (parsed JSON) into a StoredSettings, or null when malformed. */
function coerceStored(value: unknown): StoredSettings | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.dataset !== "string" || typeof v.pursuit !== "string" || typeof v.mode !== "string") {
    return null;
  }
  return {
    dataset: v.dataset,
    pursuit: v.pursuit,
    mode: v.mode,
    challenges: Array.isArray(v.challenges) ? v.challenges.filter(isTrial) : [],
    includeTerritories: v.includeTerritories === true,
    durationMin: typeof v.durationMin === "number" ? v.durationMin : 0,
    plantCountryFlag: typeof v.plantCountryFlag === "boolean" ? v.plantCountryFlag : undefined,
    rounds: typeof v.rounds === "number" ? v.rounds : undefined,
    showTimer: typeof v.showTimer === "boolean" ? v.showTimer : undefined,
  };
}

function isTrial(value: unknown): value is { id: string; param?: number } {
  return typeof value === "object" && value !== null && typeof (value as { id?: unknown }).id === "string";
}
