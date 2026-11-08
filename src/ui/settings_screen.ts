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
import { icon, regionIconName, trialIconName } from "./components/icons";

/** Duration choices (minutes) offered for the timed Population pursuit. */
const DURATION_CHOICES = [5, 10, 15, 20];
const DEFAULT_DURATION_MIN = 10;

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
  private query = "";
  /**
   * The deeper "plant country flags" choice. `undefined` means the user hasn't
   * touched it, so the per-pursuit default applies (see effectivePlantFlag).
   */
  private plantCountryFlag: boolean | undefined;
  /** The open settings modal + its Escape handler, while it's up. */
  private settingsOverlay: HTMLElement | null = null;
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
    private readonly shareLinkFor?: (selection: SettingsSelection) => string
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
    clear(this.root);
    // Keep the chosen region valid for the current pursuit/variant (the region
    // list is filtered by what the variant can play).
    this.syncDataset();

    const list = el("div", { class: "regions" });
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
          el("div", { class: "config__ornament", html: "&#10022; &#9826; &#10022;" }),
          el("div", { class: "config__body" }, [
            el("section", { class: "config__col config__col--regions" }, [
              this.sectionHead("Regions"),
              this.regionSummary,
              this.regionSheet,
            ]),
            el("section", { class: "config__col config__col--pursuit" }, [
              this.sectionHead("Pursuit"),
              this.renderPursuits(),
              ...this.renderVariations(),
              ...(this.settingsSection() === "duration"
                ? this.renderDuration()
                : this.renderTrials()),
              this.renderSetForth(),
              this.renderShare(),
            ]),
          ]),
        ]),
      ]),
    ]);

    this.renderList(list);
    this.syncRegionSummary();
    this.root.append(screen);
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
          text: "Royal Society of Audacious Geographers",
        }),
        el("h1", { class: "config__title", text: "Terra Cognita" }),
      ]),
      el("div", { class: "config__actions" }, [
        el("div", { class: "config__surprise" }, [
          el("p", { class: "config__surprise-eyebrow", text: "Surprise me" }),
          el("button", {
            class: "config__surprise-link",
            html: "&#10022; Chart an unknown course",
            on: { click: () => this.surprise() },
          }),
        ]),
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

    const closeBtn = el("button", {
      class: "modal__close",
      attrs: { type: "button", "aria-label": "Close" },
      html: "&times;",
      on: { click: () => this.closeSettingsModal() },
    });

    const dialog = el(
      "div",
      {
        class: "modal",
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
        el("div", { class: "modal__options" }, [flagOption]),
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
  }

  /** A section heading: a small-caps label, a trailing rule, an optional aside. */
  private sectionHead(label: string, aside?: HTMLElement): HTMLElement {
    return el("div", { class: "section-head" }, [
      el("span", { class: "section-head__label", text: label }),
      el("span", { class: "section-head__rule" }),
      aside ?? null,
    ]);
  }

  // -------------------------------------------------------------- regions ---

  private renderSearch(list: HTMLElement): HTMLElement {
    const input = el("input", {
      class: "search__input",
      attrs: { type: "search", placeholder: "Search lands & regions…" },
    }) as HTMLInputElement;
    input.value = this.query;
    input.addEventListener("input", () => {
      this.query = input.value.trim().toLowerCase();
      this.renderList(list);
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
      for (const dataset of members) list.append(this.renderRegionButton(dataset, list));
    }
  }

  /** One selectable region row; clicking it re-renders the list to move the mark. */
  private renderRegionButton(dataset: DatasetMeta, list: HTMLElement): HTMLElement {
    const active = dataset.id === this.selectedDatasetId;
    return el(
      "button",
      {
        class: "region" + (active ? " region--active" : ""),
        on: {
          click: () => {
            this.selectedDatasetId = dataset.id;
            this.renderList(list);
            this.syncRegionSummary();
            this.closeRegionSheet();
          },
        },
      },
      this.regionRow(dataset, active ? icon("check_circle", "region__check") : null)
    );
  }

  /** A region row's contents: silhouette, name and qualifier, count, and a trailing mark. */
  private regionRow(dataset: DatasetMeta, trailing: HTMLElement | null): (HTMLElement | null)[] {
    return [
      icon(regionIconName(dataset), "region__icon"),
      el("span", { class: "region__name" }, [
        el("span", { class: "region__title", text: regionName(dataset) }),
        // The separator is its own span: the phone layout stacks the qualifier
        // under the name, where a leading dot would dangle.
        el("span", { class: "region__desc" }, [
          el("span", { class: "region__sep", text: " · " }),
          descriptor(dataset),
        ]),
      ]),
      el("span", { class: "region__count", text: `${dataset.count}` }),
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
      const pill = el("button", { class: "pill" + (active ? " pill--active" : "") }, [
        icon("compass_rose", "pill__icon"),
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
        { class: "variation" + (active ? " variation--active" : "") },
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
    return [this.sectionHead("Variations"), grid];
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
      onToggle: (on) => (this.includeTerritories = on),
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
    const grid = el("div", { class: "durations" });
    for (const min of DURATION_CHOICES) {
      const active = this.durationMin === min;
      const btn = el("button", {
        class: "duration" + (active ? " duration--active" : ""),
        text: `${min} min`,
      });
      btn.addEventListener("click", () => {
        this.durationMin = min;
        this.render();
      });
      grid.append(btn);
    }
    return [
      this.sectionHead("Duration", el("span", { class: "section-head__aside", text: "the glass" })),
      grid,
    ];
  }

  // ------------------------------------------------------------- set forth ---

  private renderSetForth(): HTMLElement {
    const btn = el("button", { class: "setforth" }, [
      el("span", { class: "setforth__label", text: "Set Forth" }),
      icon("arrow_right", "setforth__arrow"),
      el("span", { class: "setforth__badge", html: "&#10022;" }),
    ]);
    btn.addEventListener("click", () => this.start());
    return btn;
  }

  /**
   * A subdued "Copy link" control beneath Set Forth: copies a shareable URL of
   * the current selection to the clipboard. Omitted when no share builder is wired.
   */
  private renderShare(): HTMLElement | null {
    if (!this.shareLinkFor) return null;
    const label = el("span", { text: "Copy link" });
    const btn = el("button", { class: "btn btn--link", attrs: { type: "button" } }, [label]);
    btn.addEventListener("click", () => this.copyShareLink(label));
    return el("div", { attrs: { style: "text-align:center;margin-top:0.4rem" } }, [btn]);
  }

  /** Copies the share URL, flashing the control's label as confirmation. */
  private copyShareLink(label: HTMLElement): void {
    const selection = this.selection();
    if (!selection || !this.shareLinkFor) return;
    const url = this.shareLinkFor(selection);
    const flash = (text: string) => {
      label.textContent = text;
      window.setTimeout(() => (label.textContent = "Copy link"), 1500);
    };
    const done = () => flash("Copied!");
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
    const pursuit = this.pursuits.find((p) => p.id === this.selectedPursuitId);
    const mode = this.currentVariant();
    if (!dataset || !pursuit || !mode) return null;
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
    };
  }

  private start(): void {
    const selection = this.selection();
    if (selection) this.onStart(selection);
  }

  private surprise(): void {
    const datasets = this.eligibleDatasets();
    const dataset = datasets[Math.floor(Math.random() * datasets.length)];
    const base = this.selection();
    if (!dataset || !base) return;
    this.onStart({ ...base, dataset });
  }
}

/** The region's display name: the part before any " · " qualifier in its title. */
function regionName(meta: DatasetMeta): string {
  return meta.title.split("·")[0].trim();
}

/** The subdivision qualifier after " · " in a title (e.g. "Provinces"), if any. */
function regionQualifier(meta: DatasetMeta): string | null {
  const parts = meta.title.split("·");
  return parts.length > 1 ? parts[1].trim() : null;
}

/** The italic qualifier shown after a region's name, e.g. "countries in". */
function descriptor(meta: DatasetMeta): string {
  if (meta.id === "world") return "all nations of";
  if (meta.adminLevel === AdminLevel.City) {
    // "France · Cities" -> "cities of France"; continent/world -> "cities in".
    return isCountryFocus(meta) ? "cities of" : "cities in";
  }
  if (meta.adminLevel === AdminLevel.SubCountry) {
    // Sub-country sets name their subdivision type in the title ("Canada ·
    // Provinces", "Japan · Prefectures"); use that rather than assume "states".
    const qualifier = regionQualifier(meta);
    return qualifier ? `${qualifier.toLowerCase()} of` : "states of";
  }
  if (meta.adminLevel === AdminLevel.Peak) {
    return isContinentDataset(meta) ? "tallest summits of" : "the tallest summits of";
  }
  if (meta.adminLevel === AdminLevel.WaterBody) {
    return isContinentDataset(meta) ? "great waters of" : "the great waters of";
  }
  return "countries in";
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
