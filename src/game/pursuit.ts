/**
 * The fields every pursuit variant shares — enough for the settings screen to
 * render its chip. `GameMode` (round-based) and `ConquestMode` (timed) both
 * extend this; the pursuit's `kind` tells the app which engine/screen to run.
 */
export interface PursuitVariant {
  readonly id: string;
  readonly title: string;
  /** A one-line description, shown beneath the title on the variant chip. */
  readonly blurb?: string;
  /**
   * Which dataset family this variant plays — a `DatasetMeta.pursuits` key
   * (`"borders"`, `"population:country"`, `"population:city"`). Drives the region
   * list shown for the variant. Omitted ⇒ `"borders"`.
   */
  readonly regionKey?: string;
}

/** Which loop a pursuit runs: classic rounds, or the timed conquest. */
export type PursuitKind = "rounds" | "conquest";

/**
 * A pursuit groups one or more variant modes under a single banner — the chip
 * shown in the "Pursuit" row. Selecting a pursuit reveals its variants; the
 * first variant is the default. New pursuits (e.g. a Flags game) = register one.
 */
export interface Pursuit {
  readonly id: string;
  readonly title: string;
  /** Defaults to "rounds" when omitted (every legacy pursuit). */
  readonly kind?: PursuitKind;
  readonly variants: PursuitVariant[];
}
