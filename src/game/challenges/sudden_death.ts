import { Challenge } from "../challenge";

/**
 * Sudden Death: one misclick anywhere in the expedition is forgiven; the second
 * ends it on the spot. The medal is earned by reaching the final land alive.
 */
export const SUDDEN_DEATH: Challenge = {
  id: "sudden-death",
  title: "Sudden Death",
  blurb: "One false step is forgiven; the second ends the expedition.",
  medal: {
    icon: "✦",
    name: "The Steady Hand",
    flavor: "Endured Sudden Death to the final land.",
  },

  applyRules: (rules) => ({ ...rules, misclickBudget: 1 }),

  earned: (summary) => !summary.endedEarly,

  perilStatus: ({ misclicks, misclickBudget }) => {
    const remaining = Math.max(0, (misclickBudget ?? 1) - misclicks);
    if (remaining === 0) return "the next misstep ends it";
    if (remaining === 1) return "one misstep remains";
    return `${remaining} missteps remain`;
  },
};
