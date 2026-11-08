# Terra Cognita

A browser-based geography game with the air of an explorer's atlas. *Terra
cognita* — "known land," the inverse of *terra incognita* — is the goal: you set
out over an antique-styled world map and turn the unknown into the charted, one
land at a time. Pick a corner of the world, choose how you want to test
yourself, and **Set Forth**.

The game is built around a few interchangeable parts — **regions** (what you
play), **pursuits** (how you're quizzed), and **trials** (optional difficulty
twists) — so new content slots in without reworking the engine or renderer. See
[The game](#the-game) for what's there today and [Extending](#extending) for how
to add more.

Built with TypeScript + webpack, rendered as plain SVG, projected with
[`d3-geo`](https://github.com/d3/d3-geo). No UI framework; the only runtime
dependency is `d3-geo`. Geometry is public-domain
[Natural Earth](https://www.naturalearthdata.com/) data committed under `data/`.

## The game

### Regions

Every game begins by choosing a **region** — the pool of places you'll be
quizzed on. The menu offers *The Whole World*, each continent on its own, and a
growing set of political subdivisions: **United States · States**, **Brazil ·
States**, **Canada · Provinces**, **China · Provinces**, **Japan ·
Prefectures**, **India · States**, and more. The *Population* pursuit adds
city-level regions, from the whole world down to a single country's cities. Each
entry in the list carries a tiny real silhouette of its land, projected from the
map data rather than hand-drawn.

### Pursuits

A **pursuit** is a way of being quizzed. Each bundles one or more **variants**,
and pursuits come in two shapes: *rounds* (one place at a time, scored) and
*conquest* (one countdown, free-form).

- **Borders** *(rounds)* — the heart of the game.
  - **Plant the Flag** — a land is named; click its location on the map.
  - **Name the Land** — a land is lit on the map; name it from the roll.
- **Flags** *(rounds)* — whose banner is this? Played over the world or a
  continent.
  - **Plant the Flag** — a flag is raised; click the country it belongs to.
  - **Name the Banner** — a flag is raised; name its country from the roll.
- **Capitals** *(rounds)* — seats of government, asked in either direction. As
  each realm is solved, a star marks where its capital actually stands.
  - **Find the Realm** — a capital is named; click the land it governs.
  - **Name the Capital** — a land is lit and named; name its capital from the
    roll.

  Played over the world, a continent, or the states and provinces of the United
  States, Canada, Mexico, Brazil, Colombia, Germany, France, Spain, Russia,
  India, China, Japan, and Indonesia. Where a government is split between
  cities (South Africa, Bolivia) or a capital has an older name (Kyiv, Astana),
  any of them is accepted.
- **Natural Features** *(rounds)* — find the named feature on a map of borders.
  - **Mountains** — a summit is named; click it among the peaks.
  - **Water Bodies** — a river, lake, or gulf is named; click it.
- **Population** *(conquest)* — race the clock to claim as much of the world's
  population as you can.
  - **Countries** — name nations against the glass; each fills the bar by its
    millions.
  - **Cities** — summon cities from memory; the populous fall first, the long
    tail wins runs.

**How a *rounds* pursuit scores:** you get three tries per place — **3 points**
on the first correct answer, **2** on the second, **1** on the third; after a
third miss the answer is revealed for **0**. At the end you see your score, time,
and accuracy, and your best score for that region is remembered.

**How a *conquest* pursuit scores:** there are no rounds — one countdown runs
while you type names. Every fresh match adds its population to a running total,
and you're scored on the *share* of the region's population you claimed before
the glass emptied. Your best run is kept as a mark to beat.

### Trials

**Trials** are optional difficulty twists for the *rounds* pursuits. Switch any
combination on before you depart; clear one and you're awarded its **medal** on
the results screen.

- **Sudden Death** — one false step is forgiven; the second ends the expedition.
  *(The Steady Hand)*
- **Against the Clock** — each land must be found before its glass empties, with
  a tunable seconds-per-land. *(The Fleet Compass)*
- **Trackless Wilds** — solved lands leave no flag or tint, so you chart from
  memory. *(The Unaided Eye)*
- **Named Banners** — an aid rather than a trial, offered under *Flags · Plant
  the Flag*: each flag is inscribed with its country's name. It earns no medal.

You can also fold **territories** into a region (off by default) for a longer,
harder list, and copy a **shareable link** that pre-fills the menu with your
exact region, pursuit, and trials.

## Launch the server (quick start)

```bash
npm install      # one time
npm start        # dev server with hot reload
```

Then open **http://localhost:5340**.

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
into a single `dist/terracognita.html` (~7 MB). It embeds the data and shims
`fetch()` to serve it from the page, so there's **no server and no `file://`
restriction**: double-click the file, or hand it to someone, and it just opens.

Use this when you want to share or archive a frozen copy of the game. For an
actual website, prefer the multi-file `npm run build` above — it keeps the data
as separate, cacheable files instead of one large download.

## Tests

```bash
npm test         # compiles test/ -> dist-test/, then runs it with node --test
```

Tests cover the DOM-free logic (so far the free-text name matcher) with Node's
built-in test runner — no browser needed.

## Regenerating the map data (optional)

The geometry and the `Country` enum are committed, so you don't need this to run
the app. To rebuild them from Natural Earth (requires internet):

```bash
npm run build:data
```

This writes `data/geometry/world.json`, `data/geometry/us-states.json`,
`data/manifest.json`, and `src/core/countries.ts`. It then regenerates the menu's
region silhouettes (see below).

The capitals behind the *Capitals* pursuit are curated by hand in
`scripts/capitals.mjs` (Natural Earth only supplies each one's coordinates) and
stamped onto the geometry by that same build. After editing one, re-stamp the
committed data without regenerating everything else:

```bash
npm run build:capitals
```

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

Pick a region, choose a pursuit (and any trials), optionally show the timer, and
**Set Forth** — the scoring for each pursuit is covered in [The game](#the-game)
above. A few things the screen does for you while you play: hovering highlights
the region under your cursor; very small regions get a faint enlarged click
target so they're not impossible to hit; and you can pan and zoom the map to
hunt for a stubborn land. Depart at any time to change region or pursuit, or
replay the same setup straight from the results screen.

On a phone the same game wears a different layout (the "Mobile" section at the
foot of `style/style.css`, switched on by the query in `src/core/device.ts`): the
menu is one scrolling page with the region list in a sheet, and in play the HUD
is a compact header above a map cut to the screen's own shape. Drag to pan,
pinch to zoom; typed answers sit in the header so the keyboard never covers
them. On its side, the header becomes a rail down the left.

## Project structure

```
index.html              # entry; loads dist/bundle.js + style/style.css
data/
  manifest.json         # catalogue of datasets (drives the menu)
  geometry/*.json       # GeoJSON FeatureCollections (committed)
scripts/build-data.mjs  # dev-only Natural Earth -> GeoJSON pipeline
scripts/capitals.mjs    # curated national + state capitals (Capitals pursuit)
scripts/build-region-icons.mjs  # world.json -> tiny menu silhouettes (generated .ts)
scripts/build-standalone.mjs  # bundles everything into one dist/terracognita.html
src/
  main.ts               # bootstrap
  app.ts                # screen router (settings -> game -> results)
  core/                 # geography types, dataset loader, projection, map renderer
  game/                 # engine, scoring, timer, mode interface + registry, modes/
  ui/                   # settings/game/results screens + DOM helpers
style/style.css         # antique theme (plain CSS)
test/                   # node:test suites for the DOM-free logic (npm test)
```

## Extending

- **New dataset:** add a GeoJSON `FeatureCollection` under `data/geometry/`
  whose features carry `{ id, name, adminLevel, hierarchy }` properties, then add
  an entry to `data/manifest.json` (with a `projection` name). It appears in the
  menu automatically. The pipeline in `scripts/build-data.mjs` shows how features
  are shaped.
- **New pursuit / variant:** a *rounds* variant implements the `GameMode`
  interface (`src/game/game_mode.ts`); a *conquest* variant extends
  `PursuitVariant` (`src/game/pursuit.ts`). Group the variants under a `Pursuit`
  and `registerPursuit(...)` it in `src/app.ts` — the **Borders** pursuit already
  bundles two variants this way. The engine, scoring, and map renderer are reused
  unchanged. A variant that needs its own regions names a `regionKey`, and the
  datasets that list that key under `pursuits` in the manifest are the ones
  offered for it (see `src/game/modes/capitals_modes.ts`).
- **New trial:** implement the `Challenge` interface
  (`src/game/challenge.ts`) — its rules twist and its medal — and
  `registerChallenge(...)` it in `src/app.ts`.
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
