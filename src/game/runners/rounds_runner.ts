import { AdminLevel, isNaturalDataset } from "../../core/geography";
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
 * their own, so they play over a world backdrop framed to the same scope. States
 * and provinces get the same world, drawn faintly around their country.
 */
export const ROUNDS_RUNNER: PursuitRunner = {
  kind: "rounds",
  settingsSection: "trials",

  async launch(ctx: RunnerContext): Promise<MountedScreen> {
    const { selection, dataset, manifest, root } = ctx;
    const mode = selection.mode as GameMode;

    const needsWorld =
      isNaturalDataset(selection.dataset) ||
      selection.dataset.adminLevel === AdminLevel.SubCountry;
    const backdrop = needsWorld
      ? await loadWorldBackdrop(manifest, selection.dataset, "world-backdrop")
      : null;

    // Whether to fly real national flags on solved realms. The "plant country
    // flags" deeper setting governs it (defaulting on for the Flags pursuit, off
    // elsewhere), but it only applies to country sets — the flag file is keyed
    // by realm id, so it matches nothing on a city/peak/sub-country map.
    const isCountrySet = selection.dataset.adminLevel === AdminLevel.Country;
    const plantCountryFlags =
      isCountrySet && (selection.plantCountryFlag ?? mode.promptKind === "flag");

    // The flag set backs both a flag-prompt mode and planted country flags; load
    // it lazily here, only when one of them needs it (memoised across replays).
    const flags: FlagSet | null =
      mode.promptKind === "flag" || plantCountryFlags ? await loadFlags() : null;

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
        plantCountryFlags,
        rounds: { limit: selection.rounds, onlyIds: selection.onlyIds },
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
