import { Challenge } from "../challenge";
import { formatClock } from "../timer";

const DEFAULT_SECONDS = 10;

/**
 * Against the Clock: each land must be found before its glass empties; let it
 * run out and the answer is revealed for nothing. The medal is earned by
 * finding every land in time (no timeouts).
 */
export const AGAINST_THE_CLOCK: Challenge = {
  id: "against-the-clock",
  title: "Against the Clock",
  blurb: "Each land must be found before the glass empties.",
  medal: {
    icon: "✦",
    name: "The Fleet Compass",
    flavor: "Found every land before the glass ran dry.",
  },
  param: { label: "sec / land", default: DEFAULT_SECONDS, min: 3, max: 60 },

  applyRules: (rules, param) => ({
    ...rules,
    roundTimeLimitMs: Math.max(1, param ?? DEFAULT_SECONDS) * 1000,
  }),

  earned: (summary) => !summary.endedEarly && summary.timeouts === 0,

  perilStatus: ({ roundRemainingMs }) =>
    roundRemainingMs === null
      ? "the glass is poised"
      : `the glass runs — ${formatClock(roundRemainingMs)}`,
};
