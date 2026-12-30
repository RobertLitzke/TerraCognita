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
  // One emblem per pursuit, keyed by its id (see pursuitIconName).
  pursuit_borders: svg(
    `<g fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round">` +
      `<path d="M3 5.5 9 3.5l6 2 6-2v15l-6 2-6-2-6 2zM9 3.5v15M15 5.5v15"/>` +
      `<path stroke-dasharray="1.6 1.4" d="M4.5 12c3-2 5 2 8 0s4-2.5 7-1"/></g>`
  ),
  pursuit_flags: svg(
    `<path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" d="M5 2.5v19"/>` +
      `<path fill="currentColor" d="M5 4c4-2 6 2 9.5.5 2-.8 3.5-1 5.5-.5l-2.5 4L20 12c-2-.5-3.5-.3-5.5.5C11 14 9 10 5 12z"/>`
  ),
  pursuit_capitals: svg(
    `<path fill="currentColor" d="M11.4 1.5h1.2v2.7a5.6 5.6 0 0 1 5 5.3h1.4V11H5V9.5h1.4a5.6 5.6 0 0 1 5-5.3z` +
      `M6 12h2v6H6zM11 12h2v6h-2zM16 12h2v6h-2zM4.5 18.7h15V20h-15zM3 20.7h18V22H3z"/>`
  ),
  pursuit_population: svg(
    `<g fill="currentColor"><path d="M8.8 2.5h6.4v5H8.8zM7 7.2h10v1.4H7z"/>` +
      `<path d="M9 9.3h6v1.2a3 3 0 0 1-6 0zM4 21.5c0-4.5 3-7 8-7s8 2.5 8 7z"/></g>`
  ),
  pursuit_natural: svg(
    `<path fill="currentColor" d="M1.5 17 8.5 5l4 6.6L15 8l7.5 9z"/>` +
      `<path fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" ` +
      `d="M3 20.5c1.5-1.2 3-1.2 4.5 0s3 1.2 4.5 0 3-1.2 4.5 0 3 1.2 4.5 0"/>`
  ),
  pause: svg(
    `<path fill="currentColor" d="M7 5h3.4v14H7zM13.6 5H17v14h-3.4z"/>`
  ),
  // The left end of a scrolled flourish; the right end is the same, mirrored in CSS.
  flourish: svg(
    `<g fill="currentColor"><path d="M116.0 11.7Q106.6 10.4 102.2 9.4Q97.8 8.5 93.4 7.2Q89.1 5.9 84.2 4.6Q79.4 3.3 74.5 2.3Q69.6 1.3 64.6 0.6Q59.6 -0.1 54.8 -0.4Q50.0 -0.8 45.0 -0.8Q40.0 -0.9 35.4 -0.6Q30.8 -0.3 27.5 0.3Q24.3 0.9 21.9 1.9Q19.6 2.8 18.1 3.9Q16.6 5.0 15.6 6.2Q14.5 7.5 14.0 8.5Q13.5 9.6 13.3 10.8Q13.1 12.0 13.2 13.2Q13.3 14.4 13.7 15.3Q14.1 16.2 14.8 16.9Q15.4 17.6 16.1 18.0Q16.7 18.4 17.4 18.6Q18.1 18.8 18.9 18.8Q19.6 18.8 20.3 18.6Q21.1 18.3 21.7 17.9Q22.2 17.4 22.5 17.0Q22.8 16.6 23.1 15.9Q23.3 15.2 23.3 14.7Q23.3 14.1 23.1 13.7Q22.9 13.2 22.7 12.8Q22.4 12.3 22.0 12.0Q21.6 11.7 21.1 11.5Q20.6 11.3 20.1 11.3Q19.6 11.3 19.1 11.4Q18.7 11.6 18.3 11.9Q17.9 12.2 17.7 12.4L17.5 12.6L18.2 13.1Q18.4 12.8 18.7 12.6Q19.0 12.4 19.3 12.3Q19.7 12.2 20.0 12.2Q20.4 12.2 20.7 12.4Q21.0 12.5 21.3 12.7Q21.6 13.0 21.8 13.3Q22.0 13.6 22.1 13.9Q22.2 14.2 22.2 14.6Q22.2 15.0 22.0 15.5Q21.8 16.0 21.6 16.3Q21.4 16.6 21.0 16.9Q20.5 17.2 20.0 17.4Q19.5 17.5 19.0 17.5Q18.4 17.5 17.9 17.3Q17.4 17.2 16.9 16.9Q16.4 16.5 16.0 16.0Q15.5 15.4 15.2 14.7Q14.9 14.0 14.8 13.1Q14.8 12.1 15.0 11.2Q15.2 10.2 15.6 9.4Q16.1 8.5 17.0 7.5Q17.9 6.4 19.2 5.6Q20.6 4.7 22.7 3.9Q24.8 3.1 27.9 2.6Q31.1 2.1 35.5 1.9Q40.0 1.6 45.0 1.7Q49.9 1.8 54.6 2.1Q59.4 2.5 64.3 3.1Q69.2 3.7 74.0 4.6Q78.9 5.4 83.7 6.6Q88.6 7.7 93.0 8.8Q97.4 9.9 101.9 10.7Q106.4 11.5 111.2 11.9L116.0 12.3ZM16.3 12.8a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0Z"/>` +
      `<path d="M83.9 6.0Q80.7 6.4 79.3 6.8Q77.9 7.1 76.6 7.6Q75.4 8.1 74.4 8.7Q73.4 9.4 72.7 10.1Q71.9 10.9 71.4 11.7Q70.9 12.5 70.7 13.4Q70.4 14.3 70.4 15.1Q70.4 15.9 70.6 16.6Q70.8 17.4 71.2 18.0Q71.7 18.6 72.2 19.0Q72.7 19.4 73.2 19.6Q73.8 19.8 74.5 19.8Q75.1 19.8 75.6 19.6Q76.1 19.4 76.5 19.1Q77.0 18.7 77.2 18.3Q77.5 17.8 77.6 17.4Q77.6 16.9 77.6 16.5Q77.5 16.0 77.2 15.7Q77.0 15.3 76.7 15.0L76.4 14.8L76.1 15.3Q76.5 15.7 76.6 16.0Q76.8 16.3 76.8 16.6Q76.8 16.9 76.8 17.2Q76.7 17.5 76.5 17.8Q76.3 18.1 76.0 18.3Q75.6 18.5 75.3 18.6Q75.0 18.7 74.5 18.7Q74.1 18.6 73.7 18.4Q73.3 18.3 73.0 18.0Q72.7 17.7 72.4 17.3Q72.1 16.8 72.0 16.3Q71.9 15.7 71.9 15.1Q72.0 14.6 72.2 13.9Q72.4 13.2 72.8 12.6Q73.2 11.9 73.9 11.3Q74.5 10.7 75.3 10.1Q76.2 9.6 77.3 9.0Q78.4 8.5 79.7 8.0Q81.0 7.5 82.5 7.1L84.1 6.6ZM75.0 15.0a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0 -2.4 0Z"/>` +
      `<path d="M119 8.5 122.5 12 119 15.5 115.5 12z"/></g>`,
    { viewBox: "12 -2 112 24" }
  ),
  // Three joined points: pass it on.
  share: svg(
    `<path d="M7 12 17 6M7 12l10 6" fill="none" stroke="currentColor" stroke-width="1.8"/>` +
      `<g fill="currentColor"><circle cx="6.5" cy="12" r="3"/><circle cx="17.5" cy="5.7" r="3"/>` +
      `<circle cx="17.5" cy="18.3" r="3"/></g>`,
    { viewBox: "0 0 24 24" }
  ),
  // A pressed wax seal bearing the Society's compass; coloured by its own fills.
  seal: svg(
    `<path fill="#8a2a1d" d="M94.6 45.7Q96.0 50.0 94.6 54.3Q93.2 58.6 92.4 62.9Q91.6 67.2 88.8 70.6Q86.0 74.1 84.1 78.1Q82.1 82.1 77.9 83.7Q73.6 85.3 70.9 89.6Q68.2 93.9 63.1 92.3Q58.1 90.7 54.0 93.8Q50.0 96.8 45.9 93.9Q41.8 91.1 37.1 91.8Q32.4 92.5 29.0 89.5Q25.6 86.6 21.9 84.2Q18.2 81.8 16.1 77.9Q14.0 74.1 11.0 70.7Q8.1 67.4 8.2 62.8Q8.3 58.3 5.4 54.1Q2.5 50.0 5.9 46.0Q9.3 41.9 8.0 37.0Q6.8 32.1 11.0 29.4Q15.2 26.7 16.3 22.1Q17.5 17.5 21.5 15.4Q25.6 13.4 29.2 10.9Q32.8 8.4 37.2 8.0Q41.6 7.5 45.8 6.1Q50.0 4.6 54.1 6.5Q58.3 8.3 63.2 7.2Q68.2 6.1 70.6 10.8Q73.1 15.5 78.1 16.2Q83.1 16.9 84.0 21.8Q84.8 26.7 88.7 29.6Q92.5 32.4 92.8 36.9Q93.2 41.4 94.6 45.7Z"/>` +
      `<circle cx="50" cy="50" r="33" fill="#7a2217"/>` +
      `<path d="M18 58A33 33 0 0 0 82 58" fill="none" stroke="#b0503c" stroke-width="1.6"/>` +
      `<path d="M18 42A33 33 0 0 1 82 42" fill="none" stroke="#54150d" stroke-width="1.8"/>` +
      `<path fill="#a8412f" stroke="#54150d" stroke-width="0.8" d="M50 22 54 43 66 34 57 46 78 50 57 54 66 66 54 57 50 78 46 57 34 66 43 54 22 50 43 46 34 34 46 43z"/>`,
    { viewBox: "0 0 100 100" }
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

/** A pursuit's emblem, falling back to the compass rose for one without its own. */
export function pursuitIconName(pursuitId: string): string {
  const name = `pursuit_${pursuitId}`;
  return ICONS[name] ? name : "compass_rose";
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
