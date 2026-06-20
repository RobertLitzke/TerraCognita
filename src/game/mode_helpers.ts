import { GameMode } from "./game_mode";

/**
 * The common `isCorrect`: a guess is right when its feature id matches the
 * target's. Every mode so far answers by identity, so they share this.
 */
export const matchesById: GameMode["isCorrect"] = (target, guessed) =>
  guessed.properties.id === target.properties.id;

/** "point" / "points" for a score, for feedback strings. */
export const pointsWord = (points: number): string =>
  points === 1 ? "point" : "points";
