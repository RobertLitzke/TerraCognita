import { Medal } from "../game/challenge";
import { SessionSummary } from "../game/game_engine";
import { formatClock } from "../game/timer";
import { clear, el } from "./components/dom";
import { icon, trialIconName } from "./components/icons";

/** A trial the player took on, with whether its feat was accomplished. */
export interface TrialResult {
  id: string;
  title: string;
  earned: boolean;
}

/**
 * End-of-game summary. Shows score, time, the trials undertaken, and any medals
 * earned; laid out so richer stats (accuracy, per-item breakdown, streaks…) can
 * be added without restructuring.
 */
export class ResultsScreen {
  constructor(
    private readonly root: HTMLElement,
    private readonly summary: SessionSummary,
    private readonly medals: Medal[],
    private readonly trials: TrialResult[],
    private readonly onPlayAgain: () => void,
    private readonly onChangeRegion: () => void,
    /** The best score on record for this region + permutation (incl. this run). */
    private readonly bestScore = 0,
    /** True when this run set that record — worth a flourish. */
    private readonly isNewBest = false
  ) {}

  render(): void {
    clear(this.root);
    const { summary } = this;
    const solved = summary.items.filter((i) => i.solved).length;
    const total = summary.items.length || 1;
    const accuracy = Math.round((solved / total) * 100);
    const eyebrow = this.isNewBest
      ? "A new high-water mark"
      : summary.endedEarly
      ? "Expedition cut short"
      : "Expedition complete";

    this.root.append(
      el("main", { class: "screen results" }, [
        el("div", { class: "results__card" }, [
          el("p", { class: "results__eyebrow", text: eyebrow }),
          el("h1", { class: "results__title", text: summary.datasetTitle }),
          el("p", { class: "results__subtitle", text: `${summary.modeTitle} pursuit` }),
          el("div", { class: "results__stats" }, [
            this.stat("Score", `${summary.score} / ${summary.maxScore}`),
            this.stat("Time", formatClock(summary.elapsedMs)),
            this.stat("Found", `${solved} / ${summary.items.length}`),
            this.stat("Accuracy", `${accuracy}%`),
            this.stat("Best", `${this.bestScore} / ${summary.maxScore}`, true),
          ]),
          this.trialsBlock(),
          this.medalsBlock(),
          el("div", { class: "results__actions" }, [
            el("button", {
              class: "btn btn--primary",
              text: "Play again",
              on: { click: () => this.onPlayAgain() },
            }),
            el("button", {
              class: "btn btn--link",
              text: "Change region",
              on: { click: () => this.onChangeRegion() },
            }),
          ]),
        ]),
      ])
    );
  }

  /** The perils the player took on, as little pills — won ones lit, the rest dimmed. */
  private trialsBlock(): HTMLElement | null {
    if (this.trials.length === 0) return null;
    return el("div", { class: "trials-recap" }, [
      el("p", { class: "trials-recap__title", text: "Perils Undertaken" }),
      el(
        "div",
        { class: "trials-recap__list" },
        this.trials.map((t) =>
          el(
            "span",
            {
              class: "trial-pill " + (t.earned ? "trial-pill--won" : "trial-pill--lost"),
              attrs: { title: t.earned ? "Conquered" : "Undone — not this time" },
            },
            [
              icon(trialIconName(t.id), "trial-pill__icon"),
              el("span", { class: "trial-pill__label", text: t.title }),
              t.earned ? icon("check", "trial-pill__check") : null,
            ]
          )
        )
      ),
    ]);
  }

  private medalsBlock(): HTMLElement | null {
    if (this.medals.length === 0) return null;
    return el("div", { class: "medals" }, [
      el("p", { class: "medals__title", text: "Accolades" }),
      el(
        "div",
        { class: "medals__list" },
        this.medals.map((m) =>
          el("div", { class: "medal", attrs: { title: m.flavor } }, [
            el("span", { class: "medal__icon", text: m.icon }),
            el("span", { class: "medal__name", text: m.name }),
            el("span", { class: "medal__flavor", text: m.flavor }),
          ])
        )
      ),
    ]);
  }

  private stat(label: string, value: string, wide = false): HTMLElement {
    return el("div", { class: "results__stat" + (wide ? " results__stat--wide" : "") }, [
      el("span", { class: "results__stat-value", text: value }),
      el("span", { class: "results__stat-label", text: label }),
    ]);
  }
}
