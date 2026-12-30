import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { UrlParamManager } from "../src/core/url_params";
import { loadBestShare } from "../src/game/conquest_engine";
import { buildShareUrl, loadSettings, readSharedSettings, saveSettings, topScoreKey } from "../src/settings_store";
import type { StoredSettings } from "../src/ui/settings_screen";

const store = new Map<string, string>();
(globalThis as { window?: unknown }).window = Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  },
  location: { origin: "http://localhost", pathname: "/", search: "" },
});

const SETUP: StoredSettings = {
  dataset: "world",
  pursuit: "borders",
  mode: "borders",
  challenges: [{ id: "against-the-clock", param: 12 }],
  includeTerritories: false,
  durationMin: 10,
  rounds: 25,
  showTimer: false,
};

describe("best marks", () => {
  beforeEach(() => store.clear());

  it("keeps a cut-short game apart from the full one, whose old key is unchanged", () => {
    assert.equal(topScoreKey({ ...SETUP, rounds: undefined }), "borders:borders:world:t0");
    assert.equal(topScoreKey(SETUP), "borders:borders:world:t0:n25");
  });

  it("holds a conquest mark saved before glasses were told apart to the longest glass", () => {
    store.set("terracognita.conquest.best.countries:world", "0.6");
    const key = { modeId: "countries", datasetId: "world" };
    assert.equal(loadBestShare({ ...key, durationMs: 5 * 60_000 }), 0);
    assert.equal(loadBestShare({ ...key, durationMs: 20 * 60_000 }), 0.6);
  });
});

describe("saved and shared settings", () => {
  it("survive a round trip through storage", () => {
    saveSettings(SETUP);
    assert.deepEqual(loadSettings(), { ...SETUP, plantCountryFlag: undefined });
  });

  it("carry the length in a link, but not the sender's clock preference", () => {
    const search = new URL(buildShareUrl(SETUP)).search;
    const shared = readSharedSettings(new UrlParamManager(search));
    assert.equal(shared?.rounds, 25);
    assert.deepEqual(shared?.challenges, SETUP.challenges);
    assert.equal(shared?.showTimer, undefined);
  });
});
