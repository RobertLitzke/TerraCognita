import type { PursuitKind } from "./pursuit";
import type { PursuitRunner } from "./pursuit_runner";

/**
 * Runners keyed by the pursuit kind they handle. Mirrors the mode/pursuit/
 * challenge registries, but keyed by kind rather than id (one runner per kind).
 * Holds only the interface, so importers (the settings screen) don't pull in the
 * engines/screens the concrete runners reference.
 */
const runners = new Map<PursuitKind, PursuitRunner>();

/** Registers the runner for a pursuit kind (re-registering replaces it). */
export function registerRunner(runner: PursuitRunner): void {
  runners.set(runner.kind, runner);
}

/** Looks up the runner for a pursuit kind. */
export function getRunner(kind: PursuitKind): PursuitRunner | undefined {
  return runners.get(kind);
}
