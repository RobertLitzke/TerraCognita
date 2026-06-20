import { Challenge } from "../challenge";

/**
 * Trackless Wilds: solved lands leave no mark — neither planted flag nor tint —
 * so the player must chart from memory. The medal is earned by finishing.
 */
export const TRACKLESS_WILDS: Challenge = {
  id: "trackless-wilds",
  title: "Trackless Wilds",
  blurb: "No flags planted, no lands marked — chart from memory.",
  medal: {
    icon: "✦",
    name: "The Unaided Eye",
    flavor: "Charted the Trackless Wilds with no trail to follow.",
  },

  applyRules: (rules) => ({ ...rules, retainProgress: false }),

  earned: (summary) => !summary.endedEarly,

  perilStatus: () => "no trail is left behind",
};
