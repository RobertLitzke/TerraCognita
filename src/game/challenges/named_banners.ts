import { Challenge } from "../challenge";

/**
 * Named Banners: a kindness rather than a trial. Under the Flags pursuit it
 * inscribes each realm's name beneath its banner, turning a blind recognition
 * test into a gentler one. It grants no medal — easing play earns no honour —
 * and is offered only where a flag stands in for the name and the answer is
 * given on the map (naming the realm in Name the Banner would answer the round).
 */
export const NAMED_BANNERS: Challenge = {
  id: "named-banners",
  title: "Named Banners",
  blurb: "Each banner is inscribed with its realm's name — a kindness for the unsure.",
  pursuits: ["flags"],
  variants: ["plant-the-flag"],

  applyRules: (rules) => ({ ...rules, revealName: true }),

  earned: () => false,

  perilStatus: () => "the realm is named beneath its banner",
};
