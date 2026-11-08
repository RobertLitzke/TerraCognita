import { SessionSummary } from "./game_engine";

/**
 * The behaviour knobs a challenge can turn; the engine reads these each game.
 * Defaults leave play exactly as it is — a challenge opts into a twist.
 */
export interface GameRules {
  /**
   * Misclicks tolerated across the whole game before it ends early. `null`
   * leaves the normal per-round attempt logic alone; `1` = Sudden Death (the
   * second misclick ends the expedition).
   */
  misclickBudget: number | null;
  /** Per-round time limit in ms; `null` = untimed. */
  roundTimeLimitMs: number | null;
  /** When false, solved lands leave no flag or tint (Trackless Wilds). */
  retainProgress: boolean;
  /**
   * When true, a flag-prompt mode also names the realm beneath its banner — an
   * aid for the unsure (the Named Banners peril). No effect on text prompts,
   * whose name is always shown, nor where the name is the answer being asked for.
   */
  revealName: boolean;
}

export const DEFAULT_GAME_RULES: GameRules = {
  misclickBudget: null,
  roundTimeLimitMs: null,
  retainProgress: true,
  revealName: false,
};

/**
 * A snapshot of live game state a peril reads to phrase its in-play status line
 * for the perils panel (e.g. the glass remaining, the missteps left to spend).
 */
export interface PerilView {
  /** Ms left on the current round under a time limit; null when untimed/between rounds. */
  roundRemainingMs: number | null;
  /** Misclicks made so far this expedition. */
  misclicks: number;
  /** The misclick budget in force, or null when none is set. */
  misclickBudget: number | null;
}

/** A small award shown on the results screen when a challenge is satisfied. */
export interface Medal {
  /** A decorative glyph. */
  icon: string;
  /** The medal's name, e.g. "The Steady Hand". */
  name: string;
  /** One line describing the feat. */
  flavor: string;
}

/** A player-tunable number a challenge exposes (e.g. seconds per land). */
export interface ChallengeParam {
  label: string;
  default: number;
  min: number;
  max: number;
}

/**
 * A pluggable challenge: a difficulty twist that shapes the rules and, when its
 * condition is met, awards a medal. New challenges = implement this + register
 * it (see challenge_registry).
 */
export interface Challenge {
  readonly id: string;
  readonly title: string;
  readonly blurb: string;
  /**
   * The award shown when {@link earned} is met. Omitted by aids that ease play
   * rather than test it (the Named Banners peril), which grant no medal.
   */
  readonly medal?: Medal;
  /** An optional tunable value, rendered as a number input beside the toggle. */
  readonly param?: ChallengeParam;
  /**
   * Pursuit ids this peril is offered under (and applies to). Omitted ⇒ every
   * pursuit. A flag-only aid like Named Banners scopes itself to `["flags"]` so
   * it isn't a no-op toggle on pursuits whose answer is already named.
   */
  readonly pursuits?: string[];
  /**
   * Variant (mode) ids this peril is offered under, narrowing {@link pursuits}
   * further. Omitted ⇒ every variant of those pursuits. Named Banners names the
   * one flag variant answered on the map — where the name is itself the answer,
   * inscribing it would give the round away.
   */
  readonly variants?: string[];

  /** Folds this challenge's effect into the rules. `param` is the chosen value. */
  applyRules(rules: GameRules, param?: number): GameRules;

  /** Whether the player earned the medal, given the finished session. */
  earned(summary: SessionSummary): boolean;

  /** A short, italic line for the in-play perils panel, read from live state. */
  perilStatus(view: PerilView): string;
}

/** A challenge the player switched on, carrying its chosen param (if any). */
export interface SelectedChallenge {
  id: string;
  param?: number;
}
