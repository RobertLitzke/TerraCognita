import assert from "node:assert/strict";
import { beforeEach, describe, it, mock } from "node:test";
import { AdminLevel, Dataset, PlaceFeature, WORLD } from "../src/core/geography";
import type { MapRenderer } from "../src/core/map_renderer";
import { DEFAULT_GAME_RULES, GameRules } from "../src/game/challenge";
import {
  FeedbackKind,
  GameEngine,
  GameState,
  RoundSelection,
  SessionSummary,
} from "../src/game/game_engine";
import { BORDERS_MODE } from "../src/game/modes/borders_mode";
import { rankFor } from "../src/game/scoring";

// The engine reaches its timers through `window`; under Node that's the global object.
(globalThis as { window?: unknown }).window = globalThis;

const IDS = ["A", "B", "C", "D", "E"];

function dataset(): Dataset {
  const features = IDS.map(
    (id): PlaceFeature => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [0, 0] },
      properties: { id, name: id, adminLevel: AdminLevel.Country, hierarchy: [WORLD] },
    })
  );
  return {
    meta: {
      id: "test",
      title: "Test",
      file: "",
      adminLevel: AdminLevel.Country,
      projection: "naturalEarth1",
      count: features.length,
    },
    collection: { type: "FeatureCollection", features },
  };
}

/** Starts an engine over five lands, recording what it reports. */
function play(rounds: RoundSelection = {}, rules: Partial<GameRules> = {}) {
  const seen = {
    state: null as unknown as GameState,
    summary: null as SessionSummary | null,
    feedback: [] as FeedbackKind[],
  };
  const renderer = new Proxy({}, { get: () => () => undefined }) as unknown as MapRenderer;
  const engine = new GameEngine(
    dataset(),
    BORDERS_MODE,
    renderer,
    {
      onState: (s) => (seen.state = s),
      onFeedback: (_m, kind) => seen.feedback.push(kind),
      onTick: () => undefined,
      onFinish: (s) => (seen.summary = s),
    },
    { includeTerritories: false },
    { ...DEFAULT_GAME_RULES, ...rules },
    null,
    rounds
  );
  engine.start();
  const other = () => IDS.find((id) => id !== seen.state.promptId)!;
  return { engine, seen, other };
}

/** Long enough for any rest between rounds to pass. */
const rest = () => mock.timers.tick(3000);

describe("GameEngine", () => {
  beforeEach(() => {
    mock.timers.reset();
    mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  });

  it("cuts the game to the chosen number of rounds", () => {
    const { engine, seen } = play({ limit: 2 });
    assert.equal(seen.state.total, 2);
    engine.guess(seen.state.promptId);
    rest();
    engine.guess(seen.state.promptId);
    rest();
    assert.equal(seen.summary?.score, 6);
    assert.equal(seen.summary?.items.length, 2);
  });

  it("asks only the practised places, but still counts a wrong pick elsewhere", () => {
    const { engine, seen } = play({ onlyIds: ["C"] });
    assert.equal(seen.state.total, 1);
    assert.equal(seen.state.promptId, "C");
    engine.guess("A");
    assert.equal(seen.state.attempt, 1);
  });

  it("charges nothing for picking a land already charted", () => {
    const { engine, seen } = play();
    const first = seen.state.promptId;
    engine.guess(first);
    rest();
    engine.guess(first);
    assert.equal(seen.state.attempt, 0);
    assert.equal(seen.feedback.at(-1), "note");
  });

  it("does charge for it when no trail is kept", () => {
    const { engine, seen } = play({}, { retainProgress: false });
    const first = seen.state.promptId;
    engine.guess(first);
    rest();
    engine.guess(first);
    assert.equal(seen.state.attempt, 1);
  });

  it("concedes a round for no points", () => {
    const { engine, seen } = play({ limit: 1 });
    engine.concede();
    engine.concede(); // a second click while the answer rests does nothing
    rest();
    assert.equal(seen.summary?.items.length, 1);
    assert.equal(seen.summary?.items[0].solved, false);
    assert.equal(seen.summary?.score, 0);
  });

  it("counts a concession as a misstep under Sudden Death", () => {
    const { engine, seen } = play({}, { misclickBudget: 1 });
    engine.concede();
    rest();
    assert.equal(seen.state.seen, 2); // the first is forgiven
    engine.concede();
    rest();
    assert.equal(seen.summary?.endedEarly, true);
  });

  it("counts a concession as a run-out glass under Against the Clock", () => {
    const { engine, seen } = play({ limit: 1 }, { roundTimeLimitMs: 60_000 });
    engine.concede();
    rest();
    assert.equal(seen.summary?.timeouts, 1);
  });

  it("takes no guesses while paused, and holds the next round until resumed", () => {
    const { engine, seen, other } = play();
    assert.equal(engine.pause(), true);
    engine.guess(other());
    assert.equal(seen.state.attempt, 0);
    engine.resume();

    engine.guess(seen.state.promptId);
    engine.pause();
    rest();
    assert.equal(seen.state.seen, 1);
    engine.resume();
    rest();
    assert.equal(seen.state.seen, 2);
  });
});

describe("rankFor", () => {
  it("runs from the lowest standing to the highest", () => {
    assert.equal(rankFor(0, 30), "Stowaway");
    assert.equal(rankFor(24, 30), "Fellow of the Society");
    assert.equal(rankFor(30, 30), "Surveyor-General");
    assert.equal(rankFor(0, 0), "Stowaway");
  });
});
