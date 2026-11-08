import { App } from "./app";
import { trackVisualViewport } from "./core/device";

/** Bootstraps the app once the DOM is ready. */
function boot(): void {
  const root = document.getElementById("app");
  if (!root) {
    throw new Error("Terra Cognita: missing #app mount point in index.html");
  }
  trackVisualViewport();
  new App(root).start();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}
