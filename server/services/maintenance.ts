import type { Ctx } from "../env";
import { sweepUnusedAssets } from "../lib/media";
import { recomputeProductsForVariants } from "./orders";

const HOUR = 3_600_000;

/**
 * Housekeeping that no one has to remember: expired sessions and codes, abandoned carts,
 * uploads that were never attached, and price caches that a finished sale has made stale.
 * It runs in the background at most once an hour, claimed with one atomic counter write.
 */
export function scheduleMaintenance(c: Ctx): void {
  const task = runMaintenance(c).catch((err: unknown) => console.error("maintenance failed", err instanceof Error ? err.message : "unknown"));
  try { c.executionCtx.waitUntil(task); } catch { /* a static request has no execution context */ }
}

async function runMaintenance(c: Ctx): Promise<void> {
  const now = Date.now();
  const claimed = await c.var.db.stmt(
    `INSERT INTO counters (key, value) VALUES ('maintenance', ?1) ON CONFLICT (key) DO UPDATE SET value = ?1 WHERE counters.value < ?2 RETURNING value`,
    now, now - HOUR,
  ).run();
  if (!claimed.meta.changes) return;
  const { db } = c.var;
  await db.batch([
    db.stmt("DELETE FROM user_sessions WHERE expires_at < ?", now - 7 * 86_400_000),
    db.stmt("DELETE FROM email_otps WHERE expires_at < ?", now - 86_400_000),
    db.stmt("DELETE FROM rate_limits WHERE window_ends_at < ?", now - 86_400_000),
    db.stmt("DELETE FROM carts WHERE user_id IS NULL AND updated_at < ?", now - 90 * 86_400_000),
    db.stmt("DELETE FROM notifications WHERE created_at < ?", now - 180 * 86_400_000),
  ]);
  await sweepUnusedAssets(c, now - 2 * 86_400_000, 50);
  // A sale that just ended changes the cheapest price, so the stored range is refreshed.
  const stale = await db.all<{ id: string }>(
    "SELECT DISTINCT v.id FROM product_variants v WHERE (v.sale_ends_at IS NOT NULL AND v.sale_ends_at BETWEEN ? AND ?) OR (v.sale_starts_at IS NOT NULL AND v.sale_starts_at BETWEEN ? AND ?) LIMIT 200",
    now - HOUR, now, now - HOUR, now,
  );
  if (stale.length) await db.batch([recomputeProductsForVariants(db, stale.map((s) => s.id), now)]);
}
