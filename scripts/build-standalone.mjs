// =============================================================================
// build-standalone.mjs  (run with: npm run build:standalone)
//
// Folds the whole app — HTML, CSS, the webpack JS bundle, and every data file
// it loads — into ONE self-contained file at dist/terracognita.html.
//
// The app normally fetch()es its map data over HTTP. This script embeds that
// data in the page and installs a tiny fetch() shim that serves it straight
// from the DOM, so the single file needs no server and runs even off the disk
// (file://). Hand someone the one file and it just opens.
//
// Prereq: dist/bundle.js must exist. The npm script runs `npm run build` first;
// if you call this directly, build the bundle first or you'll get a clear error.
// =============================================================================

import { access, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const exists = (p) => access(p).then(() => true, () => false);

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const r = (...p) => resolve(ROOT, ...p);

const OUT = r("dist", "terracognita.html");

// Neutralise any "</script" / "</style" inside embedded text so a string can't
// close our tag early. For JSON, "<" stays valid and parses back to "<".
const jsonForScript = (text) => text.replace(/</g, "\\u003c");
const codeForScript = (text, tag) =>
  text.replace(new RegExp(`</${tag}`, "gi"), `<\\/${tag}`);

async function readBundle() {
  let bundle;
  try {
    bundle = await readFile(r("dist", "bundle.js"), "utf8");
  } catch (err) {
    if (err.code === "ENOENT") {
      throw new Error("dist/bundle.js not found — run `npm run build` first.");
    }
    throw err;
  }
  // The .map isn't shipped in the single file, so drop the dangling pointer.
  bundle = bundle.replace(/\n?\/\/# sourceMappingURL=.*$/m, "");
  return codeForScript(bundle, "script");
}

async function main() {
  const html = await readFile(r("index.html"), "utf8");
  const css = codeForScript(await readFile(r("style", "style.css"), "utf8"), "style");
  const bundle = await readBundle();

  // Embed exactly what the app references: the manifest, plus every unique
  // geometry file it points at. Each block is keyed by the URL the app will
  // fetch(), so the shim is a straight lookup.
  const manifestText = await readFile(r("data", "manifest.json"), "utf8");
  const manifest = JSON.parse(manifestText);
  const files = ["manifest.json", ...new Set(manifest.datasets.map((d) => d.file))];
  // The Flags pursuit fetches data/flags.json lazily; embed it too when built.
  if (await exists(r("data", "flags.json"))) files.push("flags.json");

  const dataBlocks = [];
  for (const file of files) {
    const text = await readFile(r("data", file), "utf8");
    dataBlocks.push(
      `<script type="application/json" data-tc-url="data/${file}">${jsonForScript(text)}</script>`
    );
  }

  const shim = `<script>
// Serve the embedded data to the app's fetch() calls; fall back to the network.
(function () {
  var store = {};
  var blocks = document.querySelectorAll('script[data-tc-url]');
  for (var i = 0; i < blocks.length; i++) {
    store[blocks[i].getAttribute('data-tc-url')] = blocks[i].textContent;
  }
  var realFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;
  window.fetch = function (input, init) {
    var url = (typeof input === 'string' ? input : (input && input.url) || '').replace(/^\\.?\\//, '');
    if (Object.prototype.hasOwnProperty.call(store, url)) {
      return Promise.resolve(new Response(store[url], {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }));
    }
    if (realFetch) return realFetch(input, init);
    return Promise.reject(new Error('Standalone build has no embedded data for "' + url + '"'));
  };
})();
</script>`;

  // Replacer functions, so a "$&" or "$`" inside the CSS or bundle is pasted as it
  // is rather than read as a replacement pattern.
  const out = html
    .replace(/<link\b[^>]*href=["']style\/style\.css["'][^>]*>/i, () => `<style>\n${css}\n</style>`)
    .replace(
      /<script\b[^>]*src=["']dist\/bundle\.js["'][^>]*><\/script>/i,
      () => [...dataBlocks, shim, `<script>\n${bundle}\n</script>`].join("\n")
    );

  if (out.includes('href="style/style.css"') || out.includes('src="dist/bundle.js"')) {
    throw new Error("Could not rewrite index.html — its <link>/<script> tags changed shape.");
  }

  await writeFile(OUT, out, "utf8");

  const kb = (Buffer.byteLength(out, "utf8") / 1024).toFixed(0);
  console.log(`Wrote ${OUT} (${kb} KB, ${files.length} data files embedded).`);
  console.log("Open it directly in a browser or hand off the single file — no server needed.");
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
