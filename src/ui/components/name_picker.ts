import { PlaceFeature } from "../../core/geography";
import { el } from "./dom";

/** Most matches to show at once — enough to find the right land, few enough
 * that the roll never swallows the map. */
const MAX_RESULTS = 5;

interface Candidate {
  id: string;
  name: string;
  lower: string;
}

/** A ranked hit: the candidate, a sort score (lower = better), and the span of
 * the name that matched, for highlighting. */
interface Hit {
  cand: Candidate;
  score: number;
  start: number;
  end: number;
}

/**
 * The "Name the Land" answer field: a text input backed by a custom ranked
 * dropdown. Typing surfaces the best few matches (prefix beats word-start beats
 * a later substring beats a loose subsequence), navigable by arrow keys or
 * pointer; choosing one answers the round. Replaces the native <datalist>,
 * which couldn't rank, cap, or be styled, and tended to bury the map.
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
    features: PlaceFeature[],
    private readonly onPick: (id: string) => void
  ) {
    this.candidates = features
      .map((f) => ({
        id: f.properties.id,
        name: f.properties.name,
        lower: f.properties.name.toLowerCase(),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    this.input = el("input", {
      class: "name-input",
      attrs: {
        type: "text",
        placeholder: "Type a country's name…",
        autocomplete: "off",
        autocapitalize: "off",
        autocorrect: "off",
        spellcheck: "false",
        role: "combobox",
        "aria-autocomplete": "list",
        "aria-expanded": "false",
      },
    }) as HTMLInputElement;

    this.menu = el("ul", { class: "name-menu", attrs: { role: "listbox" } });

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
    const q = this.input.value.trim().toLowerCase();
    this.hits = q ? this.rank(q) : [];
    this.render();
  }

  private rank(q: string): Hit[] {
    const hits: Hit[] = [];
    for (const cand of this.candidates) {
      const hit = scoreMatch(cand, q);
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
        attrs: { role: "option" },
      }, [
        el("span", { text: name.slice(0, hit.start) }),
        el("span", { class: "name-option__hit", text: name.slice(hit.start, hit.end) }),
        el("span", { text: name.slice(hit.end) }),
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
    }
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
    const q = this.input.value.trim().toLowerCase();
    if (!q) return;
    if (this.hits.length) {
      this.choose(this.hits[0]);
      return;
    }
    const exact = this.candidates.find((c) => c.lower === q);
    if (exact) this.choose({ cand: exact, score: 0, start: 0, end: exact.name.length });
  }
}

/**
 * Scores how well a candidate matches the query, or null for no match. Tiers,
 * best first: a prefix, a word-start, a later substring, then a loose
 * subsequence (forgiving of skipped letters). Within a tier, earlier and
 * tighter matches win. The returned span is what gets highlighted.
 */
function scoreMatch(cand: Candidate, q: string): Hit | null {
  const name = cand.lower;
  const idx = name.indexOf(q);
  if (idx !== -1) {
    const wordStart = idx === 0 || /[\s\-('/]/.test(name[idx - 1]);
    const tier = idx === 0 ? 0 : wordStart ? 1 : 2;
    // Earlier position and a shorter remainder rank higher within the tier.
    const score = tier * 1000 + idx * 4 + (name.length - q.length);
    return { cand, score, start: idx, end: idx + q.length };
  }
  const sub = subsequence(name, q);
  if (!sub) return null;
  return { cand, score: 3000 + sub.gaps * 12 + sub.start, start: sub.start, end: sub.end };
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
