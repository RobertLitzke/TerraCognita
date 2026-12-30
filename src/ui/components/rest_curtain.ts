import { el } from "./dom";
import { icon } from "./icons";

export interface RestCurtainOptions {
  /** The screen's own elements, made inert while the curtain is drawn. */
  behind: HTMLElement[];
  /** Stops the clocks. Returns false when there is nothing to pause. */
  pause: () => boolean;
  resume: () => void;
  depart: () => void;
  /** Extra lines for the key list, beyond the shared map controls. */
  keys?: [key: string, does: string][];
}

const MAP_KEYS: [string, string][] = [
  ["Esc", "rest, or resume"],
  ["Arrows", "move the map"],
  ["+ / −", "zoom in and out"],
  ["0", "frame the whole map"],
];

/**
 * The pause card. It covers the map completely, so resting a timed game gives
 * no time to study it, and it is also where Depart is confirmed. Escape opens
 * and closes it, and it draws itself when the tab is hidden.
 */
export class RestCurtain {
  readonly element: HTMLElement;
  private readonly resumeBtn: HTMLButtonElement;
  private open = false;
  private returnFocus: HTMLElement | null = null;

  constructor(private readonly opts: RestCurtainOptions) {
    this.resumeBtn = el("button", {
      class: "btn btn--primary",
      text: "Resume",
      attrs: { type: "button" },
      on: { click: () => this.lift() },
    });
    const keys = [...MAP_KEYS, ...(opts.keys ?? [])].flatMap(([key, does]) => [
      el("dt", {}, [el("kbd", { text: key })]),
      el("dd", { text: does }),
    ]);
    this.element = el(
      "div",
      {
        class: "rest",
        attrs: { role: "dialog", "aria-modal": "true", "aria-label": "Expedition at rest" },
      },
      [
        el("div", { class: "rest__card plate" }, [
          icon("hourglass", "rest__emblem"),
          el("h2", { class: "rest__title", text: "Expedition at Rest" }),
          el("p", { class: "rest__note", text: "The clocks are stopped and the map is covered." }),
          el("dl", { class: "rest__keys" }, keys),
          el("div", { class: "rest__actions" }, [
            this.resumeBtn,
            el("button", {
              class: "btn btn--link",
              text: "Abandon and depart",
              attrs: { type: "button" },
              on: { click: () => opts.depart() },
            }),
          ]),
        ]),
      ]
    );
    window.addEventListener("keydown", this.onKeydown);
    document.addEventListener("visibilitychange", this.onVisibility);
  }

  get isOpen(): boolean {
    return this.open;
  }

  draw(): void {
    if (this.open || !this.opts.pause()) return;
    this.open = true;
    this.returnFocus = document.activeElement as HTMLElement | null;
    for (const node of this.opts.behind) node.inert = true;
    this.element.classList.add("is-open");
    this.resumeBtn.focus();
  }

  destroy(): void {
    window.removeEventListener("keydown", this.onKeydown);
    document.removeEventListener("visibilitychange", this.onVisibility);
  }

  private lift(): void {
    if (!this.open) return;
    this.open = false;
    for (const node of this.opts.behind) node.inert = false;
    this.element.classList.remove("is-open");
    this.opts.resume();
    this.returnFocus?.focus();
  }

  private readonly onKeydown = (e: KeyboardEvent): void => {
    // The name field takes the first Escape to close its own list.
    if (e.key !== "Escape" || e.defaultPrevented) return;
    e.preventDefault();
    if (this.open) this.lift();
    else this.draw();
  };

  private readonly onVisibility = (): void => {
    if (document.hidden) this.draw();
  };
}
