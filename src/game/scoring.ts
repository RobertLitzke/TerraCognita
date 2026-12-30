/**
 * Borders scoring: a correct guess is worth 3 on the first attempt, 2 on the
 * second, 1 on the third. After the third miss the answer is revealed for 0.
 */
export const POINTS_PER_ATTEMPT = [3, 2, 1] as const;

export const MAX_ATTEMPTS = POINTS_PER_ATTEMPT.length;
export const MAX_POINTS_PER_ITEM = POINTS_PER_ATTEMPT[0];

/** The standing a score earns, best first: the least share of the full marks for each. */
const RANKS: ReadonlyArray<{ floor: number; title: string }> = [
  { floor: 0.95, title: "Surveyor-General" },
  { floor: 0.8, title: "Fellow of the Society" },
  { floor: 0.6, title: "Cartographer" },
  { floor: 0.4, title: "Navigator" },
  { floor: 0.2, title: "Midshipman" },
];

/** The honorary title a finished expedition earns, from its score out of the most possible. */
export function rankFor(score: number, maxScore: number): string {
  const share = maxScore > 0 ? score / maxScore : 0;
  return RANKS.find((r) => share >= r.floor)?.title ?? "Stowaway";
}

/** Points for a correct guess at a zero-based attempt index (0 once exhausted). */
export function pointsForAttempt(attemptIndex: number): number {
  return POINTS_PER_ATTEMPT[attemptIndex] ?? 0;
}
