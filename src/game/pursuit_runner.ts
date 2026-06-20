import type { Dataset, Manifest } from "../core/geography";
import type { SessionSummary } from "./game_engine";
import type { PursuitKind } from "./pursuit";
import type { SettingsSelection } from "../ui/settings_screen";

/**
 * A mounted gameplay screen. Both the round-based and conquest screens expose
 * `destroy()`; the App holds the active one and disposes it on navigation.
 */
export interface MountedScreen {
  destroy(): void;
}

/** Which config column the settings screen shows for a pursuit kind. */
export type SettingsSection = "trials" | "duration";

/**
 * Everything a runner needs to stand up its screen for one selection. The App
 * loads the primary dataset (common to every kind) and supplies the navigation
 * callbacks; the runner loads any extra datasets (backdrops) its kind needs.
 */
export interface RunnerContext {
  root: HTMLElement;
  manifest: Manifest;
  selection: SettingsSelection;
  /** The primary dataset, already loaded by the App. */
  dataset: Dataset;
  /** Show the results screen after a round pursuit finishes. */
  onResults: (summary: SessionSummary) => void;
  /** Replay the same selection (for pursuits that render their own end-card). */
  onReplay: () => void;
  /** Return to the settings menu. */
  onQuit: () => void;
}

/**
 * Binds a `PursuitKind` to the engine/screen that runs it and the config the
 * settings screen shows for it. This is the seam that makes a wholly new kind of
 * pursuit pluggable: write its engine + screen, wrap them in a runner, and
 * register it — the App and settings screen dispatch through the registry rather
 * than branching on the kind by hand.
 */
export interface PursuitRunner {
  /** The pursuit kind this runner handles (matches `Pursuit.kind`). */
  readonly kind: PursuitKind;
  /** Which settings-screen config section this kind needs. */
  readonly settingsSection: SettingsSection;
  /** Loads any extra datasets, mounts the screen, and returns it for disposal. */
  launch(ctx: RunnerContext): Promise<MountedScreen>;
}
