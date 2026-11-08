import { CAPITALS_KEY, PlaceFeature } from "../../core/geography";
import { GameMode } from "../game_mode";
import { normalize } from "../matching";
import { pointsWord } from "../mode_helpers";
import { Pursuit } from "../pursuit";

/** A realm's capital by name, or "" for the few (set aside) that keep none. */
const seat = (feature: PlaceFeature): string => feature.properties.capital?.name ?? "";

/**
 * The Capitals `isCorrect`: a guess is right when it names the target's capital,
 * whichever realm it was reached through. Identity alone won't do — two realms
 * can share a seat (Punjab and Haryana are both governed from Chandigarh;
 * Jamaica and Norfolk Island each have a Kingston), and "Chandigarh" must count
 * for either.
 */
const sameSeat: GameMode["isCorrect"] = (target, guessed) =>
  guessed.properties.id === target.properties.id ||
  (seat(guessed) !== "" && normalize(seat(guessed)) === normalize(seat(target)));

/** What both variants share: which realms play, and the star a solved one earns. */
const CAPITALS_COMMON = {
  regionKey: CAPITALS_KEY,

  playable: (feature: PlaceFeature) => feature.properties.capital !== undefined,
  unplayableReason: "keeps no capital in our atlas — set aside for this pursuit",

  landmark: (target: PlaceFeature) => {
    const capital = target.properties.capital;
    return capital ? { name: capital.name, at: capital.at } : null;
  },
};

/**
 * Find the Realm: a capital is named and the player clicks the realm it governs.
 * The same click-to-find loop and 3/2/1 scoring as Plant the Flag, with the
 * capital standing in for the realm's own name. The default variant.
 */
export const FIND_REALM_MODE: GameMode = {
  ...CAPITALS_COMMON,
  id: "find-the-realm",
  title: "Find the Realm",
  blurb: "A capital is named; find the realm it governs.",
  eyebrow: "Find the realm governed from",

  prompt: seat,

  isCorrect: sameSeat,

  correctFeedback: (target, points) =>
    `${seat(target)} — seat of ${target.properties.name}, found for ${points} ${pointsWord(points)}.`,

  // Naming the missed realm's own capital turns each slip into a lesson.
  wrongFeedback: (_target, guessed) =>
    `That was ${guessed.properties.name}, governed from ${seat(guessed)} — not the one. Try again.`,

  revealFeedback: (target) => `${seat(target)} is the seat of ${target.properties.name}.`,
};

/**
 * Name the Capital: a realm is lit and named, and the player names its capital
 * from a roll of every capital in the region. The reverse of Find the Realm —
 * the answer arrives by name, and the realm is shown rather than sought.
 */
export const NAME_CAPITAL_MODE: GameMode = {
  ...CAPITALS_COMMON,
  id: "name-the-capital",
  title: "Name the Capital",
  blurb: "A realm is lit and named; name its seat from the roll.",
  answer: "name",
  highlightTarget: true,
  showPrompt: true,
  eyebrow: "Name the capital of",
  answerPlaceholder: "Type a capital's name…",

  prompt: (target) => target.properties.name,

  answerName: (feature) => ({ name: seat(feature), alts: feature.properties.capital?.names }),

  isCorrect: sameSeat,

  correctFeedback: (target, points) =>
    `${seat(target)} — named for ${points} ${pointsWord(points)}.`,

  wrongFeedback: (_target, guessed) =>
    `${seat(guessed)}? That is the seat of ${guessed.properties.name}. Try again.`,

  revealFeedback: (target) => `${target.properties.name} is governed from ${seat(target)}.`,
};

/**
 * The Capitals pursuit: seats of government, asked in either direction. A
 * round-based pursuit played over every set whose places carry a capital — the
 * world and each continent, plus the sub-country sets with seats worth quizzing
 * (see scripts/capitals.mjs).
 */
export const CAPITALS_PURSUIT: Pursuit = {
  id: "capitals",
  title: "Capitals",
  variants: [FIND_REALM_MODE, NAME_CAPITAL_MODE],
};
