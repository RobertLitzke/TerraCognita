import { Dataset, DatasetMeta, Manifest, PlaceCollection } from "./geography";

/** Root (relative to index.html) where committed data lives. */
const DATA_ROOT = "data";

/** Loads the dataset catalogue that drives the settings menu. */
export async function loadManifest(): Promise<Manifest> {
  const res = await fetch(`${DATA_ROOT}/manifest.json`);
  if (!res.ok) {
    throw new Error(`Failed to load manifest (HTTP ${res.status})`);
  }
  return (await res.json()) as Manifest;
}

/** Loads the geometry for a single dataset described by a manifest entry. */
export async function loadDataset(meta: DatasetMeta): Promise<Dataset> {
  const res = await fetch(`${DATA_ROOT}/${meta.file}`);
  if (!res.ok) {
    throw new Error(`Failed to load dataset "${meta.id}" (HTTP ${res.status})`);
  }
  const collection = (await res.json()) as PlaceCollection;
  return { meta, collection };
}
