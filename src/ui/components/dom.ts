type Child = Node | string | null | undefined | false;

interface ElOptions {
  class?: string;
  text?: string;
  html?: string;
  attrs?: Record<string, string>;
  on?: Partial<Record<string, (event: Event) => void>>;
}

/** Tiny typed element builder to keep screen code declarative. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  opts: ElOptions = {},
  children: Child[] = []
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (opts.class) node.className = opts.class;
  if (opts.text !== undefined) node.textContent = opts.text;
  if (opts.html !== undefined) node.innerHTML = opts.html;
  if (opts.attrs) {
    for (const [k, v] of Object.entries(opts.attrs)) node.setAttribute(k, v);
  }
  if (opts.on) {
    for (const [k, handler] of Object.entries(opts.on)) {
      if (handler) node.addEventListener(k, handler as EventListener);
    }
  }
  for (const child of children) {
    if (child) node.append(child);
  }
  return node;
}

/** Whether the user is typing, when single-key shortcuts should stand aside. */
export function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement && target.type !== "checkbox";
}

/** Removes all children from a node. */
export function clear(node: HTMLElement): void {
  node.replaceChildren();
}
