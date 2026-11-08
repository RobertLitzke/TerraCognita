/**
 * The media query that switches the phone layout on: a narrow screen (portrait
 * phone) or a short one (a phone on its side). Kept in step with the "Mobile"
 * section of style.css, which is where the layout itself lives.
 */
export const MOBILE_QUERY = "(max-width: 760px), (max-height: 500px)";

/** Whether the phone layout is in force right now. */
export function isMobileLayout(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(MOBILE_QUERY).matches;
}

/**
 * Publishes the height of the *visible* viewport as the `--vvh` custom property,
 * so the in-game screen can end at the top of an on-screen keyboard rather than
 * run on beneath it. Only the phone layout reads it. Multiplying by the scale
 * cancels a pinch-zoom of the page (which shrinks the visual viewport too), so
 * only the keyboard and the browser's own chrome move the figure.
 */
export function trackVisualViewport(): void {
  const vv = window.visualViewport;
  if (!vv) return;
  const sync = () => {
    document.documentElement.style.setProperty("--vvh", `${Math.round(vv.height * vv.scale)}px`);
  };
  // The window's own resize is heard too: not every browser reports the visual
  // viewport growing back (a keyboard closing, a phone turned) on `vv` alone.
  vv.addEventListener("resize", sync);
  window.addEventListener("resize", sync);
  sync();
}
