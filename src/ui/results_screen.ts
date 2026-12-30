import { Medal } from "../game/challenge";
import { ItemResult, SessionSummary } from "../game/game_engine";
import { rankFor } from "../game/scoring";
import { formatClock } from "../game/timer";
import { clear, el } from "./components/dom";
import { icon, trialIconName } from "./components/icons";

/** A trial the player took on, with whether its feat was accomplished. */
export interface TrialResult {
  id: string;
  title: string;
  earned: boolean;
}

export interface ResultsOptions {
  summary: SessionSummary;
  medals: Medal[];
  trials: TrialResult[];
  /** The best score on record for this setup (incl. this run); null for a practice run. */
  best: { score: number; isNew: boolean } | null;
  onPlayAgain: () => void;
  onChangeRegion: () => void;
  /** Starts a run over just these places. */
  onPractise: (ids: string[]) => void;
}

/**
 * End-of-game certificate: the score and the standing it earns, the run's
 * figures, any trials and medals, and the places that gave trouble.
 */
export class ResultsScreen {
  constructor(private readonly root: HTMLElement, private readonly opts: ResultsOptions) {}

  render(): void {
    clear(this.root);
    const { summary, best } = this.opts;
    const solved = summary.items.filter((i) => i.solved);
    const firstTry = solved.filter((i) => i.attempts === 1).length;
    const trouble = summary.items.filter((i) => !i.solved || i.attempts > 1);
    const eyebrow = !best
      ? "Practice concluded"
      : best.isNew
      ? "A new high-water mark"
      : summary.endedEarly
      ? "Expedition cut short"
      : "Expedition complete";

    const playAgain = el("button", {
      class: trouble.length && !best ? "btn btn--ghost" : "btn btn--primary",
      text: best ? "Play again" : "Play the full expedition",
      on: { click: () => this.opts.onPlayAgain() },
    });
    const practise = trouble.length
      ? el("button", {
          class: best ? "btn btn--ghost" : "btn btn--primary",
          text: trouble.length === 1 ? "Practise this one" : `Practise these ${trouble.length}`,
          on: { click: () => this.opts.onPractise(trouble.map((i) => i.id)) },
        })
      : null;

    this.root.append(
      el("main", { class: "screen results" }, [
        el("div", { class: "results__card plate" }, [
          el("p", { class: "results__eyebrow", text: eyebrow }),
          el("h1", { class: "results__title", text: summary.datasetTitle }),
          el("p", { class: "results__subtitle", text: summary.modeTitle }),
          el("div", { class: "results__hero" }, [
            el("p", { class: "results__score" }, [
              el("span", { class: "results__score-num", text: String(summary.score) }),
              el("span", { class: "results__score-den", text: ` of ${summary.maxScore}` }),
            ]),
            // Standing is for full expeditions, and the seal for those that scored.
            best
              ? el("p", { class: "results__rank" }, [
                  "Entered in the rolls as ",
                  el("strong", { text: rankFor(summary.score, summary.maxScore) }),
                ])
              : null,
            best && summary.score > 0 ? icon("seal", "results__seal") : null,
          ]),
          el("div", { class: "results__stats" }, [
            this.stat("Found", `${solved.length} / ${summary.items.length}`),
            this.stat("First try", String(firstTry)),
            this.stat("Time", formatClock(summary.elapsedMs)),
            best ? this.stat("Best score", String(best.score)) : null,
          ]),
          this.trialsBlock(),
          this.medalsBlock(),
          this.troubleBlock(trouble),
          el("div", { class: "results__actions" }, [
            el("div", { class: "results__pair" }, best ? [playAgain, practise] : [practise, playAgain]),
            el("button", {
              class: "btn btn--link",
              text: "New game",
              on: { click: () => this.opts.onChangeRegion() },
            }),
          ]),
        ]),
      ])
    );
  }

  /** The places missed or found late, worst first, so there's something to learn from. */
  private troubleBlock(trouble: ItemResult[]): HTMLElement | null {
    if (trouble.length === 0) return null;
    const rows = [...trouble]
      .sort((a, b) => a.points - b.points)
      .map((item) =>
        el("li", { class: "field-notes__row" }, [
          el("span", { class: "field-notes__name", text: item.name }),
          el("span", {
            class: "field-notes__mark" + (item.solved ? "" : " field-notes__mark--missed"),
            text: item.solved ? `try ${item.attempts}` : "missed",
          }),
        ])
      );
    return el("section", { class: "field-notes" }, [
      el("h2", { class: "results__heading", text: "To study further" }),
      el("ul", { class: "field-notes__list", attrs: { tabindex: "0" } }, rows),
    ]);
  }

  /** The perils the player took on: won ones lit, the rest dimmed. */
  private trialsBlock(): HTMLElement | null {
    const { trials } = this.opts;
    if (trials.length === 0) return null;
    return el("section", { class: "trials-recap" }, [
      el("h2", { class: "results__heading", text: "Perils undertaken" }),
      el(
        "div",
        { class: "trials-recap__list" },
        trials.map((t) =>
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
    const { medals } = this.opts;
    if (medals.length === 0) return null;
    return el("section", { class: "medals" }, [
      el("h2", { class: "results__heading", text: "Accolades" }),
      el(
        "div",
        { class: "medals__list" },
        medals.map((m) =>
          el("div", { class: "medal" }, [
            el("span", { class: "medal__icon", text: m.icon }),
            el("span", { class: "medal__name", text: m.name }),
            el("span", { class: "medal__flavor", text: m.flavor }),
          ])
        )
      ),
    ]);
  }

  private stat(label: string, value: string): HTMLElement {
    return el("div", { class: "results__stat" }, [
      el("span", { class: "results__stat-value", text: value }),
      el("span", { class: "results__stat-label", text: label }),
    ]);
  }
}
