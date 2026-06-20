import { loadDataset, loadManifest } from "./core/dataset_loader";
import { MapRenderer } from "./core/map_renderer";

(async () => {
  const manifest = await loadManifest();
  const id = new URLSearchParams(location.search).get("d") || "europe";
  const meta = manifest.datasets.find((d) => d.id === id);
  if (!meta) {
    document.body.textContent = "no dataset " + id;
    return;
  }
  const dataset = await loadDataset(meta);
  const wrap = document.getElementById("map")!;
  const r = new MapRenderer(wrap);
  r.render(dataset);
  (window as unknown as { __ready: boolean }).__ready = true;
})();
