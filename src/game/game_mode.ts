import { PlaceFeature } from "../core/geography";
import { PursuitVariant } from "./pursuit";

/**
 * A pluggable quiz mode. The engine owns rounds, scoring, and the map; a mode
 * only decides how a prompt reads and whether a guess is right, plus the flavor
 * text shown after each guess. New modes = implement this + register it.
 */
export interface GameMode extends PursuitVariant {
  /**
   * How the player answers. `"map"` (the default) means clicking a region;
   * `"name"` means picking the answer's name from a dropdown of the region's
   * places. The engine accepts a guess by id either way.
   */
  readonly answer?: "map" | "name";

  /**
   * When true, the engine highlights the target region on the map each round
   * (the answer is the lit land, not a named place). Used by "Name the Land".
   */
  readonly highlightTarget?: boolean;

  /**
   * How the prompt reads. `"text"` (the default) shows {@link prompt}'s string in
   * the banner; `"flag"` shows the target's national flag instead (the country
   * name is hidden unless an aid like the Named Banners peril reveals it). A flag
   * mode still implements `prompt`, whose string feeds the hidden name, feedback,
   * and accessibility. The runner lazily loads the flag set when this is `"flag"`.
   */
  readonly promptKind?: "text" | "flag";

  /**
   * The banner's small-caps lead-in ("Plant your flag upon"). Omitted ⇒ the
   * stock line for the mode's answer and prompt kind.
   */
  readonly eyebrow?: string;

  /**
   * Whether a name-answer mode also spells {@link prompt} out in the banner,
   * above the name field. Name the Land leaves it off — the lit land is the
   * whole question; Name the Capital turns it on, to say whose seat is asked for.
   */
  readonly showPrompt?: boolean;

  /** Placeholder for a name-answer mode's field. Omitted ⇒ "Type a country's name…". */
  readonly answerPlaceholder?: string;

  /** Why a place {@link playable} turns away is out of play — its hover note. */
  readonly unplayableReason?: string;

  /**
   * What a name-answer mode lists in its roll for a place: the name to pick, and
   * any alternates that should also surface it. Omitted ⇒ the place's own name
   * and aliases. Places that share a listed name collapse into one entry, so a
   * mode listing something other than the place itself (its capital) must judge
   * {@link isCorrect} by that same name rather than by id.
   */
  answerName?(feature: PlaceFeature): { name: string; alts?: string[] };

  /**
   * Whether a place can be quizzed in this mode at all. Those that can't are
   * left out of the rounds and drawn greyed, with {@link unplayableReason} on
   * hover. Omitted ⇒ every place plays.
   */
  playable?(feature: PlaceFeature): boolean;

  /**
   * A spot worth marking once the target is retired — starred on the map beside
   * the planted flag (the capital itself, in the Capitals pursuit). Omitted, or
   * null for a given target ⇒ nothing extra is drawn.
   */
  landmark?(target: PlaceFeature): { name: string; at: [number, number] } | null;

  /** The instruction shown for the current target (plain text). */
  prompt(target: PlaceFeature): string;

  /** True when the clicked feature is the correct answer for the target. */
  isCorrect(target: PlaceFeature, guessed: PlaceFeature): boolean;

  /** Flavor text after a correct guess. */
  correctFeedback(target: PlaceFeature, points: number): string;

  /** Flavor text after a wrong guess (names what was clicked). */
  wrongFeedback(target: PlaceFeature, guessed: PlaceFeature): string;

  /** Flavor text when the answer is revealed after the final miss. */
  revealFeedback(target: PlaceFeature): string;
}
