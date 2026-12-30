import { FlagSet } from "../core/dataset_loader";
import { activeFeatures, Dataset, ExcludedFeatures } from "../core/geography";
import { MapRenderer } from "../core/map_renderer";
import { Challenge, GameRules, PerilView } from "../game/challenge";
import {
  FeedbackKind,
  GameEngine,
  GameState,
  RoundSelection,
  SessionSummary,
} from "../game/game_engine";
import { GameMode } from "../game/game_mode";
import { pointsForAttempt } from "../game/scoring";
import { formatClock } from "../game/timer";
import { clear, el, isTyping } from "./components/dom";
import { icon, trialIconName } from "./components/icons";
import { NameOption, NamePicker } from "./components/name_picker";
import { RestCurtain } from "./components/rest_curtain";

/** One row of the in-play perils panel: an emblem, a name, a live status line. */
interface PerilEntry {
  iconName: string;
  title: string;
  status: (view: PerilView) => string;
}

export interface GameScreenOptions {
  showTimer: boolean;
  includeTerritories: boolean;
  rules: GameRules;
  /**
   * Fly each solved realm's own national flag on the map in place of the
   * generic pennant (the "plant country flags" deeper setting). Resolved by the
   * runner; only true for country sets, where the flag set is keyed by realm id.
   */
  plantCountryFlags: boolean;
  /** Which places to ask for; all of them unless cut short or practising. */
  rounds: RoundSelection;
}

/** The in-game screen: a full-bleed map under a HUD, driven by the engine. */
export class GameScreen {
  private engine: GameEngine | null = null;
  private renderer: MapRenderer | null = null;
  private curtain: RestCurtain | null = null;
  private concedeBtn!: HTMLButtonElement;
  private progressFillEl!: HTMLElement;
  private toastHandle: number | null = null;

  private progressEl!: HTMLElement;
  private scoreEl!: HTMLElement;
  private clockEl!: HTMLElement;
  private promptNameEl!: HTMLElement;
  /** Hosts the target's flag in a flag-prompt mode (inline SVG, set per round). */
  private promptFlagEl!: HTMLElement;
  private attemptsEl!: HTMLElement;
  private attemptBoxEl!: HTMLElement;
  private worthNumEl!: HTMLElement;
  private toastEl!: HTMLElement;
  private roundClockEl: HTMLElement | null = null;
  private countdownStatEl: HTMLElement | null = null;
  private namePicker: NamePicker | null = null;
  /** The places the mode can't quiz, worked out once at start (see setAside). */
  private excluded: ExcludedFeatures | undefined;

  /** The perils on display, with the status spans whose text they drive. */
  private perilEntries: PerilEntry[] = [];
  private perilStatusEls: HTMLElement[] = [];
  /** Live readings the perils phrase themselves from, refreshed on state & tick. */
  private perilView: PerilView = {
    roundRemainingMs: null,
    misclicks: 0,
    misclickBudget: null,
  };

  constructor(
    private readonly root: HTMLElement,
    private readonly dataset: Dataset,
    private readonly mode: GameMode,
    private readonly options: GameScreenOptions,
    private readonly perils: Challenge[],
    private readonly onFinish: (summary: SessionSummary) => void,
    private readonly onQuit: () => void,
    /** Inert borders drawn beneath the features (Natural Features); null otherwise. */
    private readonly backdrop: Dataset | null = null,
    /** National flags keyed by feature id, for a flag-prompt mode; null otherwise. */
    private readonly flags: FlagSet | null = null
  ) {}

  start(): void {
    clear(this.root);
    // Settled before anything is built: both the name roll and the engine leave
    // these places out.
    this.excluded = this.setAside();

    const mapWrap = el("div", { class: "game__map" });

    this.progressEl = el("span", { class: "hud__value", text: "—" });
    this.progressFillEl = el("span", { class: "hud__progress-fill" });
    this.scoreEl = el("span", { class: "hud__value", text: "0" });
    this.clockEl = el("span", { class: "hud__clock", text: "0:00" });
    this.promptNameEl = el("span", { class: "prompt__name", text: "" });
    this.promptFlagEl = el("div", { class: "prompt__flag", attrs: { role: "img" } });
    this.attemptsEl = el("span", { class: "hud__dots" });
    this.worthNumEl = el("span", { class: "hud__num", text: "" });
    this.toastEl = el("div", { class: "toast", attrs: { role: "status" } });

    this.perilView.misclickBudget = this.options.rules.misclickBudget;
    const topLeft = el("div", { class: "hud__corner hud__corner--tl" }, [
      el("div", { class: "hud__cluster" }, [
        // The label is its own span so the phone layout can keep just the arrow.
        el("button", {
          class: "hud__quit hud__quit--depart",
          attrs: { "aria-label": "Depart" },
          on: { click: () => this.curtain?.draw() },
        }, ["← ", el("span", { class: "hud__quit-label", text: "Depart" })]),
        el("button", {
          class: "hud__quit hud__quit--rest",
          attrs: { type: "button", "aria-label": "Rest (pause)", title: "Rest (Esc)" },
          on: { click: () => this.curtain?.draw() },
        }, [icon("pause")]),
        el("div", { class: "hud__stat hud__stat--round" }, [
          el("span", { class: "hud__label", text: "Round" }),
          this.progressEl,
          el("span", { class: "hud__progress" }, [this.progressFillEl]),
        ]),
        el("div", { class: "hud__stat" }, [
          el("span", { class: "hud__label", text: "Score" }),
          this.scoreEl,
        ]),
      ]),
      this.buildPerilsPanel(),
    ]);

    const banner = el(
      "div",
      { class: "prompt" + (this.mode.promptKind === "flag" ? " prompt--flag" : "") },
      this.buildBannerChildren()
    );

    this.attemptBoxEl = el("div", { class: "hud__stat hud__stat--worth" }, [
      el("span", { class: "hud__label", text: "Worth" }),
      el("span", { class: "hud__value" }, [this.worthNumEl, this.attemptsEl]),
    ]);
    const topRightChildren = [this.attemptBoxEl];
    if (this.options.rules.roundTimeLimitMs !== null) {
      this.roundClockEl = el("span", { class: "hud__clock", text: "—" });
      this.countdownStatEl = el("div", { class: "hud__stat hud__stat--countdown" }, [
        el("span", { class: "hud__label", text: "Time left" }),
        this.roundClockEl,
      ]);
      topRightChildren.unshift(this.countdownStatEl);
    }
    if (this.options.showTimer) {
      topRightChildren.unshift(
        el("div", { class: "hud__stat" }, [
          el("span", { class: "hud__label", text: "Time" }),
          this.clockEl,
        ])
      );
    }
    const topRight = el("div", { class: "hud__corner hud__corner--tr" }, topRightChildren);

    const hud = el("div", { class: "game__hud" }, [
      // The three top groups ride in one centred row so they sit an even gap
      // from the banner rather than pinned out at the map's corners.
      el("div", { class: "hud__top" }, [topLeft, banner, topRight]),
      this.toastEl,
    ]);

    this.curtain = new RestCurtain({
      behind: [mapWrap, hud],
      pause: () => this.engine?.pause() ?? false,
      resume: () => this.engine?.resume(),
      depart: () => this.quit(),
    });
    this.root.append(
      el("main", { class: "screen game" }, [mapWrap, hud, this.curtain.element])
    );
    window.addEventListener("keydown", this.onKeydown);

    const renderer = new MapRenderer(mapWrap);
    this.renderer = renderer;
    // Fly real national flags on solved realms when the setting calls for it.
    // The cloth is larger in the Flags pursuit (placing flags is the point
    // there) than in an ordinary country mode, but tiny either way.
    if (this.options.plantCountryFlags && this.flags) {
      renderer.configureFlags(this.flags, this.mode.promptKind === "flag" ? 1.4 : 1.2);
    }
    this.engine = new GameEngine(
      this.dataset,
      this.mode,
      renderer,
      {
        onState: (s) => this.updateState(s),
        onFeedback: (m, k) => this.showToast(m, k),
        onTick: (ms, remaining) => {
          this.clockEl.textContent = formatClock(ms);
          this.setRoundClock(remaining);
          // Keep the glass in the perils panel counting down between state pushes.
          this.perilView.roundRemainingMs = remaining;
          this.refreshPerils();
        },
        onFinish: (summary) => this.onFinish(summary),
      },
      { includeTerritories: this.options.includeTerritories, excluded: this.excluded },
      this.options.rules,
      this.backdrop,
      this.options.rounds
    );
    this.engine.start();
  }

  /**
   * The places this mode can't quiz — set aside so they're left out of the
   * rounds and drawn greyed, with a hover note, rather than clicked in vain. A
   * mode may turn places away itself (the Capitals pursuit, those with no
   * capital); a flag-prompt mode sets aside the realms with no flag on file (a
   * couple of unrecognised states).
   */
  private setAside(): ExcludedFeatures | undefined {
    const active = activeFeatures(this.dataset, {
      includeTerritories: this.options.includeTerritories,
    });
    const { mode, flags } = this;
    let unplayable: typeof active = [];
    let reason = "";
    if (mode.playable) {
      unplayable = active.filter((f) => !mode.playable!(f));
      reason = mode.unplayableReason ?? "set aside for this pursuit";
    } else if (mode.promptKind === "flag" && flags) {
      unplayable = active.filter((f) => !flags[f.properties.id]);
      reason = "flies no flag in our atlas — set aside for this pursuit";
    }
    if (unplayable.length === 0) return undefined;
    return { ids: new Set(unplayable.map((f) => f.properties.id)), reason };
  }

  destroy(): void {
    if (this.toastHandle !== null) window.clearTimeout(this.toastHandle);
    window.removeEventListener("keydown", this.onKeydown);
    this.curtain?.destroy();
    this.engine?.destroy();
  }

  /** The map's keyboard controls, left alone while a name is being typed. */
  private readonly onKeydown = (e: KeyboardEvent): void => {
    if (isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (this.curtain?.isOpen) return;
    if (this.renderer?.handleKey(e.key)) e.preventDefault();
  };

  /**
   * The banner, top to bottom: a lead-in, the cue (a name or a flag), a name
   * picker when the answer is typed rather than clicked, and the scoring rule.
   */
  private buildBannerChildren(): HTMLElement[] {
    const byName = this.mode.answer === "name";
    const byFlag = this.mode.promptKind === "flag";
    const stockEyebrow = byName
      ? "What land lies highlighted?"
      : byFlag
        ? "Plant this banner upon its realm"
        : "Plant your flag upon";

    const children: HTMLElement[] = [this.eyebrow(this.mode.eyebrow ?? stockEyebrow)];
    if (byFlag) {
      // The banner raises a flag in place of a name. The realm is named beneath
      // it only when the Named Banners peril reveals it — and never where the
      // name is itself the answer.
      children.push(this.promptFlagEl);
      if (this.options.rules.revealName && !byName) children.push(this.promptNameEl);
    } else if (!byName || this.mode.showPrompt) {
      children.push(this.promptNameEl);
    }
    if (byName) children.push(this.buildNameSelector());
    this.concedeBtn = el("button", {
      class: "prompt__concede",
      text: "Concede",
      attrs: { type: "button", title: "Reveal the answer for no points" },
      on: { click: () => this.engine?.concede() },
    });
    children.push(
      el("p", { class: "prompt__rule" }, [
        el("span", {
          class: "prompt__rule-text",
          text: `first ${byName ? "name" : "find"} 3 · second 2 · third 1`,
        }),
        this.concedeBtn,
      ])
    );
    return children;
  }

  /** The banner's small-caps eyebrow, flanked by a pair of gold lozenges. */
  private eyebrow(text: string): HTMLElement {
    return el("p", { class: "prompt__eyebrow" }, [
      el("span", { class: "prompt__orn", html: "&#9670;" }),
      el("span", { class: "prompt__eyebrow-text", text }),
      el("span", { class: "prompt__orn", html: "&#9670;" }),
    ]);
  }

  /** A text field with a ranked dropdown of every answer in the region — its
   * lands, or whatever the mode lists for them. Choosing one answers the round. */
  private buildNameSelector(): HTMLElement {
    const features = activeFeatures(this.dataset, {
      includeTerritories: this.options.includeTerritories,
      excluded: this.excluded,
    });
    const { mode } = this;
    const options: NameOption[] = [];
    const listed = new Set<string>();
    for (const f of features) {
      const { id, name, names } = f.properties;
      if (!mode.answerName) {
        options.push({ id, name, alts: names });
        continue;
      }
      // A mode's own listing may repeat (two realms sharing a capital): one
      // entry serves both, since such a mode judges by the name, not the id.
      const answer = mode.answerName(f);
      const key = answer.name.toLowerCase();
      if (listed.has(key)) continue;
      listed.add(key);
      options.push({ id, name: answer.name, alts: answer.alts });
    }
    this.namePicker = new NamePicker(
      options,
      (id) => this.engine?.guess(id),
      mode.answerPlaceholder
    );
    return this.namePicker.element;
  }

  private quit(): void {
    this.destroy();
    this.onQuit();
  }

  private updateState(s: GameState): void {
    this.setFraction(this.progressEl, s.seen, s.total);
    this.progressFillEl.style.width = `${(s.seen / s.total) * 100}%`;
    this.concedeBtn.disabled = s.resting;
    // Score out of the most you could have earned by now, not the whole game.
    this.setFraction(this.scoreEl, s.score, s.maxScoreSoFar);
    // The worth panel glows green once a round is solved, until the next one.
    this.attemptBoxEl.classList.toggle("is-scored", s.outcome === "correct");
    this.promptNameEl.textContent = s.promptText;
    // Raise the target's flag in a flag-prompt mode, falling back to its name on
    // the rare realm with no banner on file.
    if (this.mode.promptKind === "flag") {
      const svg = this.flags?.[s.promptId];
      if (svg) {
        this.promptFlagEl.innerHTML = svg;
      } else {
        this.promptFlagEl.textContent = s.promptText;
      }
      // The label names the realm — except where that name is the answer sought.
      this.promptFlagEl.setAttribute(
        "aria-label",
        this.mode.answer === "name" ? "The banner to name" : s.promptText
      );
    }
    this.setRoundClock(s.roundRemainingMs);
    // Ready the name field for the next answer.
    if (this.namePicker) {
      this.namePicker.reset();
      if (s.outcome === null) this.namePicker.focus();
    }

    // The pips count down with the worth: gold while the find is still worth
    // that much, hollow once spent.
    const worth = pointsForAttempt(s.attempt);
    this.worthNumEl.textContent = String(worth);
    clear(this.attemptsEl);
    for (let i = 0; i < s.maxAttempts; i++) {
      this.attemptsEl.append(
        el("span", { class: "pip" + (i < worth ? " pip--lit" : "") })
      );
    }

    this.perilView.roundRemainingMs = s.roundRemainingMs;
    this.perilView.misclicks = s.misclicks;
    this.refreshPerils();
  }

  /** Fills a stat value as a bright numerator over a muted denominator. */
  private setFraction(host: HTMLElement, num: number, den: number): void {
    clear(host);
    host.append(
      el("span", { class: "hud__num", text: String(num) }),
      el("span", { class: "hud__den", text: ` / ${den}` })
    );
  }

  /** Updates the round countdown and flares it red in the final seconds. */
  private setRoundClock(remaining: number | null): void {
    if (!this.roundClockEl || remaining === null) return;
    this.roundClockEl.textContent = formatClock(remaining);
    this.countdownStatEl?.classList.toggle("hud__stat--low", remaining <= 5000);
  }

  /**
   * Builds the "Perils in Play" panel from the chosen challenges (plus Included
   * Territories, which rides alongside them). Returns null when none are in
   * force, so the corner shows only the stats. Status spans are kept so each
   * peril's line can be refreshed live.
   */
  private buildPerilsPanel(): HTMLElement | null {
    this.perilEntries = this.perils.map((c) => ({
      iconName: trialIconName(c.id),
      title: c.title,
      status: (view: PerilView) => c.perilStatus(view),
    }));
    if (this.options.includeTerritories) {
      this.perilEntries.push({
        iconName: trialIconName("territories"),
        title: "Include Territories",
        status: () => "folded into the roster",
      });
    }
    if (this.perilEntries.length === 0) return null;

    this.perilStatusEls = this.perilEntries.map((entry) =>
      el("span", { class: "peril__status", text: entry.status(this.perilView) })
    );
    const rows = this.perilEntries.map((entry, i) =>
      el("li", { class: "peril" }, [
        icon(entry.iconName, "peril__emblem"),
        el("span", { class: "peril__body" }, [
          el("span", { class: "peril__name", text: entry.title }),
          this.perilStatusEls[i],
        ]),
      ])
    );

    return el("div", { class: "perils" }, [
      el("div", { class: "perils__head" }, [
        el("span", { class: "perils__title", text: "Perils in Play" }),
        el("span", {
          class: "perils__count",
          text: `${this.perilEntries.length} Active`,
        }),
      ]),
      el("ul", { class: "perils__list" }, rows),
    ]);
  }

  /** Repaints each peril's status line from the latest live readings. */
  private refreshPerils(): void {
    for (let i = 0; i < this.perilEntries.length; i++) {
      this.perilStatusEls[i].textContent = this.perilEntries[i].status(this.perilView);
    }
  }

  private showToast(message: string, kind: FeedbackKind): void {
    this.toastEl.textContent = message;
    this.toastEl.dataset.kind = kind;
    this.toastEl.classList.add("toast--show");
    if (this.toastHandle !== null) window.clearTimeout(this.toastHandle);
    this.toastHandle = window.setTimeout(() => {
      this.toastEl.classList.remove("toast--show");
    }, kind === "reveal" ? 2600 : 1800);
  }
}
