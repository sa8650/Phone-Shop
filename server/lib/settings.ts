import { DEFAULT_SETTINGS, resolvedSiteName, type AllSettings, type ShopSettings, type SiteSettings } from "../../shared/settings";
import type { Db } from "./db";

let cache: { value: AllSettings; expires: number } | null = null;

function merge<T extends object>(base: T, override: unknown): T {
  if (!override || typeof override !== "object") return base;
  const out = { ...base } as Record<string, unknown>;
  for (const [key, value] of Object.entries(override)) {
    if (!(key in base)) continue;
    const current = out[key];
    out[key] = current && typeof current === "object" && !Array.isArray(current)
      ? merge(current, value)
      : Array.isArray(current) ? (Array.isArray(value) ? value : current) : typeof value === typeof current ? value : current;
  }
  return out as T;
}

/**
 * One row per settings page: `site` and `shop`. The key is constrained by the schema, and the
 * merge only accepts fields declared for that page, so a field cannot leak into the other one.
 */
export async function getSettings(db: Db, fresh = false): Promise<AllSettings> {
  if (!fresh && cache && cache.expires > Date.now()) return cache.value;
  const rows = await db.all<{ key: "site" | "shop"; value: string }>("SELECT key, value FROM settings");
  const stored = Object.fromEntries(rows.map((r) => [r.key, JSON.parse(r.value) as unknown]));
  const value: AllSettings = {
    site: merge(DEFAULT_SETTINGS.site, stored.site),
    shop: merge(DEFAULT_SETTINGS.shop, stored.shop),
  };
  // A blank name written before validation existed must not reach the shell, emails or the manifest.
  value.site.identity.siteName = resolvedSiteName(value.site);
  // Short enough that a saved name or colour shows up on the next page view in every isolate.
  cache = { value, expires: Date.now() + 5_000 };
  return value;
}

/** Forget the cached copy, so the next read in this instance sees a saved change. */
export function clearSettingsCache(): void {
  cache = null;
}

export type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };

export async function saveSettings<K extends keyof AllSettings>(db: Db, key: K, patch: DeepPartial<AllSettings[K]>, actorId: string): Promise<AllSettings> {
  const row = await db.one<{ value: string }>("SELECT value FROM settings WHERE key = ?", key);
  const next = merge(merge(DEFAULT_SETTINGS[key] as object, row ? (JSON.parse(row.value) as unknown) : {}), patch);
  await db.run(
    "INSERT INTO settings (key, value, updated_by, updated_at) VALUES (?,?,?,?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at",
    key, JSON.stringify(next), actorId, Date.now(),
  );
  cache = null;
  return getSettings(db);
}

export type { ShopSettings, SiteSettings };
