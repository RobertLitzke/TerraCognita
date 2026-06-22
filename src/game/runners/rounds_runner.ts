import { isNaturalDataset } from "../../core/geography";
import { FlagSet, loadFlags } from "../../core/dataset_loader";
import { GameScreen } from "../../ui/game_screen";
import { Challenge } from "../challenge";
import { applyChallenges, getChallenge } from "../challenge_registry";
import { GameMode } from "../game_mode";
import { MountedScreen, PursuitRunner, RunnerContext } from "../pursuit_runner";
import { loadWorldBackdrop } from "./world_backdrop";

/**
 * The classic round-based loop: every region is a round, scored per attempt,
 * with optional perils. Natural Features (peaks/waters) carry no borders of
 * their own, so they play over a world backdrop framed to the same scope.
 */
export const ROUNDS_RUNNER: PursuitRunner = {
  kind: "rounds",
  settingsSection: "trials",

  async launch(ctx: RunnerContext): Promise<MountedScreen> {
    const { selection, dataset, manifest, root } = ctx;
    const mode = selection.mode as GameMode;

    const backdrop = isNaturalDataset(selection.dataset)
      ? await loadWorldBackdrop(manifest, selection.dataset, "natural-backdrop")
      : null;

    // A flag-prompt mode needs the national flag set; load it lazily here, only
    // when such a pursuit is actually entered (it's memoised across replays).
    const flags: FlagSet | null = mode.promptKind === "flag" ? await loadFlags() : null;

    // The perils panel needs the chosen challenges in selection order; drop any
    // that no longer resolve (a retired trial in an old save or share link).
    const perils = selection.challenges
      .map(({ id }) => getChallenge(id))
      .filter((c): c is Challenge => c !== undefined);

    const screen = new GameScreen(
      root,
      dataset,
      mode,
      {
        showTimer: selection.showTimer,
        includeTerritories: selection.includeTerritories,
        rules: applyChallenges(selection.challenges),
      },
      perils,
      ctx.onResults,
      ctx.onQuit,
      backdrop,
      flags
    );
    screen.start();
    return screen;
  },
};
