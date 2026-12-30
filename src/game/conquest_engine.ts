import { PlaceFeature } from "../core/geography";
import { Matcher } from "./matching";
import { Timer } from "./timer";

/** A single claim, newest first in the "souls claimed, of late" roll. */
export interface ClaimEntry {
  id: string;
  name: string;
  population: number;
  /** Country code (cities only) — the roll tags "Cartagena · CO". */
  cc?: string;
}

/** One line in the closing card's claimed/unclaimed breakdowns. */
export interface RecapItem {
  name: string;
  population: number;
  /** Country code, for cities. */
  cc?: string;
}

/** Live state pushed to the HUD on every claim and the closing tick. */
export interface ConquestState {
  claimedCount: number;
  totalCount: number;
  claimedPopulation: number;
  targetPopulation: number;
  /** Claimed / target, 0..1 — the bar's fill and the headline percentage. */
  share: number;
  remainingMs: number;
  /** Most-recent claims first, capped to a handful for the roll. */
  recent: ClaimEntry[];
  /** Best share from earlier runs of this region+variant — the bar's tick mark. */
  bestShare: number;
}

/** The outcome of a submitted guess, for the input's feedback. */
export type SubmitResult =
  | { kind: "claimed"; name: string; population: number; count: number }
  | { kind: "already"; name: string }
  | { kind: "miss" };

export interface ConquestSummary {
  datasetTitle: string;
  modeTitle: string;
  claimedCount: number;
  totalCount: number;
  claimedPopulation: number;
  targetPopulation: number;
  share: number;
  /** The mark to beat coming into this run (0 if first). */
  bestShare: number;
  newBest: boolean;
  elapsedMs: number;
  /** Everything claimed this run, biggest population first. */
  claimed: RecapItem[];
  /** Everything left unclaimed, biggest population first. */
  missed: RecapItem[];
}

export interface ConquestHooks {
  onState: (state: ConquestState) => void;
  /** A region/place was just claimed — light it on the map. */
  onClaim: (feature: PlaceFeature) => void;
  onTick: (remainingMs: number) => void;
  onFinish: (summary: ConquestSummary) => void;
}

/** Most recent claims kept for the roll. */
const RECENT_MAX = 5;
const TICK_MS = 250;

/**
 * The timed, free-form "conquest" loop: no rounds, one countdown. The player
 * types names; each unique match adds its population to the running total until
 * the glass runs out. Unlike GameEngine it neither advances nor scores per
 * attempt — claims simply accumulate against the in-scope population target.
 */
export class ConquestEngine {
  private readonly matcher: Matcher;
  private readonly byId: Map<string, PlaceFeature>;
  private readonly targetPopulation: number;
  private readonly timer = new Timer();
  private readonly claimed = new Set<string>();
  private claimedPopulation = 0;
  private readonly recent: ClaimEntry[] = [];
  private readonly priorBest: number;
  private finished = false;
  private tickHandle: number | null = null;

  constructor(
    private readonly features: PlaceFeature[],
    private readonly durationMs: number,
    private readonly hooks: ConquestHooks,
    private readonly meta: { datasetTitle: string; modeTitle: string; bestKey: BestKey }
  ) {
    this.matcher = new Matcher(features);
    this.byId = new Map(features.map((f) => [f.properties.id, f]));
    this.targetPopulation = features.reduce(
      (sum, f) => sum + (f.properties.population ?? 0),
      0
    );
    this.priorBest = loadBestShare(meta.bestKey);
  }

  start(): void {
    this.timer.start();
    this.tickHandle = window.setInterval(() => this.tick(), TICK_MS);
    this.emitState();
  }

  /** Stops the glass. False if there's nothing to pause (the run is over). */
  pause(): boolean {
    if (this.finished || this.tickHandle === null) return false;
    this.timer.stop();
    window.clearInterval(this.tickHandle);
    this.tickHandle = null;
    return true;
  }

  resume(): void {
    if (this.finished || this.tickHandle !== null) return;
    this.timer.start();
    this.tickHandle = window.setInterval(() => this.tick(), TICK_MS);
  }

  /** Stops the clock; call when leaving the screen early. */
  destroy(): void {
    this.finished = true;
    this.timer.stop();
    if (this.tickHandle !== null) window.clearInterval(this.tickHandle);
    this.tickHandle = null;
  }

  /** The player yields the glass early — ends the run and shows the closing card. */
  end(): void {
    this.finish();
  }

  /** What the current text *would* claim, for the live button preview. */
  preview(text: string): SubmitResult {
    return this.toResult(this.matcher.resolve(text, this.claimed), false);
  }

  /** Commits a typed guess. Claims a fresh match; ignores an already-held one. */
  submit(text: string): SubmitResult {
    if (this.finished) return { kind: "miss" };
    return this.toResult(this.matcher.resolve(text, this.claimed), true);
  }

  private toResult(
    r: ReturnType<Matcher["resolve"]>,
    commit: boolean
  ): SubmitResult {
    if (r.status === "none") return { kind: "miss" };
    if (r.status === "already") return { kind: "already", name: r.name };
    // One or more places (the two Cartagenas) — claim them all on this guess.
    if (commit) for (const m of r.matches) this.claim(m.id, m.name, m.population);
    const population = r.matches.reduce((sum, m) => sum + m.population, 0);
    // Naming the last place ends the run on the spot — no waiting out the glass.
    // Realistic for Countries (a finite, fully-claimable set); Cities' long tail
    // means this all but never fires, but the guard costs nothing.
    if (commit && this.claimed.size === this.features.length) this.finish();
    return { kind: "claimed", name: r.matches[0].name, population, count: r.matches.length };
  }

  private claim(id: string, name: string, population: number): void {
    const feature = this.byId.get(id);
    this.claimed.add(id);
    this.claimedPopulation += population;
    this.recent.unshift({ id, name, population, cc: countryCode(feature) });
    if (this.recent.length > RECENT_MAX) this.recent.pop();
    if (feature) this.hooks.onClaim(feature);
    this.emitState();
  }

  private remainingMs(): number {
    return Math.max(0, this.durationMs - this.timer.elapsedMs);
  }

  private share(): number {
    return this.targetPopulation > 0 ? this.claimedPopulation / this.targetPopulation : 0;
  }

  private tick(): void {
    const remaining = this.remainingMs();
    this.hooks.onTick(remaining);
    if (remaining <= 0) this.finish();
  }

  private emitState(): void {
    this.hooks.onState({
      claimedCount: this.claimed.size,
      totalCount: this.features.length,
      claimedPopulation: this.claimedPopulation,
      targetPopulation: this.targetPopulation,
      share: this.share(),
      remainingMs: this.remainingMs(),
      recent: [...this.recent],
      bestShare: this.priorBest,
    });
  }

  private finish(): void {
    if (this.finished) return;
    this.finished = true;
    this.timer.stop();
    if (this.tickHandle !== null) window.clearInterval(this.tickHandle);
    this.tickHandle = null;

    const share = this.share();
    const newBest = share > this.priorBest;
    if (newBest) saveBest(this.meta.bestKey, share);

    // Split the in-scope pool into what fell and what didn't, biggest first, so
    // the card can show the heaviest claims, the long tail, and the ones missed.
    const claimed: RecapItem[] = [];
    const missed: RecapItem[] = [];
    for (const f of this.features) {
      (this.claimed.has(f.properties.id) ? claimed : missed).push({
        name: f.properties.name,
        population: f.properties.population ?? 0,
        cc: countryCode(f),
      });
    }
    const byPopDesc = (a: RecapItem, b: RecapItem) => b.population - a.population;
    claimed.sort(byPopDesc);
    missed.sort(byPopDesc);

    this.hooks.onFinish({
      datasetTitle: this.meta.datasetTitle,
      modeTitle: this.meta.modeTitle,
      claimedCount: this.claimed.size,
      totalCount: this.features.length,
      claimedPopulation: this.claimedPopulation,
      targetPopulation: this.targetPopulation,
      share,
      bestShare: this.priorBest,
      newBest,
      elapsedMs: Math.min(this.timer.elapsedMs, this.durationMs),
      claimed,
      missed,
    });
  }
}

/**
 * A city feature's country code (`["WORLD", continent, iso2]` → iso2), used to
 * tag same-named cities apart. Countries carry their own code here too, but the
 * HUD only shows it for cities. Undefined when the hierarchy has no such tail.
 */
function countryCode(feature: PlaceFeature | undefined): string | undefined {
  return feature?.properties.hierarchy[2];
}

// --- best-run persistence ----------------------------------------------------

/** The longest glass on offer, in minutes (see DURATION_CHOICES in settings_screen.ts). */
const LONGEST_GLASS_MIN = 20;

/** Identifies a best run. Each glass keeps its own mark, so a short run isn't judged by a long one. */
export interface BestKey {
  modeId: string;
  datasetId: string;
  durationMs: number;
}

const glassMinutes = (key: BestKey): number => Math.round(key.durationMs / 60_000);

/** Marks were once kept without their glass, under this shorter key. */
function legacyKey({ modeId, datasetId }: BestKey): string {
  return `terracognita.conquest.best.${modeId}:${datasetId}`;
}

function storageKey(key: BestKey): string {
  return `${legacyKey(key)}:${glassMinutes(key)}m`;
}

/** The best share on record (0..1), or 0 when there is none. */
export function loadBestShare(key: BestKey): number {
  const read = (name: string): number => {
    const n = parseFloat(window.localStorage.getItem(name) ?? "");
    return Number.isFinite(n) ? n : 0;
  };
  try {
    const own = read(storageKey(key));
    // An old mark could have been set on any glass, so it only stands against
    // the longest, where whatever time it took was available.
    return glassMinutes(key) >= LONGEST_GLASS_MIN ? Math.max(own, read(legacyKey(key))) : own;
  } catch {
    return 0;
  }
}

function saveBest(bestKey: BestKey, share: number): void {
  try {
    window.localStorage.setItem(storageKey(bestKey), String(share));
  } catch {
    // Private mode / storage disabled: a best simply won't persist.
  }
}
