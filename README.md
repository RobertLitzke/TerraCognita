# Terra Cognita

A modular, browser-based geography quiz. The first mode is **Borders**: you're
shown a place name and must click its location on the map. More modes (flags,
capitals, …) are designed to plug in without reworking the engine or renderer.

Built with TypeScript + webpack, rendered as plain SVG, projected with
[`d3-geo`](https://github.com/d3/d3-geo). No UI framework; the only runtime
dependency is `d3-geo`. Geometry is public-domain
[Natural Earth](https://www.naturalearthdata.com/) data committed under `data/`.

## Launch the server (quick start)

```bash
npm install      # one time
npm start        # dev server with hot reload
```

Then open **http://localhost:4100**.

> The app loads its map data with `fetch()`, so it must be served over HTTP.
> Opening `index.html` directly via `file://` will fail (the browser blocks the
> data requests). Always use a server.

## Production build & local hosting

```bash
npm run build    # bundles src/ -> dist/bundle.js (minified)
```

This produces a small static site. To host it anywhere, serve the project root
with any static file server, for example:

```bash
npx serve .
# or: python -m http.server 8000
```

The files needed to host are: `index.html`, `dist/`, `style/`, and `data/`.
Include `LICENSE` and `THIRD_PARTY_NOTICES.txt` so the bundled-dependency notices
travel with the deployed copy.

## Single-file build (easy distribution)

```bash
npm run build:standalone   # -> dist/terracognita.html (one self-contained file)
```

This "compiles" the whole app — HTML, CSS, the JS bundle, and every map dataset —
into a single `dist/terracognita.html` (~4.7 MB). It embeds the data and shims
`fetch()` to serve it from the page, so there's **no server and no `file://`
restriction**: double-click the file, or hand it to someone, and it just opens.

Use this when you want to share or archive a frozen copy of the game. For an
actual website, prefer the multi-file `npm run build` above — it keeps the data
as separate, cacheable files instead of one large download.

## Regenerating the map data (optional)

The geometry and the `Country` enum are committed, so you don't need this to run
the app. To rebuild them from Natural Earth (requires internet):

```bash
npm run build:data
```

This writes `data/geometry/world.json`, `data/geometry/us-states.json`,
`data/manifest.json`, and `src/core/countries.ts`. It then regenerates the menu's
region silhouettes (see below).

The little continent/country glyphs beside each entry in the Regions list are
real outlines projected from `world.json` into a 24×24 icon box (not hand-drawn).
They're regenerated automatically by `build:data`, or on their own with:

```bash
npm run build:icons
```

This reads `data/geometry/world.json` + `data/manifest.json` and writes
`src/ui/components/region-shapes.generated.ts`. Far-flung specks (Canary Islands,
Azores, Hawaii, …) are pruned so each mainland frames tightly.

## How to play

Pick a region (e.g. *The Whole World* or *United States · States*), choose the
**Borders** pursuit, optionally show the timer, and **Set Forth**. You get three
tries per place: **3 points** on the first correct click, **2** on the second,
**1** on the third; after a third miss the answer is revealed for 0. Hover
highlights the region under your cursor; very small regions get a faint enlarged
click target. At the end you see your score, time, and accuracy.

## Project structure

```
index.html              # entry; loads dist/bundle.js + style/style.css
data/
  manifest.json         # catalogue of datasets (drives the menu)
  geometry/*.json       # GeoJSON FeatureCollections (committed)
scripts/build-data.mjs  # dev-only Natural Earth -> GeoJSON pipeline
scripts/build-region-icons.mjs  # world.json -> tiny menu silhouettes (generated .ts)
scripts/build-standalone.mjs  # bundles everything into one dist/terracognita.html
src/
  main.ts               # bootstrap
  app.ts                # screen router (settings -> game -> results)
  core/                 # geography types, dataset loader, projection, map renderer
  game/                 # engine, scoring, timer, mode interface + registry, modes/
  ui/                   # settings/game/results screens + DOM helpers
style/style.css         # antique theme (plain CSS)
```

## Extending

- **New dataset:** add a GeoJSON `FeatureCollection` under `data/geometry/`
  whose features carry `{ id, name, adminLevel, hierarchy }` properties, then add
  an entry to `data/manifest.json` (with a `projection` name). It appears in the
  menu automatically. The pipeline in `scripts/build-data.mjs` shows how features
  are shaped.
- **New mode:** implement the `GameMode` interface (`src/game/game_mode.ts`) and
  register it (`registerMode(...)` in `src/app.ts`). The engine, scoring, and map
  renderer are reused unchanged.
- **New projection:** add it to the factory in `src/core/projection.ts` and
  reference its name from a dataset's manifest entry.

## License & credits

TerraCognita is released under the [MIT License](LICENSE).

The production bundle includes [`d3-geo`](https://github.com/d3/d3-geo) and its
dependencies (`d3-array`, `internmap`), all under the permissive ISC license
(`d3-geo` also embeds GeographicLib under the MIT license). Their full notices
are reproduced in [`THIRD_PARTY_NOTICES.txt`](THIRD_PARTY_NOTICES.txt).

Map geometry is public-domain [Natural Earth](https://www.naturalearthdata.com/)
data — "Made with Natural Earth."
