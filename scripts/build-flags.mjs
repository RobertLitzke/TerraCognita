// =============================================================================
// build-flags.mjs  (run with: npm run build:flags)
//
// Builds data/flags.json — the national flag set for the Flags pursuit — keyed
// by the same country id the geometry uses (ISO 3166-1 alpha-2). Flags are taken
// from the `flag-icons` project (MIT, 4x3 SVGs) and lightly minified: comments
// and inter-tag whitespace are stripped and the decorative root id removed, but
// the artwork itself is left untouched so quality is preserved. Internal ids
// (clip paths, gradients) are kept so emblem flags still render.
//
// The file is fetched lazily by the app only when the Flags pursuit is entered,
// so its size doesn't weigh on first load. Re-run after a geometry rebuild adds
// or drops countries.
// =============================================================================

import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const r = (...p) => resolve(ROOT, ...p);

const FLAG_ICONS_VERSION = "7.2.3";
const CDN = (code) =>
  `https://cdn.jsdelivr.net/npm/flag-icons@${FLAG_ICONS_VERSION}/flags/4x3/${code}.svg`;
const CONCURRENCY = 12;

/** Strip comments, the decorative root id, and inter-tag whitespace. */
function minifySvg(svg) {
  return svg
    .replace(/<\?xml[^>]*\?>/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/ id="flag-icons-[^"]*"/g, "")
    .replace(/>\s+</g, "><")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Country ids in the geometry that are real ISO 3166-1 alpha-2 codes. */
async function countryCodes() {
  const world = JSON.parse(await readFile(r("data", "geometry", "world.json"), "utf8"));
  const codes = new Set();
  for (const f of world.features) {
    const { id, adminLevel } = f.properties;
    if (adminLevel === "COUNTRY" && /^[A-Z]{2}$/.test(id)) codes.add(id);
  }
  return [...codes].sort();
}

async function fetchFlag(code) {
  const res = await fetch(CDN(code.toLowerCase()));
  if (!res.ok) return null; // no flag on file for this code
  return minifySvg(await res.text());
}

async function main() {
  const codes = await countryCodes();
  console.log(`Fetching ${codes.length} flags from flag-icons@${FLAG_ICONS_VERSION}…`);

  const flags = {};
  const missing = [];
  for (let i = 0; i < codes.length; i += CONCURRENCY) {
    const batch = codes.slice(i, i + CONCURRENCY);
    const svgs = await Promise.all(batch.map((c) => fetchFlag(c).catch(() => null)));
    batch.forEach((code, j) => {
      if (svgs[j]) flags[code] = svgs[j];
      else missing.push(code);
    });
  }

  // Emit keys in sorted order for a stable, diff-friendly file.
  const ordered = {};
  for (const code of Object.keys(flags).sort()) ordered[code] = flags[code];
  const json = JSON.stringify(ordered);
  await writeFile(r("data", "flags.json"), json, "utf8");

  const kb = (Buffer.byteLength(json, "utf8") / 1024).toFixed(0);
  console.log(`Wrote data/flags.json — ${Object.keys(ordered).length} flags, ${kb} KB.`);
  if (missing.length) {
    console.log(`No flag on file for: ${missing.join(", ")} (shown by name in-game).`);
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
