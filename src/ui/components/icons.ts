import { AdminLevel, DatasetMeta } from "../../core/geography";
import { el } from "./dom";
import { REGION_SHAPES } from "./region-shapes.generated";

/**
 * Inline, monochrome SVG icons drawn with `currentColor` so they tint with the
 * text colour of whatever they sit in. The region glyphs (continents and
 * countries) are real outlines projected from the Natural Earth geometry by
 * scripts/build-region-icons.mjs into REGION_SHAPES; the rest are small line/fill
 * emblems for the menu's chrome.
 *
 * Kept as hand-authored / generated strings (no icon dependency) to stay
 * offline-ready, in keeping with the rest of the theme.
 */

const svg = (body: string, opts: { viewBox?: string } = {}): string =>
  `<svg class="icon__svg" viewBox="${opts.viewBox ?? "0 0 24 24"}" ` +
  `aria-hidden="true" focusable="false">${body}</svg>`;

/** Filled-silhouette helper for the continent/country land glyphs. */
const land = (d: string): string => svg(`<path fill="currentColor" d="${d}"/>`);

const ICONS: Record<string, string> = {
  // ----- Region glyphs -----
  globe: svg(
    `<g fill="none" stroke="currentColor" stroke-width="1.5">` +
      `<circle cx="12" cy="12" r="9"/>` +
      `<ellipse cx="12" cy="12" rx="4" ry="9"/>` +
      `<path d="M3.3 9.5h17.4M3.3 14.5h17.4M3 12h18"/>` +
      `</g>`
  ),

  // ----- Pursuit / chrome glyphs -----
  search: svg(
    `<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">` +
      `<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.3-4.3"/></g>`
  ),
  compass_rose: svg(
    `<g fill="none" stroke="currentColor" stroke-width="1.4">` +
      `<circle cx="12" cy="12" r="8.5"/>` +
      `<path fill="currentColor" stroke="none" d="M12 4.5 13.6 12 12 19.5 10.4 12z"/>` +
      `<path fill="currentColor" stroke="none" d="M4.5 12 12 10.4 19.5 12 12 13.6z"/></g>`
  ),
  sliders: svg(
    `<g stroke="currentColor" stroke-width="1.8" stroke-linecap="round">` +
      `<path d="M4 7h16M4 12h16M4 17h16" fill="none"/>` +
      `<circle cx="15" cy="7" r="2.4" fill="currentColor"/>` +
      `<circle cx="9" cy="12" r="2.4" fill="currentColor"/>` +
      `<circle cx="16" cy="17" r="2.4" fill="currentColor"/></g>`
  ),

  // ----- Trial (peril) emblems -----
  skull: svg(
    `<path fill="currentColor" d="M12 2C7.3 2 4 5.3 4 9.8c0 2.4 1.1 4.1 2.5 5.2.5.4.7.8.7 1.4` +
      `V18c0 .8.6 1.4 1.4 1.4h.6v-1.5c0-.4.3-.7.7-.7s.7.3.7.7v1.5h2.6v-1.5c0-.4.3-.7.7-.7` +
      `s.7.3.7.7v1.5h.6c.8 0 1.4-.6 1.4-1.4v-1.6c0-.6.2-1 .7-1.4C18.9 13.9 20 12.2 20 9.8` +
      ` 20 5.3 16.7 2 12 2zM8.6 11.4a1.8 1.8 0 1 1 0-3.6 1.8 1.8 0 0 1 0 3.6zm6.8 0a1.8 1.8 ` +
      `0 1 1 0-3.6 1.8 1.8 0 0 1 0 3.6z"/>`
  ),
  hourglass: svg(
    `<path fill="currentColor" d="M6 2.6h12a1 1 0 0 1 0 2h-.4v1.8c0 1.9-1 3.6-2.6 4.6L13.4 12` +
      `l1.6 1c1.6 1 2.6 2.7 2.6 4.6v1.8h.4a1 1 0 0 1 0 2H6a1 1 0 0 1 0-2h.4v-1.8c0-1.9 1-3.6 ` +
      `2.6-4.6L10.6 12 9 11c-1.6-1-2.6-2.7-2.6-4.6V4.6H6a1 1 0 0 1 0-2zm2.4 2v1.8c0 .5.1 1 .3 ` +
      `1.4h6.6c.2-.4.3-.9.3-1.4V4.6H8.4z"/>`
  ),
  compass: svg(
    `<g fill="none" stroke="currentColor" stroke-width="1.6">` +
      `<circle cx="12" cy="12" r="9"/>` +
      `<path fill="currentColor" stroke="none" d="M16.5 7.5 13.5 13.5 7.5 16.5 10.5 10.5z"/>` +
      `<circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/></g>`
  ),
  islands: svg(
    `<g fill="currentColor">` +
      `<path d="M3 17.5c1.3.9 2.6.9 3.9 0s2.6-.9 3.9 0 2.6.9 3.9 0 2.6-.9 3.9 0v2.2H3z"/>` +
      `<path d="M7.2 13.4C7.2 10.6 9 8.4 9 8.4s1.8 2.2 1.8 5z"/>` +
      `<circle cx="16.3" cy="9.4" r="2.1"/></g>`
  ),
  peril: svg(
    `<path fill="currentColor" d="M12 3 21 19.5H3z"/>` +
      `<path fill="#f3e7cd" d="M11.1 9h1.8l-.3 5h-1.2zM12 15.4a1 1 0 1 1 0 2 1 1 0 0 1 0-2z"/>`
  ),
  banner: svg(
    `<g fill="currentColor">` +
      `<rect x="5" y="2.5" width="1.6" height="19" rx="0.8"/>` +
      `<path d="M6.6 4h12.4l-2.8 3.6 2.8 3.6H6.6z"/></g>`
  ),

  // ----- Selection marks -----
  check_circle: svg(
    `<circle cx="12" cy="12" r="11" fill="currentColor"/>` +
      `<path d="M6.8 12.4 10 15.6l7.2-7.6" fill="none" stroke="#f6ecd2" ` +
      `stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>`
  ),
  radio: svg(
    `<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/>`
  ),
  radio_checked: svg(
    `<circle cx="12" cy="12" r="9" fill="currentColor"/>` +
      `<path d="M7.5 12.4 10.6 15.5 16.6 9" fill="none" stroke="#f6ecd2" ` +
      `stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`
  ),
  check: svg(
    `<path d="M5 12.5 9.5 17 19 6.5" fill="none" stroke="currentColor" ` +
      `stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`
  ),
  arrow_right: svg(
    `<path d="M4 12h15m0 0-5.5-5.5M19 12l-5.5 5.5" fill="none" stroke="currentColor" ` +
      `stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
  ),
};

// Fold the generated continent/country outlines into the icon set as filled
// land silhouettes. Continent keys are dashed-lowercase ("north-america"),
// country keys are ISO 3166-1 alpha-2 ("BR") — neither collides with the chrome
// glyph names above.
for (const [key, d] of Object.entries(REGION_SHAPES)) ICONS[key] = land(d);

/** Returns the raw SVG markup for a named icon (empty string if unknown). */
export function iconSvg(name: string): string {
  return ICONS[name] ?? "";
}

/** Builds a `<span class="icon">` wrapping a named icon. */
export function icon(name: string, className = ""): HTMLElement {
  return el("span", { class: ("icon " + className).trim(), html: iconSvg(name) });
}

/**
 * Picks a region's land silhouette from its dataset metadata, falling back to
 * the globe when there's no matching outline. The whole world (countries or
 * cities) is the globe; a continent focus ("AFRICA", incl. continent-scoped
 * cities) maps to its dashed-lowercase outline; a single country — focused by
 * ISO2 (e.g. "cities-fr") or a sub-country set ("fr-regions") — maps to that
 * country's outline.
 */
export function regionIconName(meta: DatasetMeta): string {
  if (meta.id === "world" || meta.id === "cities") return "globe";

  const focus = meta.focus ? String(meta.focus) : "";
  // A continent slug ("NORTH_AMERICA") -> its outline key ("north-america").
  if (focus && !/^[A-Z]{2}$/.test(focus)) {
    const key = focus.toLowerCase().replace(/_/g, "-");
    if (ICONS[key]) return key;
  }

  // A single country: the focus when it's an ISO2, else the prefix of a
  // sub-country id ("br-states" -> "BR").
  const iso = /^[A-Z]{2}$/.test(focus)
    ? focus
    : meta.adminLevel === AdminLevel.SubCountry
      ? meta.id.split("-")[0].toUpperCase()
      : "";
  if (iso && ICONS[iso]) return iso;

  return "globe";
}

/** Picks a trial's emblem from its challenge id, falling back to a peril mark. */
export function trialIconName(challengeId: string): string {
  const map: Record<string, string> = {
    "sudden-death": "skull",
    "against-the-clock": "hourglass",
    "trackless-wilds": "compass",
    "named-banners": "banner",
    territories: "islands",
  };
  return map[challengeId] ?? "peril";
}
