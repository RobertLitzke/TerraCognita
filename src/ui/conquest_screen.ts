import { activeFeatures, Dataset } from "../core/geography";
import { MapRenderer } from "../core/map_renderer";
import {
  ConquestEngine,
  ConquestState,
  ConquestSummary,
  RecapItem,
  SubmitResult,
} from "../game/conquest_engine";
import { ConquestMode } from "../game/modes/population_modes";
import { formatClock } from "../game/timer";
import { clear, el, isTyping } from "./components/dom";
import { icon } from "./components/icons";
import { RestCurtain } from "./components/rest_curtain";

/** Below this many ms left, the glass panel flares. */
const GLASS_LOW_MS = 30_000;

/** How many places each closing-card breakdown column lists at most. */
const BREAKDOWN_MAX = 15;

/**
 * The Population pursuit's screen: a full-bleed map under a conquest HUD (share
 * held, the running glass, the roll of recent claims, and a bare claim box). It
 * owns a `ConquestEngine` rather than the round-based `GameEngine`, and renders
 * its own closing card. For Countries the dataset *is* the map; for Cities a
 * separate world backdrop is framed and claimed cities drop on as points.
 */
export class ConquestScreen {
  private engine: ConquestEngine | null = null;
  private renderer: MapRenderer | null = null;
  private curtain: RestCurtain | null = null;

  private shareNumEl!: HTMLElement;
  private soulsEl!: HTMLElement;
  private realmsEl!: HTMLElement;
  private barFillEl!: HTMLElement;
  private barMarkEl!: HTMLElement;
  private barCaptionEl!: HTMLElement;
  private glassClockEl!: HTMLElement;
  private glassStatEl!: HTMLElement;
  private rollListEl!: HTMLElement;
  private claimInput!: HTMLInputElement;
  private claimBtn!: HTMLButtonElement;
  private claimBtnLabel!: HTMLElement;
  private overlayEl!: HTMLElement;
  /** Floating "back to results" control, shown while reviewing the named map. */
  private reviewBarEl!: HTMLElement;
  /** Ids of the realms claimed this run, to tint the ones that got away on review. */
  private readonly claimedIds = new Set<string>();
  /** The lands are named only once, the first time the player opens the review. */
  private landsNamed = false;
  private shakeHandle: number | null = null;

  constructor(
    private readonly root: HTMLElement,
    private readonly mode: ConquestMode,
    private readonly dataset: Dataset,
    private readonly backdrop: Dataset | null,
    private readonly durationMs: number,
    private readonly onReplay: () => void,
    private readonly onQuit: () => void
  ) {}

  start(): void {
    clear(this.root);
    const mapWrap = el("div", { class: "game__map" });
    this.overlayEl = el("div", { class: "conquest-end" });
    this.reviewBarEl = this.buildReviewBar();

    const hud = el("div", { class: "game__hud conquest" }, [
      // Depart · Share held · the countdown · End the run ride in one centred
      // top row, mirroring the borders HUD; the roll of claims sits off in the
      // top-right corner.
      el("div", { class: "hud__top" }, [
        this.buildQuit(),
        this.buildHeldPanel(),
        this.buildGlassPanel(),
        this.buildEndButton(),
      ]),
      this.buildRollPanel(),
      this.buildClaimBar(),
    ]);

    this.curtain = new RestCurtain({
      behind: [mapWrap, hud],
      pause: () => this.engine?.pause() ?? false,
      resume: () => this.engine?.resume(),
      depart: () => this.quit(),
      keys: [["Enter", "claim what you've typed"]],
    });
    this.root.append(
      el("main", { class: "screen game" }, [
        mapWrap,
        hud,
        this.reviewBarEl,
        this.overlayEl,
        this.curtain.element,
      ])
    );
    window.addEventListener("keydown", this.onKeydown);

    this.renderer = new MapRenderer(mapWrap);
    // Countries play on their own polygons; Cities play over a framed world
    // backdrop (no city locations shown up front — claims drop pins on).
    this.renderer.render(this.backdrop ?? this.dataset, { includeTerritories: false });

    const targets = activeFeatures(this.dataset, { includeTerritories: false });
    this.engine = new ConquestEngine(
      targets,
      this.durationMs,
      {
        onState: (s) => this.updateState(s),
        onClaim: (f) => this.markClaim(f),
        onTick: (remaining) => this.setGlass(remaining),
        onFinish: (summary) => this.showEnd(summary),
      },
      {
        datasetTitle: this.dataset.meta.title,
        modeTitle: this.mode.title,
        bestKey: {
          modeId: this.mode.id,
          datasetId: this.dataset.meta.id,
          durationMs: this.durationMs,
        },
      }
    );
    this.engine.start();
    this.claimInput.focus();
  }

  destroy(): void {
    if (this.shakeHandle !== null) window.clearTimeout(this.shakeHandle);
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

  // --- HUD construction ------------------------------------------------------

  private buildQuit(): HTMLElement {
    return el("div", { class: "hud__corner hud__corner--tl" }, [
      // The label is its own span so the phone layout can keep just the arrow.
      el("button", {
        class: "hud__quit hud__quit--depart",
        attrs: { "aria-label": "Depart" },
        on: { click: () => this.curtain?.draw() },
      }, ["← ", el("span", { class: "hud__quit-label", text: "Depart" })]),
    ]);
  }

  /** Top banner: the headline share, the souls tally, and the progress bar. */
  private buildHeldPanel(): HTMLElement {
    this.shareNumEl = el("span", { class: "conquest-held__pct", text: "0.0%" });
    this.soulsEl = el("span", { class: "conquest-held__souls", text: "≈ 0 souls" });
    this.realmsEl = el("span", { class: "conquest-held__realms", text: "" });
    this.barFillEl = el("span", { class: "conquest-bar__fill" });
    this.barMarkEl = el("span", { class: "conquest-bar__mark" });
    this.barCaptionEl = el("span", { class: "conquest-bar__caption" });

    return el("div", { class: "conquest-panel conquest-held" }, [
      el("div", { class: "conquest-held__head" }, [
        el("span", { class: "conquest-panel__eyebrow", text: `Souls held · ${this.place}` }),
        this.realmsEl,
      ]),
      el("div", { class: "conquest-held__figure" }, [this.shareNumEl, this.soulsEl]),
      el("div", { class: "conquest-bar" }, [
        el("span", { class: "conquest-bar__track" }, [this.barFillEl, this.barMarkEl]),
        el("div", { class: "conquest-bar__scale" }, [
          el("span", { text: "0" }),
          this.barCaptionEl,
          el("span", { text: "100" }),
        ]),
      ]),
    ]);
  }

  /** Top-right: the countdown ("the glass runs"). */
  /** The countdown chip — the borders HUD's stat-chip chrome, with an eyebrow
   * over the clock so the timer reads the same in both pursuits. */
  private buildGlassPanel(): HTMLElement {
    this.glassClockEl = el("span", {
      class: "hud__clock conquest-glass__clock",
      text: formatClock(this.durationMs),
    });
    this.glassStatEl = el("div", { class: "hud__stat conquest-glass" }, [
      el("span", { class: "hud__label", text: "Sand remaining" }),
      this.glassClockEl,
    ]);
    return this.glassStatEl;
  }

  /** "End the run" — pulled out of the counter to sit beside it in the row. */
  private buildEndButton(): HTMLElement {
    return el("button", {
      class: "hud__quit conquest-glass__end",
      text: "End the run",
      attrs: { type: "button" },
      on: { click: () => this.endRun() },
    });
  }

  /** Right rail: the roll of the most recent claims. */
  private buildRollPanel(): HTMLElement {
    this.rollListEl = el("ul", { class: "conquest-roll__list" });
    return el("div", { class: "conquest-panel conquest-roll" }, [
      el("span", { class: "conquest-panel__eyebrow", text: "Souls claimed, of late" }),
      this.rollListEl,
      el("p", {
        class: "conquest-roll__flavor",
        text:
          this.mode.target === "city"
            ? "The populous fall first — the long tail is where runs are won."
            : "The populous realms fall first — the long tail is where runs are won.",
      }),
    ]);
  }

  /** Bottom-center: the bare claim box with its live preview. */
  private buildClaimBar(): HTMLElement {
    this.claimInput = el("input", {
      class: "conquest-claim__input",
      attrs: {
        type: "text",
        "aria-label": this.mode.target === "city" ? "Name a city" : "Name a realm",
        placeholder: this.mode.target === "city" ? "Name a city…" : "Name a realm…",
        autocomplete: "off",
        autocapitalize: "off",
        autocorrect: "off",
        spellcheck: "false",
      },
    }) as HTMLInputElement;
    this.claimBtnLabel = el("span", { class: "conquest-claim__label", text: "Claim" });
    this.claimBtn = el("button", {
      class: "conquest-claim__btn",
      attrs: { type: "button", disabled: "true" },
      on: { click: () => this.commit() },
    }, [icon("arrow_right", "conquest-claim__arrow"), this.claimBtnLabel]) as HTMLButtonElement;

    this.claimInput.addEventListener("input", () => this.preview());
    this.claimInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        this.commit();
      }
    });

    return el("div", { class: "conquest-claim" }, [
      el("div", { class: "conquest-claim__field" }, [
        icon("compass_rose", "conquest-claim__icon"),
        this.claimInput,
        this.claimBtn,
      ]),
      el("p", {
        class: "conquest-claim__hint",
        text: "Spelling forgiven · a place already claimed is ignored",
      }),
    ]);
  }

  // --- Live wiring -----------------------------------------------------------

  private preview(): void {
    if (!this.engine) return;
    const res = this.engine.preview(this.claimInput.value);
    this.paintButton(res);
  }

  /** Where the run is set, without the set's own qualifier ("France · Cities"). */
  private get place(): string {
    return this.dataset.meta.title.split("·")[0].trim();
  }

  private get isCity(): boolean {
    return this.mode.target === "city";
  }

  private paintButton(res: SubmitResult): void {
    this.claimBtn.classList.remove("is-ready", "is-held");
    if (res.kind === "claimed") {
      const plus = `+${formatCount(res.population, this.isCity)}`;
      // Two same-named cities fall together ("Cartagena ×2") — show the tally.
      this.claimBtnLabel.textContent =
        res.count > 1 ? `Claim ×${res.count} · ${plus}` : `Claim · ${plus}`;
      this.claimBtn.disabled = false;
      this.claimBtn.classList.add("is-ready");
    } else if (res.kind === "already") {
      this.claimBtnLabel.textContent = "Already held";
      this.claimBtn.disabled = true;
      this.claimBtn.classList.add("is-held");
    } else {
      this.claimBtnLabel.textContent = "Claim";
      this.claimBtn.disabled = true;
    }
  }

  private commit(): void {
    if (!this.engine) return;
    const res = this.engine.submit(this.claimInput.value);
    if (res.kind === "claimed") {
      this.claimInput.value = "";
      this.paintButton({ kind: "miss" });
    } else if (res.kind === "already") {
      // Quietly ignored, per the rules; just clear the field.
      this.claimInput.value = "";
      this.paintButton({ kind: "miss" });
    } else {
      this.shake();
    }
  }

  private shake(): void {
    this.claimInput.classList.add("is-miss");
    this.claimInput.select();
    if (this.shakeHandle !== null) window.clearTimeout(this.shakeHandle);
    this.shakeHandle = window.setTimeout(
      () => this.claimInput.classList.remove("is-miss"),
      400
    );
  }

  private updateState(s: ConquestState): void {
    this.shareNumEl.textContent = `${(s.share * 100).toFixed(1)}%`;
    this.soulsEl.textContent = formatSouls(s.claimedPopulation);
    this.realmsEl.textContent = `${s.claimedCount} of ${s.totalCount} ${this.isCity ? "cities" : "realms"}`;
    this.barFillEl.style.width = `${Math.min(100, s.share * 100)}%`;

    if (s.bestShare > 0) {
      this.barMarkEl.style.left = `${Math.min(100, s.bestShare * 100)}%`;
      this.barMarkEl.style.display = "block";
      this.barCaptionEl.textContent = `${Math.round(s.bestShare * 100)}% — your best`;
    } else {
      this.barMarkEl.style.display = "none";
      this.barCaptionEl.textContent = "";
    }

    clear(this.rollListEl);
    for (const claim of s.recent) {
      this.rollListEl.append(
        el("li", { class: "conquest-roll__row" }, [
          el("span", { class: "conquest-roll__name" }, [
            claim.name,
            this.isCity && claim.cc
              ? el("span", { class: "conquest-roll__cc", text: claim.cc })
              : false,
          ]),
          el("span", {
            class: "conquest-roll__pop",
            text: `+${formatCount(claim.population, this.isCity)}`,
          }),
        ])
      );
    }
  }

  private markClaim(feature: { properties: { id: string; name: string }; geometry: unknown }): void {
    if (!this.renderer) return;
    if (this.mode.target === "city") {
      const geom = feature.geometry as { type: string; coordinates: [number, number] };
      if (geom?.type === "Point") {
        this.renderer.plotCity(geom.coordinates, feature.properties.name);
      }
    } else {
      this.renderer.setState(feature.properties.id, "claimed");
      this.claimedIds.add(feature.properties.id);
    }
  }

  private setGlass(remaining: number): void {
    this.glassClockEl.textContent = formatClock(remaining);
    this.glassStatEl.classList.toggle("is-low", remaining <= GLASS_LOW_MS);
  }

  // --- Closing card ----------------------------------------------------------

  private showEnd(summary: ConquestSummary): void {
    const sharePct = (summary.share * 100).toFixed(1);
    const verdict = summary.newBest
      ? "A new high-water mark."
      : summary.bestShare > 0
      ? `Your mark to beat stood at ${Math.round(summary.bestShare * 100)}%.`
      : "Your first reckoning of these lands.";

    const closing =
      summary.claimedCount === summary.totalCount
        ? "Every last one claimed"
        : summary.elapsedMs < this.durationMs
        ? "The run is ended"
        : "The glass has run";

    clear(this.overlayEl);
    this.overlayEl.append(
      el("div", { class: "results__card conquest-end__card plate" }, [
        el("p", { class: "results__eyebrow", text: closing }),
        el("h1", { class: "results__title", text: `${sharePct}% of ${this.place}` }),
        el("p", { class: "results__subtitle", text: verdict }),
        el("div", { class: "results__stats" }, [
          this.stat("Souls", formatSouls(summary.claimedPopulation).replace("≈ ", "").replace(" souls", "")),
          this.stat(this.isCity ? "Cities" : "Realms", `${summary.claimedCount} / ${summary.totalCount}`),
          this.stat("Glass", formatClock(summary.elapsedMs)),
        ]),
        this.buildRecap(summary),
        el("div", { class: "results__actions" }, [
          el("div", { class: "results__pair" }, [
            el("button", {
              class: "btn btn--primary",
              text: "Run it again",
              on: { click: () => this.onReplay() },
            }),
            el("button", {
              class: "btn btn--ghost",
              text: "Review the map",
              on: { click: () => this.enterReview() },
            }),
          ]),
          el("button", {
            class: "btn btn--link",
            text: "New game",
            on: { click: () => this.onQuit() },
          }),
        ]),
      ])
    );
    this.overlayEl.classList.add("is-open");
    this.claimInput.disabled = true;
    this.claimBtn.disabled = true;
  }

  // --- Map review ------------------------------------------------------------

  /** The floating "back to results" control shown over the map during review. */
  private buildReviewBar(): HTMLElement {
    return el("div", { class: "conquest-review" }, [
      el("span", {
        class: "conquest-review__note",
        text: "Reviewing the map — the lands are named",
      }),
      el("button", {
        class: "btn btn--primary conquest-review__back",
        text: "Back to results",
        on: { click: () => this.exitReview() },
      }),
    ]);
  }

  /** Dismisses the card to reveal the map, naming the lands on the first look. */
  private enterReview(): void {
    if (!this.landsNamed) {
      this.landsNamed = true;
      this.nameTheLands();
    }
    this.overlayEl.classList.remove("is-open");
    this.reviewBarEl.classList.add("is-open");
  }

  /** Returns from the map back to the closing card. */
  private exitReview(): void {
    this.reviewBarEl.classList.remove("is-open");
    this.overlayEl.classList.add("is-open");
  }

  /**
   * Names the countries for review — never the cities. In Countries the dataset
   * *is* the map, so the realms that got away are tinted to stand out beside the
   * held olive. In Cities the named lands are the world backdrop's nations (the
   * claimed city pins already mark the hits); the cities stay unnamed.
   */
  private nameTheLands(): void {
    if (!this.renderer) return;
    const source = this.mode.target === "city" ? this.backdrop : this.dataset;
    if (!source) return;
    const nations = activeFeatures(source, { includeTerritories: false });
    if (this.mode.target === "country") {
      for (const f of nations) {
        if (!this.claimedIds.has(f.properties.id)) {
          this.renderer.setState(f.properties.id, "missed");
        }
      }
    }
    this.renderer.labelRegions(
      nations.map((f) => ({ id: f.properties.id, name: f.properties.name }))
    );
  }

  /**
   * The post-run breakdown: the heaviest claims, the long tail of small claims,
   * and the biggest ones that got away — up to BREAKDOWN_MAX each. The "smallest"
   * column is dropped when there are too few claims for it to differ from the
   * "largest" one, and absent categories simply don't render.
   */
  private buildRecap(summary: ConquestSummary): HTMLElement {
    const { claimed, missed } = summary;
    const cols: HTMLElement[] = [];
    if (claimed.length) {
      cols.push(this.recapColumn("Largest claimed", claimed.slice(0, BREAKDOWN_MAX)));
    }
    // The long tail of small claims — drawn from *below* the largest set, so the
    // two columns never list the same place twice (smallest-first).
    if (claimed.length > BREAKDOWN_MAX) {
      const tail = claimed.slice(BREAKDOWN_MAX).slice(-BREAKDOWN_MAX).reverse();
      cols.push(this.recapColumn("Smallest claimed", tail));
    }
    if (missed.length) {
      cols.push(this.recapColumn("Largest unclaimed", missed.slice(0, BREAKDOWN_MAX)));
    }
    return el("div", { class: "conquest-recap" }, cols);
  }

  private recapColumn(title: string, items: RecapItem[]): HTMLElement {
    return el("div", { class: "conquest-recap__col" }, [
      el("span", { class: "conquest-recap__head", text: title }),
      el(
        "ul",
        { class: "conquest-recap__list" },
        items.map((it) =>
          el("li", { class: "conquest-recap__row" }, [
            el("span", { class: "conquest-recap__name" }, [
              it.name,
              this.isCity && it.cc
                ? el("span", { class: "conquest-recap__cc", text: it.cc })
                : false,
            ]),
            el("span", {
              class: "conquest-recap__pop",
              text: formatCount(it.population, this.isCity),
            }),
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

  /** The player yields the glass early; the engine ends and the card opens. */
  private endRun(): void {
    this.engine?.end();
  }

  private quit(): void {
    this.destroy();
    this.onQuit();
  }
}

// --- number formatting -------------------------------------------------------

/**
 * Compact souls for the roll/button: "+1,425M", "+98M", "+640K". Cities keep one
 * decimal in the millions ("3.5M") — their figures are small enough that rounding
 * to whole millions throws away most of the signal.
 */
function formatCount(n: number, oneDecimal = false): string {
  if (n >= 1_000_000) {
    const m = n / 1_000_000;
    return oneDecimal ? `${m.toFixed(1)}M` : `${Math.round(m).toLocaleString()}M`;
  }
  if (n >= 1_000) return `${Math.round(n / 1_000).toLocaleString()}K`;
  return String(Math.round(n));
}

/** Headline souls: "≈ 5.0 billion souls", "≈ 320 million souls". */
function formatSouls(n: number): string {
  if (n >= 1_000_000_000) return `≈ ${(n / 1_000_000_000).toFixed(1)} billion souls`;
  if (n >= 1_000_000) return `≈ ${Math.round(n / 1_000_000)} million souls`;
  if (n > 0) return `≈ ${n.toLocaleString()} souls`;
  return "≈ 0 souls";
}
