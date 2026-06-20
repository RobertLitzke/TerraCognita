/**
 * A small wrapper over `URLSearchParams`: read the current page's query string
 * with typed accessors, and build a fresh URL from a param map. Kept entirely
 * domain-agnostic so future shareable params (beyond the settings link) have a
 * home here without the app growing a bespoke parser each time.
 */
export class UrlParamManager {
  private readonly params: URLSearchParams;

  constructor(search: string = typeof window !== "undefined" ? window.location.search : "") {
    this.params = new URLSearchParams(search);
  }

  has(key: string): boolean {
    return this.params.has(key);
  }

  /** The raw param value, or null when absent. */
  get(key: string): string | null {
    return this.params.get(key);
  }

  /** The param parsed as a base-10 integer, or null when absent/unparseable. */
  getInt(key: string): number | null {
    const raw = this.params.get(key);
    if (raw === null) return null;
    const n = parseInt(raw, 10);
    return Number.isFinite(n) ? n : null;
  }

  /** True only when the param is present and truthy ("1" / "true"). */
  getBool(key: string): boolean {
    const raw = this.params.get(key);
    return raw === "1" || raw === "true";
  }

  /**
   * Builds a URL from a param map, dropping undefined/empty values. The base
   * defaults to the current page (origin + path) so a share link points back
   * here; pass an explicit base for tests or off-page links.
   */
  static buildUrl(params: Record<string, string | undefined>, base?: string): string {
    const root =
      base ??
      (typeof window !== "undefined"
        ? window.location.origin + window.location.pathname
        : "");
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== "") search.set(key, value);
    }
    const query = search.toString();
    return query ? `${root}?${query}` : root;
  }
}
