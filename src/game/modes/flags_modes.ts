import { FLAGS_KEY } from "../../core/geography";
import { GameMode } from "../game_mode";
import { matchesById, pointsWord } from "../mode_helpers";
import { Pursuit } from "../pursuit";

/**
 * Plant the Flag: a nation's banner is raised in the prompt and the player
 * clicks the realm it belongs to. The mirror of the Borders pursuit — same
 * click-to-find loop and 3/2/1 scoring, but the cue is a flag rather than a
 * name. The country name stays hidden unless the Named Banners peril reveals it.
 *
 * `prompt` returns the realm's name even so: it feeds the hidden label, the
 * feedback lines, and the flag image's alt text. The flag itself is drawn by the
 * game screen from the lazily-loaded flag set, keyed by the target's id.
 */
export const FLAGS_MODE: GameMode = {
  id: "plant-the-flag",
  title: "Plant the Flag",
  blurb: "A banner is raised; plant it upon its realm.",
  regionKey: FLAGS_KEY,
  promptKind: "flag",

  prompt: (target) => target.properties.name,

  isCorrect: matchesById,

  correctFeedback: (target, points) =>
    `${target.properties.name} — its banner flies for ${points} ${pointsWord(points)}.`,

  wrongFeedback: (_target, guessed) =>
    `That realm is ${guessed.properties.name} — not this banner's. Try again.`,

  revealFeedback: (target) => `This banner belongs to ${target.properties.name}.`,
};

/**
 * Name the Banner: a nation's banner is raised and the player names the realm
 * it belongs to, choosing from a roll of every flagged realm in the region. Pure
 * flag recognition — nothing is lit on the map, which only fills in behind the
 * player as each realm is named. The name is the answer here, so it is never
 * shown (the Named Banners peril isn't offered under this variant).
 */
export const NAME_BANNER_MODE: GameMode = {
  id: "name-the-banner",
  title: "Name the Banner",
  blurb: "A banner is raised; name its realm from the roll.",
  regionKey: FLAGS_KEY,
  promptKind: "flag",
  answer: "name",
  eyebrow: "Whose banner is this?",

  prompt: (target) => target.properties.name,

  isCorrect: matchesById,

  correctFeedback: (target, points) =>
    `${target.properties.name} — its banner named for ${points} ${pointsWord(points)}.`,

  wrongFeedback: (_target, guessed) =>
    `${guessed.properties.name}? Nay — that realm flies another banner.`,

  revealFeedback: (target) => `This banner belongs to ${target.properties.name}.`,
};

/**
 * The Flags pursuit: a nation's banner is shown and the player says whose it
 * is — by planting it on the map, or by naming its realm. A round-based pursuit
 * played over national borders, so it shares the Borders region list (the whole
 * world and each continent — wherever every country carries a flag).
 */
export const FLAGS_PURSUIT: Pursuit = {
  id: "flags",
  title: "Flags",
  variants: [FLAGS_MODE, NAME_BANNER_MODE],
};
