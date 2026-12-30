import { loadDataset, loadManifest } from "./core/dataset_loader";
import { Manifest } from "./core/geography";
import {
  earnedMedals,
  getChallenge,
  listChallenges,
  registerChallenge,
} from "./game/challenge_registry";
import { AGAINST_THE_CLOCK } from "./game/challenges/against_the_clock";
import { NAMED_BANNERS } from "./game/challenges/named_banners";
import { SUDDEN_DEATH } from "./game/challenges/sudden_death";
import { TRACKLESS_WILDS } from "./game/challenges/trackless_wilds";
import { SessionSummary } from "./game/game_engine";
import { BORDERS_MODE } from "./game/modes/borders_mode";
import { CAPITALS_PURSUIT } from "./game/modes/capitals_modes";
import { FLAGS_PURSUIT } from "./game/modes/flags_modes";
import { NAME_REGION_MODE } from "./game/modes/name_region_mode";
import { NATURAL_PURSUIT } from "./game/modes/natural_modes";
import { POPULATION_PURSUIT } from "./game/modes/population_modes";
import { listPursuits, registerPursuit } from "./game/pursuit_registry";
import { getRunner, registerRunner } from "./game/runner_registry";
import { CONQUEST_RUNNER } from "./game/runners/conquest_runner";
import { ROUNDS_RUNNER } from "./game/runners/rounds_runner";
import { ResultsScreen, TrialResult } from "./ui/results_screen";
import { SettingsScreen, SettingsSelection, StoredSettings } from "./ui/settings_screen";
import { UrlParamManager } from "./core/url_params";
import {
  buildShareUrl,
  loadSettings,
  loadTopScore,
  readSharedSettings,
  saveSettings,
  saveTopScore,
  toStored,
  topScoreKey,
} from "./settings_store";
import { loadBestShare } from "./game/conquest_engine";

// Register the pursuits (with their variants), the challenges, and the runners
// that bind each pursuit kind to its engine/screen. New ones slot in here.
registerPursuit({
  id: "borders",
  title: "Borders",
  variants: [BORDERS_MODE, NAME_REGION_MODE],
});
registerPursuit(FLAGS_PURSUIT);
registerPursuit(CAPITALS_PURSUIT);
registerPursuit(POPULATION_PURSUIT);
registerPursuit(NATURAL_PURSUIT);
registerChallenge(SUDDEN_DEATH);
registerChallenge(AGAINST_THE_CLOCK);
registerChallenge(TRACKLESS_WILDS);
registerChallenge(NAMED_BANNERS);
registerRunner(ROUNDS_RUNNER);
registerRunner(CONQUEST_RUNNER);

/**
 * Top-level screen router. Loads the manifest once, then swaps between the
 * settings, game, and results screens.
 */
export class App {
  private manifest: Manifest | null = null;
  /** The screen currently mounted (round game or conquest); both expose destroy(). */
  private currentScreen: { destroy(): void } | null = null;
  private lastSelection: SettingsSelection | null = null;
  /** The full run a practice run branched off, for "Play the full expedition". */
  private fullSelection: SettingsSelection | null = null;
  /** Settings to pre-select on the menu: a shared URL, then the last-used save. */
  private seed: StoredSettings | null = null;

  constructor(private readonly root: HTMLElement) {}

  async start(): Promise<void> {
    this.renderLoading();
    try {
      this.manifest = await loadManifest();
    } catch (err) {
      this.renderError(err);
      return;
    }
    // A shared link wins over the last-used save; either pre-fills the menu only.
    this.seed = readSharedSettings(new UrlParamManager()) ?? loadSettings();
    this.showSettings();
  }

  private showSettings(): void {
    this.disposeGame();
    if (!this.manifest) return;
    new SettingsScreen(
      this.root,
      this.manifest,
      listPursuits(),
      listChallenges(),
      (sel) => this.startGame(sel),
      this.seed ?? undefined,
      (sel) => buildShareUrl(toStored(sel)),
      bestMark
    ).render();
  }

  private async startGame(selection: SettingsSelection): Promise<void> {
    this.lastSelection = selection;
    // Remember this as the menu's seed and the last-used save (Depart/Change
    // region both return through showSettings, which reads it back).
    // A practice run is a detour from that setup, so it leaves both alone.
    if (!selection.onlyIds) {
      this.seed = toStored(selection);
      saveSettings(this.seed);
      forgetSharedLink();
    }
    this.renderLoading();
    // Stop the outgoing game's timers now; the runner mounts the next screen.
    this.disposeGame();
    if (!this.manifest) return;

    // Dispatch by pursuit kind: the runner loads any extra datasets (backdrops)
    // and mounts the matching engine/screen. New kinds register their own runner
    // rather than adding a branch here (kind defaults to "rounds").
    const runner = getRunner(selection.pursuit.kind ?? "rounds");
    if (!runner) {
      this.renderError(new Error(`No runner for pursuit "${selection.pursuit.id}"`));
      return;
    }

    try {
      const dataset = await loadDataset(selection.dataset);
      this.currentScreen = await runner.launch({
        root: this.root,
        manifest: this.manifest,
        selection,
        dataset,
        onResults: (summary) => this.showResults(summary),
        onReplay: () => this.startGame(selection),
        onQuit: () => this.showSettings(),
      });
    } catch (err) {
      this.renderError(err);
    }
  }

  private showResults(summary: SessionSummary): void {
    this.disposeGame();
    const medals = this.lastSelection
      ? earnedMedals(this.lastSelection.challenges, summary)
      : [];
    const trials: TrialResult[] = [];
    for (const { id } of this.lastSelection?.challenges ?? []) {
      const challenge = getChallenge(id);
      // Medal-less aids (Named Banners) aren't trials — don't list them as unmet.
      if (challenge?.medal) {
        trials.push({ id: challenge.id, title: challenge.title, earned: challenge.earned(summary) });
      }
    }
    // Track the best score for this region + permutation (territories included,
    // trials ignored): beat the prior mark and it's saved as the new record.
    // A practice run asks only a few places, so it neither sets nor shows a mark.
    const selection = this.lastSelection;
    if (!selection) return;
    let best: { score: number; isNew: boolean } | null = null;
    if (!selection.onlyIds) {
      const key = topScoreKey(toStored(selection));
      const prior = loadTopScore(key);
      const isNew = summary.score > prior;
      if (isNew) saveTopScore(key, summary.score);
      best = { score: Math.max(prior, summary.score), isNew };
      this.fullSelection = selection;
    }
    new ResultsScreen(this.root, {
      summary,
      medals,
      trials,
      best,
      onPlayAgain: () => this.startGame(this.fullSelection ?? selection),
      onChangeRegion: () => this.showSettings(),
      // Trials are lifted for practice: Sudden Death would cut the lesson short.
      onPractise: (ids) => this.startGame({ ...selection, challenges: [], onlyIds: ids }),
    }).render();
  }

  private disposeGame(): void {
    this.currentScreen?.destroy();
    this.currentScreen = null;
  }

  private renderLoading(): void {
    this.root.innerHTML =
      `<main class="screen screen--center"><p class="loading">Charting the map…</p></main>`;
  }

  private renderError(err: unknown): void {
    const msg = err instanceof Error ? err.message : String(err);
    this.root.innerHTML =
      `<main class="screen screen--center"><div class="error plate">` +
      `<h1>Lost at sea</h1><p class="error__msg"></p>` +
      (window.location.protocol === "file:"
        ? `<p class="error__hint">Data loads over HTTP — serve the folder ` +
          `(<code>npm start</code>), not via <code>file://</code>.</p>`
        : "") +
      `<button class="btn btn--primary" type="button">Try again</button>` +
      `</div></main>`;
    this.root.querySelector(".error__msg")!.textContent = msg;
    this.root.querySelector("button")!.addEventListener("click", () => {
      // With the catalogue in hand the menu still works; without it, start over.
      if (this.manifest) this.showSettings();
      else void this.start();
    });
  }
}

/** The best mark on record for a setup, worded for the region list; null when there's none. */
function bestMark(selection: SettingsSelection): string | null {
  if (selection.pursuit.kind === "conquest") {
    const share = loadBestShare({
      modeId: selection.mode.id,
      datasetId: selection.dataset.id,
      durationMs: selection.durationMs,
    });
    return share > 0 ? `best ${(share * 100).toFixed(1)}%` : null;
  }
  const score = loadTopScore(topScoreKey(toStored(selection)));
  return score > 0 ? `best ${score}` : null;
}

/**
 * Drops a shared link's query from the address once a game begins. Left there, it
 * would override the last-used setup on every later reload.
 */
function forgetSharedLink(): void {
  if (!window.location.search) return;
  try {
    window.history.replaceState(null, "", window.location.pathname);
  } catch {
    // Some browsers refuse this on file:// pages; the link just stays.
  }
}
