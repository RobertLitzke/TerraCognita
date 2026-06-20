import { GameMode } from "./game_mode";
import { Registry } from "./registry";

const registry = new Registry<GameMode>();

/** Registers a quiz mode by its id. */
export function registerMode(mode: GameMode): void {
  registry.register(mode);
}

/** Looks up a registered mode. */
export function getMode(id: string): GameMode | undefined {
  return registry.get(id);
}

/** All registered modes, in registration order. */
export function listModes(): GameMode[] {
  return registry.list();
}
