import { Pursuit } from "./pursuit";
import { Registry } from "./registry";

const registry = new Registry<Pursuit>();

/** Registers a pursuit by its id. */
export function registerPursuit(pursuit: Pursuit): void {
  registry.register(pursuit);
}

/** Looks up a registered pursuit. */
export function getPursuit(id: string): Pursuit | undefined {
  return registry.get(id);
}

/** All registered pursuits, in registration order. */
export function listPursuits(): Pursuit[] {
  return registry.list();
}
