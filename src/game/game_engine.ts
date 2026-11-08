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
}

export type FeedbackKind = "correct" | "wrong" | "reveal";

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
const TICK_MS = 250;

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
    private readonly backdrop: Dataset | null = null
  ) {
    this.order = shuffle(activeFeatures(dataset, playOptions));
    this.byId = new Map(this.order.map((f) => [f.properties.id, f]));
    this.renderer.onPick((id) => this.guess(id));
  }

  start(): void {
    this.renderer.render(this.dataset, this.playOptions, this.backdrop);
    this.timer.start();
    this.tickHandle = window.setInterval(() => this.tick(), TICK_MS);
    this.beginRound();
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
    if (!this.accepting || this.finished) return;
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
      this.advance();
      return;
    }

    this.renderer.setState(guessed.properties.id, "wrong");
    this.attempt += 1;
    this.misclicks += 1;

    // Sudden Death: once the misclick budget is overspent the expedition ends.
    if (this.rules.misclickBudget !== null && this.misclicks > this.rules.misclickBudget) {
      this.complete(target, 0);
      this.renderer.setState(target.properties.id, "revealed", 0);
      this.record(target, this.attempt, 0, false);
      this.hooks.onFeedback(this.mode.revealFeedback(target), "reveal");
      this.endEarly();
      return;
    }

    if (this.attempt >= MAX_ATTEMPTS) {
      this.complete(target, 0);
      this.renderer.setState(target.properties.id, "revealed", 0);
      this.record(target, MAX_ATTEMPTS, 0, false);
      this.hooks.onFeedback(this.mode.revealFeedback(target), "reveal");
      this.advance();
    } else {
      this.hooks.onFeedback(this.mode.wrongFeedback(target, guessed), "wrong");
      this.emitState();
    }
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
    const target = this.target;
    this.complete(target, 0);
    this.renderer.setState(target.properties.id, "revealed", 0);
    this.record(target, this.attempt, 0, false);
    this.hooks.onFeedback(this.mode.revealFeedback(target), "reveal");
    this.advance();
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

  private advance(): void {
    this.accepting = false;
    this.roundDeadline = null;
    this.emitState();
    const isLast = this.index >= this.total - 1;
    this.advanceHandle = window.setTimeout(() => {
      if (isLast) {
        this.finish();
      } else {
        this.index += 1;
        this.beginRound();
      }
    }, INTER_ROUND_MS);
  }

  /** Ends the expedition after the current reveal rests (Sudden Death). */
  private endEarly(): void {
    this.endedEarly = true;
    this.accepting = false;
    this.roundDeadline = null;
    this.emitState();
    this.advanceHandle = window.setTimeout(() => this.finish(), INTER_ROUND_MS);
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
