import type { SessionData } from "./types";

/**
 * The server embeds the shop's public branding in the HTML shell (a JSON block, not a script).
 * Reading it synchronously means React's very first paint already shows the administrator's own
 * name, logo and favicon — never the built-in defaults with a customisation on the way.
 */
type BrandSite = SessionData["site"];
type BrandShop = SessionData["shop"];

export interface BootBrand {
  site: Partial<BrandSite> | null;
  currency: BrandShop["currency"] | null;
  title: string;
}

const BLOCK_ID = "voltra-brand";
const CACHE_KEY = "voltra:branding";

const isObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** Shallow merge that also merges the nested groups the public site object has. */
function overlay<T extends object>(base: T, extra: unknown): T {
  if (!isObject(extra)) return base;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [key, value] of Object.entries(extra)) {
    if (value === undefined || value === null) continue;
    const current = out[key];
    out[key] = isObject(current) && isObject(value) ? overlay(current as object, value) : value;
  }
  return out as T;
}

/** A blank name from an older shell or a stale local cache must not replace the shipped name. */
export function withSiteName<T extends { name: string }>(site: T): T {
  return site.name.trim() ? site : { ...site, name: "Voltra" };
}

export function readBootBrand(): BootBrand {
  const empty: BootBrand = { site: null, currency: null, title: "" };
  if (typeof document === "undefined") return empty;
  try {
    const node = document.getElementById(BLOCK_ID);
    if (!node?.textContent) return empty;
    const parsed = JSON.parse(node.textContent) as { site?: unknown; currency?: unknown; title?: unknown };
    return {
      site: isObject(parsed.site) ? (parsed.site as Partial<BrandSite>) : null,
      currency: isObject(parsed.currency) ? (parsed.currency as BrandShop["currency"]) : null,
      title: typeof parsed.title === "string" ? parsed.title : "",
    };
  } catch {
    return empty;
  }
}

/** A second copy for pages reached through the service worker, or if the JSON block is missing. */
export function readCachedBrand(): BootBrand {
  const empty: BootBrand = { site: null, currency: null, title: "" };
  if (typeof localStorage === "undefined") return empty;
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as { site?: unknown; currency?: unknown; title?: unknown };
    return {
      site: isObject(parsed.site) ? (parsed.site as Partial<BrandSite>) : null,
      currency: isObject(parsed.currency) ? (parsed.currency as BrandShop["currency"]) : null,
      title: typeof parsed.title === "string" ? parsed.title : "",
    };
  } catch {
    return empty;
  }
}

export function rememberBrand(site: BrandSite, currency: BrandShop["currency"]): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ site, currency, title: site.seo.defaultTitle || site.name }));
  } catch { /* storage can be full or blocked */ }
}

/** Keeps favicon, installed-app metadata and the browser title in step with the saved branding. */
export function applyBrandToDocument(site: BrandSite): void {
  if (typeof document === "undefined") return;
  const set = (selector: string, attribute: string, value: string) => {
    const tag = document.querySelector<HTMLLinkElement | HTMLMetaElement>(selector);
    if (tag && tag.getAttribute(attribute) !== value) tag.setAttribute(attribute, value);
  };
  if (site.favicon) set('link[rel="icon"]', "href", site.favicon);
  if (site.appIcon) set('link[rel="apple-touch-icon"]', "href", site.appIcon);
  set('meta[name="application-name"]', "content", site.name);
  const themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (themeMeta) {
    const dark = document.documentElement.dataset.theme === "dark";
    themeMeta.content = dark ? "#0a0d12" : site.colors.paper;
  }
  const manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  if (manifest && !manifest.href.includes("manifest.webmanifest")) manifest.href = "/manifest.webmanifest";
}

export { overlay };
