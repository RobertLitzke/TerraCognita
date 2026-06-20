import { loadDataset } from "../../core/dataset_loader";
import { Dataset, DatasetMeta, Manifest } from "../../core/geography";

/**
 * Loads the whole-world borders set, reframed to a selection's scope, to draw as
 * an inert backdrop beneath features that carry no polygons of their own — the
 * Cities conquest and the Natural Features pursuit both orient over it. Clones
 * the manifest's "world" entry, swapping its id and copying the subject's focus
 * and rotation so the borders frame to the same region. Returns null when the
 * manifest carries no "world" set to clone.
 */
export async function loadWorldBackdrop(
  manifest: Manifest,
  base: DatasetMeta,
  id: string
): Promise<Dataset | null> {
  const worldMeta = manifest.datasets.find((d) => d.id === "world");
  if (!worldMeta) return null;
  const meta: DatasetMeta = { ...worldMeta, id, focus: base.focus, rotate: base.rotate };
  return loadDataset(meta);
}
