# `data/` — generated, do not hand-edit

Every file in this folder is **generated** (run via `npm run build:data`):

- [`scripts/build-data.mjs`](../scripts/build-data.mjs) — from public-domain
  Natural Earth geometry:
  - `geometry/world.json`, `geometry/*-*.json`, `geometry/cities.json` —
    countries, sub-country units, and cities
  - `manifest.json` — the dataset/region index the app loads
  - each country's (and, for most sub-country sets, each unit's) `capital`
    property — the Capitals pursuit. *Which* city is **curated** in
    [`scripts/capitals.mjs`](../scripts/capitals.mjs); Natural Earth supplies
    only its coordinates. A set is offered under the pursuit when it has a
    table there (the manifest row then lists `"capitals"`).
- [`scripts/build-natural.mjs`](../scripts/build-natural.mjs) — the Natural
  Features pursuit (run after, augmenting the same `manifest.json`):
  - `geometry/mountains.json`, `geometry/mountains-world.json` — peak points
    from the **curated** tables in [`scripts/natural.mjs`](../scripts/natural.mjs)
    (Natural Earth carries no peak heights)
  - `geometry/water.json`, `geometry/water-world.json` — rivers, lakes, and
    gulfs, their geometry pulled from Natural Earth by name (curated lists)

- [`scripts/build-flags.mjs`](../scripts/build-flags.mjs) — the Flags pursuit
  (run separately, not part of `build:data`):
  - `flags.json` — national flag SVGs keyed by country id (ISO 3166-1 alpha-2),
    derived from the MIT-licensed [flag-icons](https://github.com/lipis/flag-icons)
    project and lightly minified. Fetched lazily by the app only when the Flags
    pursuit is entered, so it doesn't weigh on first load. Realms with no ISO
    code (Somaliland, N. Cyprus) carry no flag and are shown by name in-game.

To rebuild only the Natural Features data (no full country rebuild): `npm run build:natural`.
To rebuild only the flag set: `npm run build:flags` (run it after a geometry
rebuild that adds or drops countries).
To re-stamp only the capitals onto the committed geometry: `npm run build:capitals`.

These are committed so the runtime needs no build step, but they are **rebuilt
from scratch** on every `npm run build:data`. JSON can't carry a "do not edit"
note, hence this README.

## Found a data bug? Fix it at the source

Editing a file here (say, correcting a wrong region code in `geometry/de-states.json`)
works until the next rebuild **silently overwrites it**. Make the correction
persistent by putting it in `scripts/build-data.mjs` instead — its header lists
the override table for each kind of fix. A few common ones:

| Symptom | Where to fix |
| --- | --- |
| Two regions act as one / share an id | `ADMIN1_ID_FIXES` (sub-country code correction) |
| Two countries act as one / share an id | `COUNTRY_ID_FIXES` (country code correction) |
| A country shows under the wrong continent | `CONTINENT_OVERRIDES` |
| A typed alternate name isn't accepted | `COUNTRY_ALIASES` |
| A capital is wrong, missing, or lacks an accepted alternate name | `scripts/capitals.mjs` (`NATIONAL_CAPITALS` / `SUBNATIONAL_CAPITALS`), then `npm run build:capitals` |
| A sub-country set is missing/over-merged | `ADMIN1_COUNTRIES` (filter / dissolve / projection) |
| An island nation shows too few islands | `ISLAND_NATIONS` (re-sourced from the 10m set, every island kept) |
| A peak's place/height is wrong, or a river/lake/gulf is missing | `scripts/natural.mjs` (`PEAKS` / `RIVERS` / `LAKES` / `BAYS`; add an `alt` name if Natural Earth labels it differently) |

The build also calls `assertUniqueIds`, so a duplicate id within any one dataset
now **fails the build** rather than shipping a quiz where two lands can't be told
apart (the original Berlin/Brandenburg bug).
