import { GameMode } from "./game_mode";

/**
 * The common `isCorrect`: a guess is right when its feature id matches the
 * target's. Most modes answer by identity, so they share this; the Capitals
 * modes answer by capital name instead (two realms can share a seat).
 */
export const matchesById: GameMode["isCorrect"] = (target, guessed) =>
  guessed.properties.id === target.properties.id;

/** "point" / "points" for a score, for feedback strings. */
export const pointsWord = (points: number): string =>
  points === 1 ? "point" : "points";
