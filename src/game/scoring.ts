/**
 * Borders scoring: a correct guess is worth 3 on the first attempt, 2 on the
 * second, 1 on the third. After the third miss the answer is revealed for 0.
 */
export const POINTS_PER_ATTEMPT = [3, 2, 1] as const;

export const MAX_ATTEMPTS = POINTS_PER_ATTEMPT.length;
export const MAX_POINTS_PER_ITEM = POINTS_PER_ATTEMPT[0];

/** Points for a correct guess at a zero-based attempt index (0 once exhausted). */
export function pointsForAttempt(attemptIndex: number): number {
  return POINTS_PER_ATTEMPT[attemptIndex] ?? 0;
}
