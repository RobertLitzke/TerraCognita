import {
  AdminLevel,
  BORDERS_KEY,
  DatasetMeta,
  datasetSupports,
  FLAGS_KEY,
  Manifest,
} from "../core/geography";
import { Challenge, SelectedChallenge } from "../game/challenge";
import { Pursuit, PursuitVariant } from "../game/pursuit";
import { SettingsSection } from "../game/pursuit_runner";
import { getRunner } from "../game/runner_registry";
import { clear, el } from "./components/dom";
import { icon, pursuitIconName, regionIconName, trialIconName } from "./components/icons";

/** Duration choices (minutes) offered for the timed Population pursuit. */
const DURATION_CHOICES = [5, 10, 15, 20];
const DEFAULT_DURATION_MIN = 10;

/** How many places a round pursuit may be cut short to; the whole region is always offered too. */
const ROUND_CHOICES = [10, 25, 50];

export interface SettingsSelection {
  dataset: DatasetMeta;
  pursuit: Pursuit;
  /** The chosen variant of the pursuit (the mode the engine runs). */
  mode: PursuitVariant;
  /** Challenges switched on, with their tuned params. */
  challenges: SelectedChallenge[];
  showTimer: boolean;
  includeTerritories: boolean;
  /** Round length for a timed (conquest) pursuit; ignored by round pursuits. */
  durationMs: number;
  /**
   * The deeper "plant country flags" setting: fly each solved realm's own flag
   * on the map. `undefined` ⇒ follow the per-pursuit default (on for Flags, off
   * elsewhere); the runner resolves it. Persisted/shared only when chosen.
   */
  plantCountryFlag?: boolean;
  /** Ask only this many places, drawn at random. Omitted ⇒ the whole region. */
  rounds?: number;
  /** Ask only these places: a practice run over an earlier one's misses. Never saved. */
  onlyIds?: string[];
}

/**
 * A serialisable snapshot of a selection — ids only, resolved against the
 * manifest/registries when seeding the screen. Persisted to localStorage and
 * encoded into share URLs (see settings_store.ts). Anything that no longer
 * resolves on load is ignored, so old saves survive trials being added or retired.
 */
export interface StoredSettings {
  dataset: string;
  pursuit: string;
  mode: string;
  challenges: SelectedChallenge[];
  includeTerritories: boolean;
  /** Round length in minutes for a timed pursuit; matches the duration picker. */
  durationMin: number;
  /** Plant national flags on solved realms; omitted ⇒ per-pursuit default. */
  plantCountryFlag?: boolean;
  /** Cut-short length; omitted ⇒ the whole region. */
  rounds?: number;
  /** Whether the running clock shows. A personal taste, so never put in a share link. */
  showTimer?: boolean;
}

/** The landing screen: pick a region, a pursuit + variant, trials, and options. */
export class SettingsScreen {
  private selectedDatasetId: string;
  private selectedPursuitId: string;
  private selectedVariantId: string;
  private readonly selectedChallengeIds = new Set<string>();
  private readonly challengeParams = new Map<string, number>();
  private showTimer = true;
  private includeTerritories = false;
  private durationMin = DEFAULT_DURATION_MIN;
  private rounds: number | undefined;
  private query = "";
  private list: HTMLElement | null = null;
  private expeditionEl: HTMLElement | null = null;
  /**
   * The deeper "plant country flags" choice. `undefined` means the user hasn't
   * touched it, so the per-pursuit default applies (see effectivePlantFlag).
   */
  private plantCountryFlag: boolean | undefined;
  /** The open settings modal + its Escape handler, while it's up. */
  private settingsOverlay: HTMLElement | null = null;
  private settingsReturnFocus: HTMLElement | null = null;
  private settingsKeydown: ((e: KeyboardEvent) => void) | null = null;
  /** The phone layout's region picker: the chosen-region row and the sheet it opens. */
  private regionSummary: HTMLElement | null = null;
  private regionSheet: HTMLElement | null = null;

  constructor(
    private readonly root: HTMLElement,
    private readonly manifest: Manifest,
    private readonly pursuits: Pursuit[],
    private readonly challenges: Challenge[],
    private readonly onStart: (selection: SettingsSelection) => void,
    initial?: StoredSettings,
    /** Builds a shareable URL for a selection; when set, the Copy-link control shows. */
    private readonly shareLinkFor?: (selection: SettingsSelection) => string,
    /** The best mark on record for a selection, worded for its row; null when none. */
    private readonly bestFor?: (selection: SettingsSelection) => string | null
  ) {
    this.selectedDatasetId = manifest.datasets[0]?.id ?? "";
    const first = pursuits[0];
    this.selectedPursuitId = first?.id ?? "";
    this.selectedVariantId = first?.variants[0]?.id ?? "";
    if (initial) this.applyInitial(initial);
  }

  /**
   * Seeds the controls from a saved or shared selection. Each field is validated
   * against the live manifest/registries and only overrides the default when it
   * still resolves, so an unknown region or a retired trial is simply skipped.
   */
  private applyInitial(initial: StoredSettings): void {
    const pursuit = this.pursuits.find((p) => p.id === initial.pursuit);
    if (pursuit) {
      this.selectedPursuitId = pursuit.id;
      const variant = pursuit.variants.find((v) => v.id === initial.mode);
      this.selectedVariantId = (variant ?? pursuit.variants[0])?.id ?? "";
    }
    // render()'s syncDataset() will snap this back if it's ineligible for the variant.
    if (this.manifest.datasets.some((d) => d.id === initial.dataset)) {
      this.selectedDatasetId = initial.dataset;
    }
    this.includeTerritories = initial.includeTerritories;
    if (typeof initial.plantCountryFlag === "boolean") {
      this.plantCountryFlag = initial.plantCountryFlag;
    }
    this.showTimer = initial.showTimer ?? true;
    if (initial.rounds !== undefined && ROUND_CHOICES.includes(initial.rounds)) {
      this.rounds = initial.rounds;
    }
    if (DURATION_CHOICES.includes(initial.durationMin)) {
      this.durationMin = initial.durationMin;
    }
    for (const { id, param } of initial.challenges) {
      const challenge = this.challenges.find((c) => c.id === id);
      if (!challenge) continue;
      this.selectedChallengeIds.add(id);
      if (param !== undefined && challenge.param) {
        this.challengeParams.set(id, clamp(param, challenge.param.min, challenge.param.max));
      }
    }
  }

  render(): void {
    // Every choice redraws the page: carry the focus and the scroll across, so a
    // keyboard user keeps their place and the page doesn't jump.
    const focusKey = (document.activeElement as HTMLElement | null)?.dataset?.key;
    const scrolled = this.root.querySelector(".config")?.scrollTop ?? 0;
    clear(this.root);
    // Keep the chosen region valid for the current pursuit/variant (the region
    // list is filtered by what the variant can play).
    this.syncDataset();

    const list = el("div", { class: "regions" });
    this.list = list;
    // The catalogue is too long to sit inline on a phone: there the column shows
    // only the chosen region (the summary), which opens the search and list as a
    // full-screen sheet. On desktop the summary is hidden and the sheet's wrapper
    // dissolves (display: contents), leaving the search and list in the column.
    this.regionSummary = el("button", {
      class: "region region--active region-summary",
      attrs: { type: "button", "aria-haspopup": "dialog" },
      on: { click: () => this.openRegionSheet(list) },
    });
    this.regionSheet = el("div", { class: "region-sheet" }, [
      el("div", { class: "region-sheet__head" }, [
        el("h2", { class: "modal__title", text: "Choose a Region" }),
        el("button", {
          class: "modal__close",
          attrs: { type: "button", "aria-label": "Close" },
          html: "&times;",
          on: { click: () => this.closeRegionSheet() },
        }),
      ]),
      this.renderSearch(list),
      list,
    ]);

    const screen = el("main", { class: "screen settings" }, [
      el("div", { class: "config" }, [
        el("div", { class: "config__frame" }, [
          this.renderHeader(),
          el("div", { class: "config__body" }, [
            el("section", { class: "config__col config__col--regions" }, [
              this.sectionHead("Region"),
              this.regionSummary,
              this.regionSheet,
            ]),
            el("section", { class: "config__col config__col--pursuit" }, [
              this.sectionHead("Pursuit"),
              this.renderPursuits(),
              ...this.renderVariations(),
              ...(this.settingsSection() === "duration"
                ? this.renderDuration()
                : [...this.renderLength(), ...this.renderTrials()]),
              el("div", { class: "departure" }, [
                this.renderSetForth(),
                el("div", { class: "departure__alt" }, [this.renderSurprise(), this.renderShare()]),
              ]),
            ]),
          ]),
        ]),
      ]),
    ]);

    this.renderList(list);
    this.syncRegionSummary();
    this.syncExpedition();
    this.root.append(screen);

    const config = this.root.querySelector(".config");
    if (config) config.scrollTop = scrolled;
    if (focusKey) {
      this.root.querySelector<HTMLElement>(`[data-key="${focusKey}"]`)?.focus({ preventScroll: true });
    }
    // Bring the chosen region into view within its own list, leaving the page be.
    const chosen = list.querySelector<HTMLElement>(".region--active");
    if (chosen) {
      const row = chosen.getBoundingClientRect();
      const box = list.getBoundingClientRect();
      if (row.bottom > box.bottom || row.top < box.top) {
        list.scrollTop += row.top - box.top - (box.height - row.height) / 2;
      }
    }
  }

  /** The currently-selected variant (or the pursuit's default). */
  private currentVariant(): PursuitVariant | undefined {
    const pursuit = this.pursuits.find((p) => p.id === this.selectedPursuitId);
    return pursuit?.variants.find((v) => v.id === this.selectedVariantId) ?? pursuit?.variants[0];
  }

  /**
   * The config section the selected pursuit's kind calls for — the perils
   * (Trials) for round pursuits, the glass (Duration) for the timed conquest.
   * Sourced from the kind's registered runner, so a new kind brings its own.
   */
  private settingsSection(): SettingsSection {
    const pursuit = this.pursuits.find((p) => p.id === this.selectedPursuitId);
    return getRunner(pursuit?.kind ?? "rounds")?.settingsSection ?? "trials";
  }

  /** The dataset-family key the current variant plays (defaults to borders). */
  private variantKey(): string {
    return this.currentVariant()?.regionKey ?? BORDERS_KEY;
  }

  /**
   * The perils offered under the selected pursuit and variant: every unscoped
   * challenge, plus any whose `pursuits` (and `variants`, when it has them) name
   * the current choice. Keeps a flag-only aid (Named Banners) off pursuits where
   * it would do nothing, and off the variant where it would give the answer away.
   */
  private visibleChallenges(): Challenge[] {
    const variantId = this.currentVariant()?.id ?? "";
    return this.challenges.filter(
      (c) =>
        (!c.pursuits || c.pursuits.includes(this.selectedPursuitId)) &&
        (!c.variants || c.variants.includes(variantId))
    );
  }

  /** Datasets playable under the current variant. */
  private eligibleDatasets(): DatasetMeta[] {
    const key = this.variantKey();
    return this.manifest.datasets.filter((d) => datasetSupports(d, key));
  }

  /** Snaps the selected region to an eligible one when the pursuit changes. */
  private syncDataset(): void {
    const eligible = this.eligibleDatasets();
    if (!eligible.some((d) => d.id === this.selectedDatasetId)) {
      this.selectedDatasetId = eligible[0]?.id ?? "";
    }
  }

  // --------------------------------------------------------------- header ---

  private renderHeader(): HTMLElement {
    return el("header", { class: "config__header" }, [
      el("div", { class: "config__heading" }, [
        el("p", {
          class: "config__eyebrow",
          text: "The Royal Society of Audacious Geographers",
        }),
        el("div", { class: "config__masthead" }, [
          icon("flourish", "config__flourish"),
          el("h1", { class: "config__title", text: "Terra Cognita" }),
          icon("flourish", "config__flourish config__flourish--right"),
        ]),
        el("p", {
          class: "config__tagline",
          text: "A geographical diversion for the solitary explorer, with perils",
        }),
      ]),
      el("div", { class: "config__actions" }, [
        el("button", {
          class: "config__settings",
          attrs: {
            type: "button",
            "aria-label": "Expedition settings",
            title: "Expedition settings",
          },
          on: { click: () => this.openSettingsModal() },
        }, [icon("sliders", "config__settings-icon")]),
      ]),
    ]);
  }

  // ------------------------------------------------------------- settings ---

  /** Whether the selected pursuit flies flags (its mode prompts with a banner). */
  private isFlagsPursuit(): boolean {
    return this.currentVariant()?.regionKey === FLAGS_KEY;
  }

  /**
   * The resolved "plant country flags" state for the UI: the user's explicit
   * choice when made, else the per-pursuit default (on for Flags, off elsewhere).
   * Mirrors how the runner resolves it, so the toggle reflects what will happen.
   */
  private effectivePlantFlag(): boolean {
    return this.plantCountryFlag ?? this.isFlagsPursuit();
  }

  /**
   * Opens the deeper-settings modal: a parchment dialog over the menu carrying
   * the finer adjustments. Dismissed by the close control, a backdrop click, or
   * Escape. Toggles here mutate state directly — they don't touch the visible
   * setup screen, so no re-render is needed.
   */
  private openSettingsModal(): void {
    if (this.settingsOverlay) return;

    const flagOption = this.trialCard({
      iconName: "banner",
      title: "Plant country flags",
      blurb:
        "Solved realms fly their own national flag in place of a plain pennant — " +
        "a touch larger than the marker it replaces, larger still in the Flags pursuit.",
      checked: this.effectivePlantFlag(),
      onToggle: (on) => (this.plantCountryFlag = on),
    });

    const timerOption = this.trialCard({
      iconName: "hourglass",
      title: "Show the running clock",
      blurb: "Time elapsed, beside the score. It is kept and reported at the end either way.",
      checked: this.showTimer,
      onToggle: (on) => (this.showTimer = on),
    });

    const returnFocus = document.activeElement as HTMLElement | null;
    this.settingsReturnFocus = returnFocus;
    const closeBtn = el("button", {
      class: "modal__close",
      attrs: { type: "button", "aria-label": "Close" },
      html: "&times;",
      on: { click: () => this.closeSettingsModal() },
    });

    const dialog = el(
      "div",
      {
        class: "modal plate",
        attrs: { role: "dialog", "aria-modal": "true", "aria-label": "Expedition settings" },
      },
      [
        el("div", { class: "modal__head" }, [
          el("h2", { class: "modal__title", text: "Expedition Settings" }),
          closeBtn,
        ]),
        el("p", {
          class: "modal__intro",
          text: "Finer adjustments for the discerning cartographer.",
        }),
        el("div", { class: "modal__options" }, [timerOption, flagOption]),
      ]
    );

    const overlay = el(
      "div",
      {
        class: "modal-overlay",
        on: {
          click: (e) => {
            if (e.target === overlay) this.closeSettingsModal();
          },
        },
      },
      [dialog]
    );

    this.settingsKeydown = (e) => {
      if (e.key === "Escape") this.closeSettingsModal();
      if (e.key !== "Tab") return;
      // Keep Tab inside the dialog, wrapping from either end.
      const stops = Array.from(dialog.querySelectorAll<HTMLElement>("button, input"));
      const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
      if (document.activeElement === edge) {
        e.preventDefault();
        (e.shiftKey ? stops[stops.length - 1] : stops[0]).focus();
      }
    };
    window.addEventListener("keydown", this.settingsKeydown);

    this.settingsOverlay = overlay;
    this.root.append(overlay);
    closeBtn.focus();
  }

  private closeSettingsModal(): void {
    if (this.settingsKeydown) {
      window.removeEventListener("keydown", this.settingsKeydown);
      this.settingsKeydown = null;
    }
    this.settingsOverlay?.remove();
    this.settingsOverlay = null;
    this.settingsReturnFocus?.focus();
  }

  /** A section heading: a numbered label (see CSS), a trailing rule, an optional aside. */
  private sectionHead(label: string, aside?: HTMLElement): HTMLElement {
    return el("div", { class: "section-head" }, [
      el("h2", { class: "section-head__label", text: label }),
      el("span", { class: "section-head__rule" }),
      aside ?? null,
    ]);
  }

  // -------------------------------------------------------------- regions ---

  private renderSearch(list: HTMLElement): HTMLElement {
    const input = el("input", {
      class: "search__input",
      attrs: { type: "search", placeholder: "Search lands & regions…", "aria-label": "Search regions" },
    }) as HTMLInputElement;
    input.value = this.query;
    input.addEventListener("input", () => {
      this.query = input.value.trim().toLowerCase();
      this.renderList(list);
    });
    // Enter takes the first match, so a region can be picked without the mouse.
    input.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || !this.query) return;
      list.querySelector<HTMLElement>(".region")?.click();
    });
    return el("div", { class: "search" }, [icon("search", "search__icon"), input]);
  }

  private renderList(list: HTMLElement): void {
    clear(list);
    const matches = this.eligibleDatasets().filter((d) => {
      const haystack = [d.title, ...(d.keywords ?? [])].join(" ").toLowerCase();
      return haystack.includes(this.query);
    });
    if (matches.length === 0) {
      list.append(el("p", { class: "regions__empty", text: "No matching regions." }));
      return;
    }
    // Lay the catalogue out as a small hierarchy: the whole world, then the
    // continents, then the per-country subdivisions (A–Z). A group's header is
    // omitted when the active search leaves it empty.
    for (const group of REGION_GROUPS) {
      const members = matches.filter(group.match);
      if (group.sort) members.sort(group.sort);
      if (members.length === 0) continue;
      list.append(el("p", { class: "regions__group", text: group.label }));
      for (const dataset of members) list.append(this.renderRegionButton(dataset));
    }
  }

  /** One selectable region row; clicking it moves the mark there. */
  private renderRegionButton(dataset: DatasetMeta): HTMLElement {
    const active = dataset.id === this.selectedDatasetId;
    return el(
      "button",
      {
        class: "region" + (active ? " region--active" : ""),
        attrs: { type: "button", "aria-pressed": String(active), "data-key": `r-${dataset.id}` },
        on: {
          click: () => {
            this.selectedDatasetId = dataset.id;
            this.closeRegionSheet();
            // The lengths on offer depend on the region's size, so redraw it all.
            this.render();
          },
        },
      },
      this.regionRow(dataset, active ? icon("check_circle", "region__check") : null)
    );
  }

  /** A region row's contents: silhouette, name and qualifier, count, and a trailing mark. */
  private regionRow(dataset: DatasetMeta, trailing: HTMLElement | null): (HTMLElement | null)[] {
    const selection = this.selectionFor(dataset);
    const best = selection && this.bestFor ? this.bestFor(selection) : null;
    return [
      icon(regionIconName(dataset), "region__icon"),
      el("span", { class: "region__name" }, [
        el("span", { class: "region__title", text: regionName(dataset) }),
        el("span", { class: "region__desc", text: `${dataset.count} ${unitNoun(dataset)}` }),
      ]),
      best ? el("span", { class: "region__best", text: best }) : null,
      trailing,
    ];
  }

  /** Repaints the phone layout's chosen-region row to match the selection. */
  private syncRegionSummary(): void {
    const dataset = this.manifest.datasets.find((d) => d.id === this.selectedDatasetId);
    if (!this.regionSummary || !dataset) return;
    const change = el("span", {
      class: "region-summary__change",
      text: "›",
      attrs: { "aria-hidden": "true" },
    });
    this.regionSummary.setAttribute("aria-label", `Region: ${regionName(dataset)}. Change`);
    this.regionSummary.replaceChildren(
      ...this.regionRow(dataset, change).filter((node): node is HTMLElement => node !== null)
    );
  }

  /** Raises the region sheet (phone layout), with the current choice in view. */
  private openRegionSheet(list: HTMLElement): void {
    this.regionSheet?.classList.add("is-open");
    list.querySelector(".region--active")?.scrollIntoView({ block: "center" });
  }

  private closeRegionSheet(): void {
    this.regionSheet?.classList.remove("is-open");
  }

  // -------------------------------------------------------------- pursuit ---

  private renderPursuits(): HTMLElement {
    const wrap = el("div", { class: "pills" });
    for (const pursuit of this.pursuits) {
      const active = pursuit.id === this.selectedPursuitId;
      const pill = el("button", {
        class: "pill" + (active ? " pill--active" : ""),
        attrs: { type: "button", "aria-pressed": String(active), "data-key": `p-${pursuit.id}` },
      }, [
        icon(pursuitIconName(pursuit.id), "pill__icon"),
        el("span", { class: "pill__label", text: pursuit.title }),
      ]);
      pill.addEventListener("click", () => {
        this.selectedPursuitId = pursuit.id;
        this.selectedVariantId = pursuit.variants[0]?.id ?? "";
        this.render();
      });
      wrap.append(pill);
    }
    return wrap;
  }

  // ----------------------------------------------------------- variations ---

  private renderVariations(): HTMLElement[] {
    const pursuit = this.pursuits.find((p) => p.id === this.selectedPursuitId);
    if (!pursuit || pursuit.variants.length === 0) return [];

    const grid = el("div", { class: "variations" });
    for (const variant of pursuit.variants) {
      const active = variant.id === this.selectedVariantId;
      const card = el(
        "button",
        {
          class: "variation" + (active ? " variation--active" : ""),
          attrs: { type: "button", "aria-pressed": String(active), "data-key": `v-${variant.id}` },
        },
        [
          icon(active ? "radio_checked" : "radio", "variation__radio"),
          el("span", { class: "variation__body" }, [
            el("span", { class: "variation__title", text: variant.title }),
            variant.blurb
              ? el("span", { class: "variation__blurb", text: variant.blurb })
              : null,
          ]),
        ]
      );
      card.addEventListener("click", () => {
        this.selectedVariantId = variant.id;
        this.render();
      });
      grid.append(card);
    }
    return [this.sectionHead("Manner of play"), grid];
  }

  // ---------------------------------------------------------------- length ---

  /** A row of either/or buttons. */
  private choiceRow<T>(
    key: string,
    choices: { value: T; label: string }[],
    current: T,
    pick: (value: T) => void
  ): HTMLElement {
    return el(
      "div",
      { class: "durations" },
      choices.map(({ value, label }) => {
        const active = value === current;
        return el("button", {
          class: "duration" + (active ? " duration--active" : ""),
          text: label,
          attrs: { type: "button", "aria-pressed": String(active), "data-key": `${key}-${value}` },
          on: {
            click: () => {
              pick(value);
              this.render();
            },
          },
        });
      })
    );
  }

  /** How many places to ask for. Left out where the region is too small to cut short. */
  private renderLength(): HTMLElement[] {
    const dataset = this.manifest.datasets.find((d) => d.id === this.selectedDatasetId);
    const shorter = ROUND_CHOICES.filter((n) => dataset && n < dataset.count);
    if (!dataset || shorter.length === 0) return [];
    return [
      this.sectionHead("Length"),
      this.choiceRow<number | undefined>(
        "n",
        [
          ...shorter.map((n) => ({ value: n, label: `${n} rounds` })),
          { value: undefined, label: "Every one" },
        ],
        this.roundsFor(dataset),
        (n) => (this.rounds = n)
      ),
    ];
  }

  /** The chosen length, if this region is big enough for it to mean anything. */
  private roundsFor(dataset: DatasetMeta): number | undefined {
    return this.rounds !== undefined && this.rounds < dataset.count ? this.rounds : undefined;
  }

  // ---------------------------------------------------------------- trials ---

  private renderTrials(): HTMLElement[] {
    const head = this.sectionHead(
      "Trials",
      el("span", { class: "section-head__aside", text: "optional perils" })
    );
    const trials = el("div", { class: "trials" });
    for (const challenge of this.visibleChallenges()) trials.append(this.challengeRow(challenge));
    trials.append(this.territoriesRow());
    return [head, trials];
  }

  /** One challenge: a toggle, an emblem, blurb, and (if any) a tunable input. */
  private challengeRow(challenge: Challenge): HTMLElement {
    let paramNode: HTMLElement | null = null;
    let paramInput: HTMLInputElement | null = null;
    if (challenge.param) {
      const value = this.challengeParams.get(challenge.id) ?? challenge.param.default;
      this.challengeParams.set(challenge.id, value);
      paramInput = el("input", {
        class: "trial__param",
        attrs: {
          type: "number",
          min: String(challenge.param.min),
          max: String(challenge.param.max),
          value: String(value),
        },
      }) as HTMLInputElement;
      const param = challenge.param;
      paramInput.addEventListener("change", () => {
        const n = clamp(Number(paramInput!.value) || param.default, param.min, param.max);
        paramInput!.value = String(n);
        this.challengeParams.set(challenge.id, n);
      });
      paramNode = el("span", { class: "trial__param-wrap" }, [
        paramInput,
        el("span", { class: "trial__param-label", text: param.label }),
      ]);
    }

    return this.trialCard({
      iconName: trialIconName(challenge.id),
      title: challenge.title,
      blurb: challenge.blurb,
      checked: this.selectedChallengeIds.has(challenge.id),
      param: paramNode,
      onToggle: (on) => {
        if (on) this.selectedChallengeIds.add(challenge.id);
        else this.selectedChallengeIds.delete(challenge.id);
        if (paramInput) paramInput.disabled = !on;
      },
    });
  }

  /** "Include territories" rides alongside the perils, though it isn't one. */
  private territoriesRow(): HTMLElement {
    return this.trialCard({
      iconName: trialIconName("territories"),
      title: "Include Territories",
      blurb: "Far-flung dependencies join the roll — Guernsey, Greenland, & more.",
      checked: this.includeTerritories,
      onToggle: (on) => {
        this.includeTerritories = on;
        // Territories keep a best score of their own.
        if (this.list) this.renderList(this.list);
        this.syncRegionSummary();
      },
    });
  }

  private trialCard(opts: {
    iconName: string;
    title: string;
    blurb: string;
    checked: boolean;
    param?: HTMLElement | null;
    onToggle: (checked: boolean) => void;
  }): HTMLElement {
    const checkbox = el("input", {
      class: "trial__check",
      attrs: { type: "checkbox" },
    }) as HTMLInputElement;
    checkbox.checked = opts.checked;
    if (opts.param) {
      const firstInput = opts.param.querySelector("input");
      if (firstInput) (firstInput as HTMLInputElement).disabled = !opts.checked;
    }
    checkbox.addEventListener("change", () => opts.onToggle(checkbox.checked));

    return el("label", { class: "trial" }, [
      checkbox,
      icon(opts.iconName, "trial__icon"),
      el("span", { class: "trial__body" }, [
        el("span", { class: "trial__title", text: opts.title }),
        el("span", { class: "trial__blurb", text: opts.blurb }),
      ]),
      opts.param ?? null,
    ]);
  }

  // ------------------------------------------------------------- duration ---

  /** The timed pursuit's glass: how long the run lasts. Replaces the Trials. */
  private renderDuration(): HTMLElement[] {
    const grid = this.choiceRow(
      "d",
      DURATION_CHOICES.map((min) => ({ value: min, label: `${min} min` })),
      this.durationMin,
      (min) => (this.durationMin = min)
    );
    return [
      this.sectionHead("Duration", el("span", { class: "section-head__aside", text: "the glass" })),
      grid,
    ];
  }

  // ------------------------------------------------------------- set forth ---

  private renderSetForth(): HTMLElement {
    this.expeditionEl = el("span", { class: "setforth__expedition" });
    const btn = el("button", { class: "setforth", attrs: { type: "button" } }, [
      el("span", { class: "setforth__label", text: "Set Forth" }),
      this.expeditionEl,
    ]);
    btn.addEventListener("click", () => this.start());
    return btn;
  }

  /** Restates the choices on the button that acts on them. */
  private syncExpedition(): void {
    const s = this.selection();
    if (!s || !this.expeditionEl) return;
    const length =
      this.settingsSection() === "duration"
        ? `${this.durationMin} minutes`
        : s.rounds
        ? `${s.rounds} rounds`
        : null;
    this.expeditionEl.textContent = [regionName(s.dataset), s.mode.title, length]
      .filter(Boolean)
      .join(" · ");
  }

  /** The alternative to Set Forth: the same game, over a region chosen by chance. */
  private renderSurprise(): HTMLElement {
    return el("button", {
      class: "btn btn--ghost departure__surprise",
      text: "Surprise me",
      attrs: { type: "button", title: "Set forth at once for a region chosen by chance" },
      on: { click: () => this.surprise() },
    });
  }

  /**
   * The "Share this game" button beneath Set Forth: copies a shareable URL of the
   * current selection to the clipboard. Omitted when no share builder is wired.
   */
  private renderShare(): HTMLElement | null {
    if (!this.shareLinkFor) return null;
    const label = el("span", { text: SHARE_LABEL, attrs: { "aria-live": "polite" } });
    const btn = el(
      "button",
      {
        class: "btn btn--ghost departure__share",
        attrs: { type: "button", title: "Copy a link that opens the game with these choices" },
      },
      [icon("share", "departure__share-icon"), label]
    );
    btn.addEventListener("click", () => this.copyShareLink(label));
    return btn;
  }

  /** Copies the share URL, flashing the control's label as confirmation. */
  private copyShareLink(label: HTMLElement): void {
    const selection = this.selection();
    if (!selection || !this.shareLinkFor) return;
    const url = this.shareLinkFor(selection);
    const flash = (text: string) => {
      label.textContent = text;
      window.setTimeout(() => (label.textContent = SHARE_LABEL), 1500);
    };
    const done = () => flash("Link copied!");
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).then(done, () => fallbackCopy(url, done));
    } else {
      fallbackCopy(url, done);
    }
  }

  // ----------------------------------------------------------- selection ---

  private selectedChallenges(): SelectedChallenge[] {
    // Only perils on offer for this pursuit and variant count — a flag-only aid
    // left ticked from an earlier choice shouldn't ride along into one it can't
    // apply to.
    return this.visibleChallenges()
      .filter((c) => this.selectedChallengeIds.has(c.id))
      .map((c) => {
        const param = this.challengeParams.get(c.id);
        return param !== undefined ? { id: c.id, param } : { id: c.id };
      });
  }

  private selection(): SettingsSelection | null {
    const dataset = this.manifest.datasets.find((d) => d.id === this.selectedDatasetId);
    return dataset ? this.selectionFor(dataset) : null;
  }

  /** The current choices, as they'd apply to a given region. */
  private selectionFor(dataset: DatasetMeta): SettingsSelection | null {
    const pursuit = this.pursuits.find((p) => p.id === this.selectedPursuitId);
    const mode = this.currentVariant();
    if (!pursuit || !mode) return null;
    // Perils and territories belong to the round pursuits; the timed conquest
    // takes neither, so they're zeroed when its config section is in play.
    const usesTrials = this.settingsSection() === "trials";
    return {
      dataset,
      pursuit,
      mode,
      challenges: usesTrials ? this.selectedChallenges() : [],
      showTimer: this.showTimer,
      includeTerritories: usesTrials ? this.includeTerritories : false,
      durationMs: this.durationMin * 60_000,
      plantCountryFlag: this.plantCountryFlag,
      rounds: usesTrials ? this.roundsFor(dataset) : undefined,
    };
  }

  private start(): void {
    const selection = this.selection();
    if (selection) this.onStart(selection);
  }

  private surprise(): void {
    const datasets = this.eligibleDatasets();
    const dataset = datasets[Math.floor(Math.random() * datasets.length)];
    const selection = dataset && this.selectionFor(dataset);
    if (selection) this.onStart(selection);
  }
}

/** The region's display name: the part before any " · " qualifier in its title. */
function regionName(meta: DatasetMeta): string {
  return meta.title.split("·")[0].trim();
}

/** What a region's places are, for its count: "54 countries", "47 prefectures". */
function unitNoun(meta: DatasetMeta): string {
  switch (meta.adminLevel) {
    case AdminLevel.City:
      return "cities";
    case AdminLevel.Peak:
      return "summits";
    case AdminLevel.WaterBody:
      return "waters";
    case AdminLevel.SubCountry:
      // These sets name their kind of subdivision in the title ("Japan · Prefectures").
      return meta.title.split("·")[1]?.trim().toLowerCase() ?? "states";
    default:
      return "countries";
  }
}

/** A continent slug is all-caps with underscores; a country focus is an ISO2. */
function isCountryFocus(meta: DatasetMeta): boolean {
  return !!meta.focus && /^[A-Z]{2}$/.test(meta.focus);
}

/** A continent-focused set (borders or cities): the focus is a continent slug. */
function isContinentDataset(meta: DatasetMeta): boolean {
  return !!meta.focus && !isCountryFocus(meta);
}

/** A whole-world set (all countries, or all cities): no focus, not a subdivision. */
function isWorldDataset(meta: DatasetMeta): boolean {
  return !meta.focus && meta.adminLevel !== AdminLevel.SubCountry;
}

/** A single-country set: cities scoped to one nation, or a subdivision set. */
function isCountryDataset(meta: DatasetMeta): boolean {
  return isCountryFocus(meta) || meta.adminLevel === AdminLevel.SubCountry;
}

/**
 * The Regions list in display order: the world, the continents, then every
 * single-country set (A–Z) — country subdivisions for Borders, per-nation city
 * sets for Population. Each dataset falls in exactly one bucket regardless of
 * pursuit (the list itself is pre-filtered to the variant's family).
 */
const REGION_GROUPS: ReadonlyArray<{
  label: string;
  match: (meta: DatasetMeta) => boolean;
  sort?: (a: DatasetMeta, b: DatasetMeta) => number;
}> = [
  { label: "World", match: isWorldDataset },
  { label: "Continents", match: isContinentDataset },
  {
    label: "Countries",
    match: isCountryDataset,
    sort: (a, b) => regionName(a).localeCompare(regionName(b)),
  },
];

/** The share control at rest; it flashes a confirmation when used. */
const SHARE_LABEL = "Share this game";

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Clipboard fallback for contexts without `navigator.clipboard` (e.g. the
 * standalone file:// build): copy via a throwaway textarea. Best-effort — if
 * even this is blocked, the copy simply doesn't happen.
 */
function fallbackCopy(text: string, done: () => void): void {
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.append(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
    done();
  } catch {
    // Clipboard unavailable — nothing more we can gracefully do.
  }
}
