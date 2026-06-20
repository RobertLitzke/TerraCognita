import { GameMode } from "../game_mode";
import { matchesById, pointsWord } from "../mode_helpers";

/**
 * Name the Land: a region's borders are lit and the player names it, choosing
 * from a dropdown of every place in the region. The reverse of Plant the Flag —
 * the answer arrives by name, not by click, and the target is shown on the map.
 */
export const NAME_REGION_MODE: GameMode = {
  id: "name-region",
  title: "Name the Land",
  blurb: "A land is lit; name it from the roll.",
  answer: "name",
  highlightTarget: true,

  prompt: () => "Name the highlighted land",

  isCorrect: matchesById,

  correctFeedback: (target, points) =>
    `${target.properties.name} — named for ${points} ${pointsWord(points)}.`,

  wrongFeedback: (_target, guessed) =>
    `${guessed.properties.name}? Nay — look again.`,

  revealFeedback: (target) => `That land was ${target.properties.name}.`,
};
