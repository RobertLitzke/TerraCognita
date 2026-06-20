import { ConquestScreen } from "../../ui/conquest_screen";
import { asConquestMode } from "../modes/population_modes";
import { MountedScreen, PursuitRunner, RunnerContext } from "../pursuit_runner";
import { loadWorldBackdrop } from "./world_backdrop";

/**
 * The timed "conquest" loop: one countdown, free-typed claims, the running
 * glass. Countries play on their own polygons; Cities play over a world backdrop
 * framed to the same scope (city locations stay hidden until claimed). The
 * screen renders its own closing card, so it replays in place rather than
 * handing off to a results screen.
 */
export const CONQUEST_RUNNER: PursuitRunner = {
  kind: "conquest",
  settingsSection: "duration",

  async launch(ctx: RunnerContext): Promise<MountedScreen> {
    const { selection, dataset, manifest, root } = ctx;
    const mode = asConquestMode(selection.mode);

    const backdrop =
      mode.target === "city"
        ? await loadWorldBackdrop(manifest, selection.dataset, "world-backdrop")
        : null;

    const screen = new ConquestScreen(
      root,
      mode,
      dataset,
      backdrop,
      selection.durationMs,
      ctx.onReplay,
      ctx.onQuit
    );
    screen.start();
    return screen;
  },
};
