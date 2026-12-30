# Terra Cognita

A browser-based geography quiz styled like a Victorian explorer's atlas. *Terra cognita* means "known land", the counterpart to the blank *terra incognita* of old charts. Pick a corner of the globe, choose how you want to be tested, and fill in the map one territory at a time.

![The world map in Name the Land: Angola is lit in orange, a list of matching names hangs under the answer box, and countries already named are green with flags.](docs/screenshots/name-the-land.png)

Test yourself on borders, flags, capitals, mountains, rivers, or population races across the whole world, individual continents, and the internal divisions of 15 countries. Play a quick 10-place round, take on a full-continent sweep with Sudden Death turned on, or bundle the entire game into a single offline HTML file to play anywhere.

## The game

![The menu: regions down the left; pursuit, manner of play, length and trials on the right, above the Set Forth button.](docs/screenshots/menu.png)

Choose your region, pursuit, and rules from the menu, then press **Set Forth**. If you cannot decide where to start, **Surprise me** launches your current setup on a random region. **Share this game** copies a URL that opens the menu pre-filled with your exact settings so you can challenge a friend to the same run. The settings button in the top right toggles the running clock and controls whether solved countries fly their flags on the map.

### Pursuits

| Pursuit              | Manner of play   | Objective                                     |
| -------------------- | ---------------- | --------------------------------------------- |
| **Borders**          | Plant the Flag   | Find the named land on the map                |
|                      | Name the Land    | Name the land that is lit                     |
| **Flags**            | Plant the Flag   | Find the country a flag belongs to            |
|                      | Name the Banner  | Name the country a flag belongs to            |
| **Capitals**         | Find the Realm   | Find the land governed from the named capital |
|                      | Name the Capital | Name the capital of the land that is lit      |
| **Natural Features** | Mountains        | Find the named peak                           |
|                      | Water Bodies     | Find the named river, lake, or gulf           |
| **Population**       | Countries        | Name countries against the clock              |
|                      | Cities           | Name cities against the clock                 |

In Capitals, any seat of a split government (such as South Africa or Bolivia) is accepted, along with older spellings and names (like Kiev for Kyiv or Nur-Sultan for Astana). The United Kingdom and Portugal regional maps do not include a Capitals game.

### Regions

- The entire world, or any single continent.
- The states, provinces, or regions of Brazil, Canada, China, Colombia, France, Germany, India, Indonesia, Japan, Mexico, Portugal, Russia, Spain, the United Kingdom, and the United States. Neighbouring countries appear in faint grey for orientation.
- Cities worldwide, by continent, or by country (available in the Population pursuit).

### Trials and options

Round-based pursuits can be made harder with optional Trials. Clearing a game with a Trial active awards its medal.

| Trial                 | Rule                                                                             | Medal             |
| --------------------- | -------------------------------------------------------------------------------- | ----------------- |
| **Sudden Death**      | One mistake is forgiven; the second ends the run. Conceding counts as a mistake. | The Steady Hand   |
| **Against the Clock** | Each place has its own time limit, which you configure.                          | The Fleet Compass |
| **Trackless Wilds**   | Solved lands remain unmarked on the map.                                         | The Unaided Eye   |

Two extra toggles sit beside the Trials (these do not award medals): **Include Territories** adds dependencies such as Greenland and Guernsey, and **Named Banners** prints the country's name beneath each flag in *Flags: Plant the Flag*.

### Scoring and practice

**Population** runs on a single countdown. Every place you name adds its population to your total, and your final score is the share of the region's population you claimed before time runs out.

All other pursuits run in rounds of 10, 25, or 50 random places, or the full region. You earn 3 points for a first-try answer, 2 on the second try, and 1 on the third, after which the answer is revealed. Pressing **Concede** reveals it immediately for 0 points. Clicking a land you have already solved costs nothing unless Trackless Wilds is active.

At the end of a run, your results certificate shows your score, time, first-try count, and rank in the Society, ranging from Stowaway up to Surveyor-General. It also lists every place you missed or needed extra tries to find. Hit **Practise these** to drill just those places without affecting your saved high scores. Best marks are stored in the browser's local storage, tracked separately for each region, mode, and length, and displayed beside each region in the menu.

### Controls

Drag to pan and scroll to zoom, or use the on-screen map buttons. On a phone, drag and pinch. Very small territories get enlarged click targets so you are not fighting the cursor.

| Key       | Action                      |
| --------- | --------------------------- |
| `Esc`     | Pause or resume             |
| Arrows    | Pan the map                 |
| `+` / `-` | Zoom in and out             |
| `0`       | Reset view to the whole map |

Pausing stops the clock and hides the map. The game also pauses automatically when you switch browser tabs, and pressing *Depart* pauses to confirm before leaving a run.

## Running it locally

```bash
npm install
npm start        # dev server with hot reload
```

Open <http://localhost:5340>. Because the game loads its map geometry via `fetch()`, opening `index.html` directly from disk will not work. If you want a file you can double-click and open offline, use the standalone build below.

### Building for deployment

For a web host, build the standard static bundle:

```bash
npm run build    # -> dist/bundle.js
```

Serve `index.html`, `dist/`, `style/`, and `data/` alongside `LICENSE` and `THIRD_PARTY_NOTICES.txt`. To test the static build locally, run `npx serve .` from the project root.

If you want a portable copy with no server required, build the standalone HTML file:

```bash
npm run build:standalone   # -> dist/terracognita.html
```

This packs the code, styles, and all map data into a single ~7 MB HTML file you can open directly from disk or send to someone. Stick with the static build for websites, as it loads each region's map only when needed.

## Under the hood

Terra Cognita is written in TypeScript, bundled with webpack, and rendered as plain SVG. There is no UI framework; the only runtime dependency is [`d3-geo`](https://github.com/d3/d3-geo) for map projections.

```text
index.html              entry page
data/
  manifest.json         region list that drives the menu
  geometry/             GeoJSON maps
  flags.json            national flags, loaded on demand
docs/screenshots/       README screenshots
scripts/                data pipeline and single-file bundler
src/
  app.ts                navigation between menu, game, and results
  settings_store.ts     saved settings, best scores, and share links
  core/                 geography types, data loading, projections, SVG map renderer
  game/                 engines, scoring, pursuits (modes/), trials (challenges/)
  ui/                   screens and shared components
style/style.css         full theme; colours and ornaments are defined at the top
test/                   unit tests
```

The mobile layout lives in the "Mobile" section of `style/style.css` and is toggled by the media query in `src/core/device.ts`.

### Tests

```bash
npm test
```

Tests run on Node's built-in test runner and cover the browser-independent logic: name matching, the rounds engine, Society ranks, best marks, saved and shared settings, and the surrounding context lands drawn on regional maps.

### Extending the atlas

- To add a region, drop a GeoJSON `FeatureCollection` into `data/geometry/` whose features include `id`, `name`, `adminLevel`, and `hierarchy` properties, then register it in `data/manifest.json` with a projection and a `pursuits` list.
- To add a pursuit, implement `GameMode` (`src/game/game_mode.ts`) for round-based play or extend `PursuitVariant` (`src/game/pursuit.ts`) for timed play, group them in a `Pursuit`, and register it in `src/app.ts`. `src/game/modes/capitals_modes.ts` is a good reference.
- To add a trial, implement `Challenge` (`src/game/challenge.ts`) and register it in `src/app.ts`.
- To add a projection, define it in `src/core/projection.ts` and reference its name in the manifest.

### Regenerating map data

All map data is committed to the repository, so you only need these scripts if you want to modify the datasets. Every command except `build:icons` downloads its upstream sources.

| Command                  | Rebuilds                                                              |
| ------------------------ | --------------------------------------------------------------------- |
| `npm run build:data`     | All maps, the manifest, `src/core/countries.ts`, and menu silhouettes |
| `npm run build:natural`  | Mountains and water bodies                                            |
| `npm run build:flags`    | `data/flags.json`                                                     |
| `npm run build:capitals` | Capitals on existing maps after editing `scripts/capitals.mjs`        |
| `npm run build:icons`    | Small silhouettes in the region list                                  |

See [`data/README.md`](data/README.md) for details on the data format.

## License and credits

Terra Cognita is released under the [MIT License](LICENSE).

- Maps: public-domain [Natural Earth](https://www.naturalearthdata.com/) data.
- Flags: [flag-icons](https://github.com/lipis/flag-icons) (MIT).
- Projections: [`d3-geo`](https://github.com/d3/d3-geo) and its dependencies (ISC, with parts under MIT).

Full notices are in [`THIRD_PARTY_NOTICES.txt`](THIRD_PARTY_NOTICES.txt).