import { activeFeatures, Dataset, PlaceFeature, PlayOptions } from "../core/geography";
import { MapRenderer } from "../core/map_renderer";
import { GameRules } from "./challenge";
import { GameMode } from "./game_mode";
import { MAX_ATTEMPTS, MAX_POINTS_PER_ITEM, pointsForAttempt } from "./scoring";
import { Timer } from "./timer";

/** Live state pushed to the HUD on every change. */
export interface GameState {
  index: number; // 0-based current round
  total: number; // number of rounds (= features in dataset)
  seen: number; // rounds presented so far (1-based)
  score: number;
  maxScore: number; // 3 * total
  maxScoreSoFar: number; // 3 * seen — the most you could have earned by now
  attempt: number; // 0-based attempt within the round
  maxAttempts: number;
  promptText: string;
  /** The current target's id — lets the HUD draw a per-target cue (e.g. a flag). */
  promptId: string;
  elapsedMs: number;
  /** Ms left on the current round under a time limit; null when untimed. */
  roundRemainingMs: number | null;
  /** Misclicks made so far this expedition (drives the perils panel). */
  misclicks: number;
  /** Set the instant a round is solved, cleared when the next round opens. */
  outcome: "correct" | null;
  /** True between a round's end and the next one opening, when nothing can be answered. */
  resting: boolean;
}

export type FeedbackKind = "correct" | "wrong" | "reveal" | "note";

/** Per-item outcome, retained for the results screen / future richer stats. */
export interface ItemResult {
  id: string;
  name: string;
  attempts: number;
  points: number;
  solved: boolean;
}

export interface SessionSummary {
  datasetTitle: string;
  modeTitle: string;
  score: number;
  maxScore: number;
  elapsedMs: number;
  items: ItemResult[];
  /** True when a challenge cut the expedition short (e.g. Sudden Death). */
  endedEarly: boolean;
  /** Total misclicks across the game. */
  misclicks: number;
  /** Rounds whose time limit ran out (Against the Clock). */
  timeouts: number;
}

export interface GameHooks {
  onState: (state: GameState) => void;
  onFeedback: (message: string, kind: FeedbackKind) => void;
  onTick: (elapsedMs: number, roundRemainingMs: number | null) => void;
  onFinish: (summary: SessionSummary) => void;
}

/** Pause between rounds so the player sees the result before advancing. */
const INTER_ROUND_MS = 950;
/** A revealed answer rests longer: it is the one worth studying. */
const REVEAL_MS = 2200;
const TICK_MS = 250;

/** Which of the region's places a game asks for; everything else stays clickable. */
export interface RoundSelection {
  /** Ask only this many, drawn at random. Omitted ⇒ every place. */
  limit?: number;
  /** Ask only these ids (practising an earlier run's misses). */
  onlyIds?: string[];
}

export class GameEngine {
  private readonly order: PlaceFeature[];
  private readonly byId: Map<string, PlaceFeature>;
  private readonly timer = new Timer();
  private index = 0;
  private attempt = 0;
  private score = 0;
  private readonly results: ItemResult[] = [];
  /**
   * Ids already quizzed -> the grade they earned (3/2/1 for the attempt solved
   * on, 0 when revealed). Drives the retired colour and keeps them inert.
   */
  private readonly completed = new Map<string, number>();
  /** "correct" while a solved round rests on screen; null otherwise. */
  private lastOutcome: "correct" | null = null;
  private accepting = false;
  private finished = false;
  private tickHandle: number | null = null;
  private advanceHandle: number | null = null;
  /** The step waiting on advanceHandle, kept so a pause can put it off. */
  private pendingStep: (() => void) | null = null;
  private paused = false;
  // Challenge bookkeeping.
  private misclicks = 0;
  private timeouts = 0;
  private endedEarly = false;
  /** Total-elapsed reading at which the current round times out; null = untimed. */
  private roundDeadline: number | null = null;

  constructor(
    private readonly dataset: Dataset,
    private readonly mode: GameMode,
    private readonly renderer: MapRenderer,
    private readonly hooks: GameHooks,
    private readonly playOptions: PlayOptions,
    private readonly rules: GameRules,
    /** Inert borders drawn beneath the targets (Natural Features); null otherwise. */
    private readonly backdrop: Dataset | null = null,
    rounds: RoundSelection = {}
  ) {
    const active = activeFeatures(dataset, playOptions);
    // Every active place can be guessed, even when only some of them are asked.
    this.byId = new Map(active.map((f) => [f.properties.id, f]));
    const only = rounds.onlyIds ? new Set(rounds.onlyIds) : null;
    const asked = active.filter((f) => !only || only.has(f.properties.id));
    this.order = shuffle(asked).slice(0, rounds.limit ?? asked.length);
    this.renderer.onPick((id) => this.guess(id));
  }

  start(): void {
    if (this.total === 0) throw new Error("There is nothing to chart in this region.");
    this.renderer.render(this.dataset, this.playOptions, this.backdrop);
    this.timer.start();
    this.tickHandle = window.setInterval(() => this.tick(), TICK_MS);
    this.beginRound();
  }

  /** Stops every clock, including the wait between rounds. False if there's nothing to pause. */
  pause(): boolean {
    if (this.paused || this.finished) return false;
    this.paused = true;
    this.timer.stop();
    this.clearHandles();
    return true;
  }

  resume(): void {
    if (!this.paused || this.finished) return;
    this.paused = false;
    this.timer.start();
    this.tickHandle = window.setInterval(() => this.tick(), TICK_MS);
    if (this.pendingStep) this.schedule(this.pendingStep, INTER_ROUND_MS);
  }

  /** Stops timers; call when leaving the game screen early. */
  destroy(): void {
    this.finished = true;
    this.timer.stop();
    this.clearHandles();
  }

  private get total(): number {
    return this.order.length;
  }

  private get target(): PlaceFeature {
    return this.order[this.index];
  }

  private beginRound(): void {
    this.attempt = 0;
    this.accepting = true;
    this.lastOutcome = null;
    this.renderer.reset();
    // Keep already-quizzed regions visibly retired, tinted by how they went, so
    // the player can rule them out (and read their record off the map) — unless
    // the Trackless Wilds challenge has hidden all progress.
    if (this.rules.retainProgress) {
      for (const [id, grade] of this.completed) this.renderer.setState(id, "done", grade);
    }
    // In a name-the-land variant the answer is the lit region, not a named
    // place: light it boldly and point an arrow at it so it's found at a glance.
    if (this.mode.highlightTarget) {
      this.renderer.setState(this.target.properties.id, "target");
      this.renderer.pointAt(this.target.properties.id);
    }
    this.roundDeadline =
      this.rules.roundTimeLimitMs === null
        ? null
        : this.timer.elapsedMs + this.rules.roundTimeLimitMs;
    this.emitState();
  }

  /** Submits a guess by feature id, whether from a map click or a name pick. */
  guess(id: string): void {
    if (!this.accepting || this.finished || this.paused) return;
    const guessed = this.byId.get(id);
    if (!guessed) return;
    const target = this.target;

    if (this.mode.isCorrect(target, guessed)) {
      const points = pointsForAttempt(this.attempt);
      this.score += points;
      this.complete(target, points);
      this.renderer.setState(target.properties.id, "correct", points);
      this.lastOutcome = "correct";
      this.record(target, this.attempt + 1, points, true);
      this.hooks.onFeedback(this.mode.correctFeedback(target, points), "correct");
      this.advance(INTER_ROUND_MS);
      return;
    }

    // A land already dealt with is plainly marked on the map, so picking it
    // again is a slip of the hand and costs nothing. With no trail left
    // (Trackless Wilds) remembering which are done is the test, so it counts.
    if (this.rules.retainProgress && this.completed.has(id)) {
      this.hooks.onFeedback(`${guessed.properties.name} is already charted.`, "note");
      return;
    }

    this.renderer.setState(guessed.properties.id, "wrong");
    this.attempt += 1;
    this.misclicks += 1;

    if (this.budgetSpent || this.attempt >= MAX_ATTEMPTS) {
      this.reveal();
    } else {
      this.hooks.onFeedback(this.mode.wrongFeedback(target, guessed), "wrong");
      this.emitState();
    }
  }

  /**
   * Gives the round up: the answer is revealed for nothing. It costs what a miss
   * would under a trial, so a medal can't be had by conceding: a misstep under
   * Sudden Death, a run-out glass under Against the Clock.
   */
  concede(): void {
    if (!this.accepting || this.finished || this.paused) return;
    this.misclicks += 1;
    if (this.roundDeadline !== null) this.timeouts += 1;
    this.reveal();
  }

  /** Sudden Death: whether the misclick budget is overspent, ending the expedition. */
  private get budgetSpent(): boolean {
    return this.rules.misclickBudget !== null && this.misclicks > this.rules.misclickBudget;
  }

  /** Shows the answer, points it out, and moves on (or ends, if the budget is spent). */
  private reveal(): void {
    const target = this.target;
    this.complete(target, 0);
    this.renderer.setState(target.properties.id, "revealed", 0);
    this.renderer.pointAt(target.properties.id);
    this.record(target, this.attempt, 0, false);
    this.hooks.onFeedback(this.mode.revealFeedback(target), "reveal");
    if (this.budgetSpent) this.endEarly();
    else this.advance(REVEAL_MS);
  }

  /** Drives the clock display and the per-round time limit (Against the Clock). */
  private tick(): void {
    const remaining = this.roundRemainingMs();
    this.hooks.onTick(this.timer.elapsedMs, remaining);
    if (remaining !== null && remaining <= 0 && this.accepting && !this.finished) {
      this.handleTimeout();
    }
  }

  /** Time's up on the round: reveal the answer for nothing and move on. */
  private handleTimeout(): void {
    this.timeouts += 1;
    this.reveal();
  }

  private roundRemainingMs(): number | null {
    if (this.roundDeadline === null) return null;
    return Math.max(0, this.roundDeadline - this.timer.elapsedMs);
  }

  /**
   * Retires a region: records its grade and (unless hidden) plants its flag,
   * along with a star on any landmark the mode marks for it (its capital).
   */
  private complete(feature: PlaceFeature, grade: number): void {
    this.completed.set(feature.properties.id, grade);
    if (this.rules.retainProgress) {
      this.renderer.plantFlag(feature.properties.id, feature.properties.name);
      const landmark = this.mode.landmark?.(feature);
      if (landmark) this.renderer.plotLandmark(landmark.at, landmark.name);
    }
  }

  /** Runs the next step after a rest; a pause meanwhile puts it off until resumed. */
  private schedule(step: () => void, ms: number): void {
    this.pendingStep = step;
    this.advanceHandle = window.setTimeout(() => {
      this.advanceHandle = null;
      this.pendingStep = null;
      step();
    }, ms);
  }

  private advance(restMs: number): void {
    this.accepting = false;
    this.roundDeadline = null;
    this.emitState();
    const isLast = this.index >= this.total - 1;
    this.schedule(() => {
      if (isLast) {
        this.finish();
      } else {
        this.index += 1;
        this.beginRound();
      }
    }, restMs);
  }

  /** Ends the expedition after the current reveal rests (Sudden Death). */
  private endEarly(): void {
    this.endedEarly = true;
    this.accepting = false;
    this.roundDeadline = null;
    this.emitState();
    this.schedule(() => this.finish(), REVEAL_MS);
  }

  private finish(): void {
    if (this.finished) return;
    this.finished = true;
    this.timer.stop();
    this.clearHandles();
    this.hooks.onFinish({
      datasetTitle: this.dataset.meta.title,
      modeTitle: this.mode.title,
      score: this.score,
      maxScore: this.total * MAX_POINTS_PER_ITEM,
      elapsedMs: this.timer.elapsedMs,
      items: this.results,
      endedEarly: this.endedEarly,
      misclicks: this.misclicks,
      timeouts: this.timeouts,
    });
  }

  private record(feature: PlaceFeature, attempts: number, points: number, solved: boolean): void {
    this.results.push({
      id: feature.properties.id,
      name: feature.properties.name,
      attempts,
      points,
      solved,
    });
  }

  private emitState(): void {
    const seen = this.index + 1;
    this.hooks.onState({
      index: this.index,
      total: this.total,
      seen,
      score: this.score,
      maxScore: this.total * MAX_POINTS_PER_ITEM,
      maxScoreSoFar: seen * MAX_POINTS_PER_ITEM,
      attempt: this.attempt,
      maxAttempts: MAX_ATTEMPTS,
      promptText: this.mode.prompt(this.target),
      promptId: this.target.properties.id,
      elapsedMs: this.timer.elapsedMs,
      roundRemainingMs: this.roundRemainingMs(),
      misclicks: this.misclicks,
      outcome: this.lastOutcome,
      resting: !this.accepting,
    });
  }

  private clearHandles(): void {
    if (this.tickHandle !== null) window.clearInterval(this.tickHandle);
    if (this.advanceHandle !== null) window.clearTimeout(this.advanceHandle);
    this.tickHandle = null;
    this.advanceHandle = null;
  }
}

function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
