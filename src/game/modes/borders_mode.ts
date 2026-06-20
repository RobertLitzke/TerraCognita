import { GameMode } from "../game_mode";
import { matchesById, pointsWord } from "../mode_helpers";

/**
 * Plant the Flag: the player is shown a place name and must click its location.
 * The default variant of the Borders pursuit.
 */
export const BORDERS_MODE: GameMode = {
  id: "borders",
  title: "Plant the Flag",
  blurb: "A land is named; find it on the map.",

  prompt: (target) => target.properties.name,

  isCorrect: matchesById,

  correctFeedback: (target, points) =>
    `${target.properties.name} — found for ${points} ${pointsWord(points)}.`,

  wrongFeedback: (_target, guessed) =>
    `That was ${guessed.properties.name}, alas — not the one. Try again.`,

  revealFeedback: (target) => `Here lies ${target.properties.name}.`,
};
