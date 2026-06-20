import { NATURAL_MOUNTAINS_KEY, NATURAL_WATER_KEY } from "../../core/geography";
import { GameMode } from "../game_mode";
import { matchesById, pointsWord } from "../mode_helpers";
import { Pursuit } from "../pursuit";

/**
 * Summit the Peak: a mountain is named and the player clicks its marker. A
 * Plant-the-Flag for points rather than polygons — the targets are summits
 * scattered over a borders backdrop, found by clicking the right cairn.
 */
export const MOUNTAINS_MODE: GameMode = {
  id: "mountains",
  title: "Mountains",
  blurb: "A summit is named; find it among the peaks.",
  regionKey: NATURAL_MOUNTAINS_KEY,

  prompt: (target) => target.properties.name,

  isCorrect: matchesById,

  correctFeedback: (target, points) =>
    `${target.properties.name} — summited for ${points} ${pointsWord(points)}.`,

  wrongFeedback: (_target, guessed) =>
    `That peak was ${guessed.properties.name} — not the one. Look again.`,

  revealFeedback: (target) => `Here rises ${target.properties.name}.`,
};

/**
 * Trace the Waters: a river, lake, or gulf is named and the player clicks the
 * matching feature — a polyline (rivers) or polygon (lakes, bays) drawn over the
 * national borders.
 */
export const WATER_MODE: GameMode = {
  id: "water",
  title: "Water Bodies",
  blurb: "A river, lake, or gulf is named; find it on the map.",
  regionKey: NATURAL_WATER_KEY,

  prompt: (target) => target.properties.name,

  isCorrect: matchesById,

  correctFeedback: (target, points) =>
    `${target.properties.name} — charted for ${points} ${pointsWord(points)}.`,

  wrongFeedback: (_target, guessed) =>
    `That was ${guessed.properties.name} — not the one. Look again.`,

  revealFeedback: (target) => `Here lie the waters of ${target.properties.name}.`,
};

/**
 * The Natural Features pursuit: find the named summit, river, lake, or gulf on a
 * map of national borders. A round-based (Plant-the-Flag-style) pursuit; the two
 * variants differ only in what's quizzed.
 */
export const NATURAL_PURSUIT: Pursuit = {
  id: "natural",
  title: "Natural Features",
  variants: [MOUNTAINS_MODE, WATER_MODE],
};
