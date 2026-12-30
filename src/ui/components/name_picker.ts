import { el } from "./dom";

/** Most matches to show at once — enough to find the right land, few enough
 * that the roll never swallows the map. */
const MAX_RESULTS = 5;

/** Ties the field to its list for screen readers; only one picker is ever mounted. */
const MENU_ID = "tc-name-menu";

/** One entry in the roll: the name to pick, and the id it answers with. */
export interface NameOption {
  id: string;
  name: string;
  /** Other names that should surface this entry when typed ("Burma", "Kiev"). */
  alts?: string[];
}

interface Candidate {
  id: string;
  name: string;
  /** The name folded for matching — same length as `name`, so spans line up. */
  folded: string;
  alts: { text: string; folded: string }[];
}

/** A ranked hit: the candidate, a sort score (lower = better), and the span of
 * the name that matched, for highlighting. A hit reached through an alternate
 * name has no span to light; it carries the alternate (`via`) instead. */
interface Hit {
  cand: Candidate;
  score: number;
  start: number;
  end: number;
  via?: string;
}

/** Added to an alternate-name hit: a nudge that only breaks ties, so an entry's
 * own name wins an equal match but a typed alternate ranks on its merits ("UK"
 * finds the United Kingdom ahead of Ukraine). */
const ALT_PENALTY = 0.5;

/** Where the loose-subsequence tier's scores begin (see scoreMatch). */
const LOOSE_SCORE = 3000;

/**
 * The answer field of a name-answer mode (Name the Land, Name the Capital, Name
 * the Banner): a text input backed by a custom ranked dropdown. Typing surfaces
 * the best few matches (prefix beats word-start beats a later substring beats a
 * loose subsequence), navigable by arrow keys or pointer; choosing one answers
 * the round. Matching ignores case and accents, and an entry's alternate names
 * find it too. Replaces the native <datalist>, which couldn't rank, cap, or be
 * styled, and tended to bury the map.
 */
export class NamePicker {
  readonly element: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly menu: HTMLElement;
  private readonly candidates: Candidate[];
  private hits: Hit[] = [];
  private activeIndex = -1;
  private open = false;

  constructor(
    options: NameOption[],
    private readonly onPick: (id: string) => void,
    placeholder = "Type a country's name…"
  ) {
    this.candidates = options
      .map((o) => ({
        id: o.id,
        name: o.name,
        folded: fold(o.name),
        alts: (o.alts ?? []).map((text) => ({ text, folded: fold(text) })),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    this.input = el("input", {
      class: "name-input",
      attrs: {
        type: "text",
        placeholder,
        autocomplete: "off",
        autocapitalize: "off",
        autocorrect: "off",
        spellcheck: "false",
        role: "combobox",
        "aria-label": placeholder,
        "aria-controls": MENU_ID,
        "aria-autocomplete": "list",
        "aria-expanded": "false",
      },
    }) as HTMLInputElement;

    this.menu = el("ul", { class: "name-menu", attrs: { role: "listbox", id: MENU_ID } });

    const field = el("div", { class: "name-field" }, [this.input, this.menu]);
    const button = el("button", {
      class: "name-submit",
      text: "Name it",
      attrs: { type: "button" },
      on: { click: () => this.commitTyped() },
    });
    this.element = el("div", { class: "name-selector" }, [field, button]);

    this.wire();
  }

  /** Clears the field and dismisses the dropdown, ready for the next round. */
  reset(): void {
    this.input.value = "";
    this.close();
  }

  focus(): void {
    this.input.focus();
  }

  // --- Wiring ----------------------------------------------------------------

  private wire(): void {
    this.input.addEventListener("input", () => this.refresh());
    this.input.addEventListener("focus", () => {
      if (this.input.value.trim()) this.refresh();
    });
    // Closing on blur is deferred so a pointer-press on an option still lands;
    // the option's own mousedown (which fires first) cancels the close.
    this.input.addEventListener("blur", () => this.close());
    this.input.addEventListener("keydown", (e) => this.onKeydown(e));
  }

  private onKeydown(e: KeyboardEvent): void {
    switch (e.key) {
      case "ArrowDown":
        if (this.open && this.hits.length) {
          e.preventDefault();
          this.setActive((this.activeIndex + 1) % this.hits.length);
        }
        break;
      case "ArrowUp":
        if (this.open && this.hits.length) {
          e.preventDefault();
          this.setActive((this.activeIndex - 1 + this.hits.length) % this.hits.length);
        }
        break;
      case "Enter":
        e.preventDefault();
        if (this.open && this.activeIndex >= 0) this.choose(this.hits[this.activeIndex]);
        else this.commitTyped();
        break;
      case "Escape":
        if (this.open) {
          e.preventDefault();
          this.close();
        }
        break;
      case "Tab":
        // Tab completes the field to the highlighted land without answering yet.
        if (this.open && this.activeIndex >= 0) {
          e.preventDefault();
          this.input.value = this.hits[this.activeIndex].cand.name;
          this.close();
        }
        break;
    }
  }

  // --- Matching --------------------------------------------------------------

  /** Recomputes the ranked hits for the current text and repaints the menu. */
  private refresh(): void {
    const q = fold(this.input.value.trim());
    this.hits = q ? this.rank(q) : [];
    this.render();
  }

  private rank(q: string): Hit[] {
    const hits: Hit[] = [];
    for (const cand of this.candidates) {
      const hit = bestMatch(cand, q);
      if (hit) hits.push(hit);
    }
    // Stable sort by score; ties keep the candidates' alphabetical order.
    hits.sort((a, b) => a.score - b.score);
    return hits.slice(0, MAX_RESULTS);
  }

  // --- Rendering -------------------------------------------------------------

  private render(): void {
    this.menu.replaceChildren();
    if (!this.hits.length) {
      this.close();
      return;
    }
    this.hits.forEach((hit, i) => {
      const { name } = hit.cand;
      const option = el("li", {
        class: "name-option",
        attrs: { role: "option", id: `${MENU_ID}-${i}` },
      }, [
        el("span", { text: name.slice(0, hit.start) }),
        el("span", { class: "name-option__hit", text: name.slice(hit.start, hit.end) }),
        el("span", { text: name.slice(hit.end) }),
        // Found by another name: say which, so the match doesn't look arbitrary.
        hit.via ? el("span", { class: "name-option__via", text: ` · ${hit.via}` }) : null,
      ]);
      // mousedown beats the input's blur, so the choice survives the click.
      option.addEventListener("mousedown", (e) => {
        e.preventDefault();
        this.choose(hit);
      });
      option.addEventListener("mouseenter", () => this.setActive(i));
      this.menu.append(option);
    });
    this.setActive(0);
    this.show();
  }

  private setActive(i: number): void {
    this.activeIndex = i;
    const options = this.menu.children;
    for (let k = 0; k < options.length; k++) {
      options[k].classList.toggle("is-active", k === i);
      options[k].setAttribute("aria-selected", String(k === i));
    }
    this.input.setAttribute("aria-activedescendant", `${MENU_ID}-${i}`);
  }

  private show(): void {
    this.open = true;
    this.menu.classList.add("is-open");
    this.input.setAttribute("aria-expanded", "true");
  }

  private close(): void {
    this.open = false;
    this.activeIndex = -1;
    this.menu.classList.remove("is-open");
    this.input.setAttribute("aria-expanded", "false");
    this.input.removeAttribute("aria-activedescendant");
  }

  // --- Choosing --------------------------------------------------------------

  /** Answers with a chosen hit. */
  private choose(hit: Hit): void {
    this.input.value = hit.cand.name;
    this.close();
    this.onPick(hit.cand.id);
  }

  /** Answers from whatever's typed: the top match if one exists, else an exact
   * name. Drives the "Name it" button and a bare Enter. */
  private commitTyped(): void {
    const q = fold(this.input.value.trim());
    if (!q) return;
    if (this.hits.length) {
      this.choose(this.hits[0]);
      return;
    }
    const exact = this.candidates.find(
      (c) => c.folded === q || c.alts.some((a) => a.folded === q)
    );
    if (exact) this.choose({ cand: exact, score: 0, start: 0, end: exact.name.length });
  }
}

/**
 * Folds text for matching: lowercase, accents stripped ("Brasília" → "brasilia",
 * so an unaccented keyboard still finds it). Done a character at a time, and
 * only where the result keeps its length, so every index into the folded text is
 * the same index into the original — the highlighted span never drifts.
 */
function fold(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const base = ch.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    out += base.length === 1 ? base : ch;
  }
  return out;
}

/**
 * The candidate's best hit for the query — on its own name, or through one of
 * its alternates — or null when nothing matches. An alternate can lift the
 * entry's rank either way, but it's only named (`via`) when the entry's own name
 * holds no solid match of its own (none, or just a loose subsequence);
 * otherwise the name's own span is what lights up.
 */
function bestMatch(cand: Candidate, q: string): Hit | null {
  const own = scoreMatch(cand.folded, q);
  let best: Hit | null = own ? { cand, ...own } : null;
  for (const alt of cand.alts) {
    const hit = scoreMatch(alt.folded, q);
    if (!hit) continue;
    const score = hit.score + ALT_PENALTY;
    if (best && score >= best.score) continue;
    best =
      own && own.score < LOOSE_SCORE
        ? { cand, score, start: own.start, end: own.end }
        : { cand, score, start: 0, end: 0, via: alt.text };
  }
  return best;
}

/**
 * Scores how well a (folded) name matches the query, or null for no match.
 * Tiers, best first: a prefix, a word-start, a later substring, then a loose
 * subsequence (forgiving of skipped letters). Within a tier, earlier and
 * tighter matches win. The returned span is what gets highlighted.
 */
function scoreMatch(
  name: string,
  q: string
): { score: number; start: number; end: number } | null {
  const idx = name.indexOf(q);
  if (idx !== -1) {
    const wordStart = idx === 0 || /[\s\-('/]/.test(name[idx - 1]);
    const tier = idx === 0 ? 0 : wordStart ? 1 : 2;
    // Earlier position and a shorter remainder rank higher within the tier.
    const score = tier * 1000 + idx * 4 + (name.length - q.length);
    return { score, start: idx, end: idx + q.length };
  }
  const sub = subsequence(name, q);
  if (!sub) return null;
  return { score: LOOSE_SCORE + sub.gaps * 12 + sub.start, start: sub.start, end: sub.end };
}

/**
 * Finds the query's letters in order within the name (gaps allowed), returning
 * the matched span and how many gaps it took, or null if some letter is missing.
 */
function subsequence(
  name: string,
  q: string
): { start: number; end: number; gaps: number } | null {
  let qi = 0;
  let start = -1;
  let last = -1;
  let gaps = 0;
  for (let i = 0; i < name.length && qi < q.length; i++) {
    if (name[i] === q[qi]) {
      if (start === -1) start = i;
      else if (i !== last + 1) gaps++;
      last = i;
      qi++;
    }
  }
  if (qi < q.length) return null;
  return { start, end: last + 1, gaps };
}
