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
