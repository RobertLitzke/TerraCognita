import {
  Challenge,
  DEFAULT_GAME_RULES,
  GameRules,
  Medal,
  SelectedChallenge,
} from "./challenge";
import { SessionSummary } from "./game_engine";
import { Registry } from "./registry";

const registry = new Registry<Challenge>();

/** Registers a challenge by its id. */
export function registerChallenge(challenge: Challenge): void {
  registry.register(challenge);
}

/** Looks up a registered challenge. */
export function getChallenge(id: string): Challenge | undefined {
  return registry.get(id);
}

/** All registered challenges, in registration order. */
export function listChallenges(): Challenge[] {
  return registry.list();
}

/** Folds every selected challenge's effect over the default rules. */
export function applyChallenges(selected: SelectedChallenge[]): GameRules {
  let rules: GameRules = { ...DEFAULT_GAME_RULES };
  for (const { id, param } of selected) {
    const challenge = registry.get(id);
    if (challenge) rules = challenge.applyRules(rules, param);
  }
  return rules;
}

/** The medals earned for a finished session, in the order the challenges were chosen. */
export function earnedMedals(
  selected: SelectedChallenge[],
  summary: SessionSummary
): Medal[] {
  const medals: Medal[] = [];
  for (const { id } of selected) {
    const challenge = registry.get(id);
    if (challenge?.medal && challenge.earned(summary)) medals.push(challenge.medal);
  }
  return medals;
}
