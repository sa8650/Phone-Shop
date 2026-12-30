import type { Db } from "../lib/db";

export type RangeKey = "today" | "7d" | "30d" | "90d" | "12m" | "custom";

export interface Range { key: RangeKey; from: number; to: number; label: string; days: number }

const DAY = 86_400_000;

/** Date ranges for the dashboard. `custom` needs two dates; both are clamped to a sensible window. */
export function readRange(query: Record<string, string>, now = Date.now()): Range {
  const key = (["today", "7d", "30d", "90d", "12m", "custom"] as RangeKey[]).includes(query.range as RangeKey) ? (query.range as RangeKey) : "30d";
  const endOfToday = new Date(now);
  endOfToday.setUTCHours(23, 59, 59, 999);
  const to = endOfToday.getTime();
  const startOfToday = new Date(now);
  startOfToday.setUTCHours(0, 0, 0, 0);
  if (key === "custom") {
    const from = Number(query.from);
    const customTo = Number(query.to);
    if (Number.isFinite(from) && Number.isFinite(customTo) && from > 0 && customTo > from) {
      const span = Math.min(customTo, to) - from;
      return { key, from, to: Math.min(customTo, to), label: "Custom range", days: Math.max(1, Math.round(span / DAY)) };
    }
  }
  const days = key === "today" ? 1 : key === "7d" ? 7 : key === "30d" ? 30 : key === "90d" ? 90 : 365;
  return { key, from: startOfToday.getTime() - (days - 1) * DAY, to, label: key === "today" ? "Today" : key === "12m" ? "Last 12 months" : `Last ${days} days`, days };
}

export const dayKey = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

export interface SalesPoint { day: string; orders: number; revenue: number }

/** Everything the dashboard shows, from real rows. Empty periods come back as zeros, never as sample data. */
export async function overview(db: Db, range: Range) {
  const { from, to } = range;
  const revenueFilter = "status NOT IN ('cancelled')";

  const [totals, pending, completed, customers, newCustomers, series, best, categories, lowStock, outOfStock, coupons, methods, returns, cancelled, refunded] = await Promise.all([
    db.one<{ orders: number; revenue: number }>(`SELECT COUNT(*) orders, COALESCE(SUM(total_minor), 0) revenue FROM orders WHERE created_at BETWEEN ? AND ? AND ${revenueFilter}`, from, to),
    db.one<{ n: number }>("SELECT COUNT(*) n FROM orders WHERE status IN ('pending','awaiting_payment','payment_verification')"),
    db.one<{ n: number }>("SELECT COUNT(*) n FROM orders WHERE status IN ('completed','delivered') AND created_at BETWEEN ? AND ?", from, to),
    db.one<{ n: number }>("SELECT COUNT(*) n FROM users WHERE email_verified_at IS NOT NULL"),
    db.one<{ n: number }>("SELECT COUNT(*) n FROM users WHERE email_verified_at IS NOT NULL AND created_at BETWEEN ? AND ?", from, to),
    db.all<{ day: string; orders: number; revenue: number }>(
      `SELECT strftime('%Y-%m-%d', created_at / 1000, 'unixepoch') day, COUNT(*) orders, COALESCE(SUM(total_minor), 0) revenue
       FROM orders WHERE created_at BETWEEN ? AND ? AND ${revenueFilter} GROUP BY day ORDER BY day`, from, to),
    db.all<{ id: string; name: string; slug: string; units: number; revenue: number }>(
      `SELECT oi.product_id id, oi.name, oi.product_slug slug, SUM(oi.quantity) units, SUM(oi.line_total_minor) revenue
       FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE o.created_at BETWEEN ? AND ? AND ${revenueFilter.replace("status", "o.status")}
       GROUP BY oi.product_id ORDER BY revenue DESC LIMIT 8`, from, to),
    db.all<{ name: string; slug: string; units: number; revenue: number }>(
      `SELECT c.name, c.slug, SUM(oi.quantity) units, SUM(oi.line_total_minor) revenue
       FROM order_items oi JOIN orders o ON o.id = oi.order_id JOIN products p ON p.id = oi.product_id JOIN categories c ON c.id = p.category_id
       WHERE o.created_at BETWEEN ? AND ? AND ${revenueFilter.replace("status", "o.status")} GROUP BY c.id ORDER BY revenue DESC`, from, to),
    db.all<{ id: string; name: string; variant: string; sku: string; stock: number; threshold: number }>(
      `SELECT v.id, p.name, v.name variant, v.sku, v.stock, COALESCE(v.low_stock_threshold, 3) threshold FROM product_variants v JOIN products p ON p.id = v.product_id
       WHERE p.status = 'published' AND v.is_active = 1 AND v.stock > 0 AND v.stock <= COALESCE(v.low_stock_threshold, 3) ORDER BY v.stock LIMIT 12`),
    db.all<{ id: string; name: string; variant: string; sku: string; stock: number }>(
      `SELECT v.id, p.name, v.name variant, v.sku, v.stock FROM product_variants v JOIN products p ON p.id = v.product_id
       WHERE p.status = 'published' AND v.is_active = 1 AND v.stock = 0 ORDER BY p.name LIMIT 12`),
    db.all<{ code: string; used_count: number; discount: number }>(
      `SELECT c.code, c.used_count, COALESCE(SUM(u.discount_minor), 0) discount FROM coupons c LEFT JOIN coupon_uses u ON u.coupon_id = c.id AND u.created_at BETWEEN ? AND ? GROUP BY c.id HAVING used_count > 0 OR discount > 0 ORDER BY used_count DESC LIMIT 8`, from, to),
    db.all<{ method: string; label: string; orders: number; revenue: number }>(
      `SELECT payment_method method, payment_method_label label, COUNT(*) orders, COALESCE(SUM(total_minor), 0) revenue FROM orders
       WHERE created_at BETWEEN ? AND ? AND ${revenueFilter} GROUP BY payment_method ORDER BY revenue DESC`, from, to),
    db.one<{ n: number }>("SELECT COUNT(*) n FROM return_requests WHERE created_at BETWEEN ? AND ?", from, to),
    db.one<{ n: number }>("SELECT COUNT(*) n FROM orders WHERE status = 'cancelled' AND created_at BETWEEN ? AND ?", from, to),
    db.one<{ total: number }>("SELECT COALESCE(SUM(amount_minor), 0) total FROM payments WHERE kind = 'refund' AND created_at BETWEEN ? AND ?", from, to),
  ]);

  // Fill every day in the range so the chart has a real time axis, including quiet days.
  const byDay = new Map(series.map((s) => [s.day, s]));
  const points: SalesPoint[] = [];
  for (let ms = Math.floor(from / DAY) * DAY; ms <= to; ms += DAY) {
    const day = new Date(ms).toISOString().slice(0, 10);
    points.push({ day, orders: byDay.get(day)?.orders ?? 0, revenue: byDay.get(day)?.revenue ?? 0 });
  }

  const orderCount = totals?.orders ?? 0;
  return {
    range: { key: range.key, from: range.from, to: range.to, label: range.label, days: range.days },
    totals: {
      revenue: totals?.revenue ?? 0,
      orders: orderCount,
      pending: pending?.n ?? 0,
      completed: completed?.n ?? 0,
      customers: customers?.n ?? 0,
      newCustomers: newCustomers?.n ?? 0,
      averageOrder: orderCount ? Math.round((totals?.revenue ?? 0) / orderCount) : 0,
      returns: returns?.n ?? 0,
      cancelled: cancelled?.n ?? 0,
      refunded: refunded?.total ?? 0,
    },
    series: points,
    bestProducts: best,
    categories,
    lowStock,
    outOfStock,
    coupons,
    paymentMethods: methods,
    counts: {
      products: (await db.one<{ n: number }>("SELECT COUNT(*) n FROM products WHERE status = 'published'"))?.n ?? 0,
      drafts: (await db.one<{ n: number }>("SELECT COUNT(*) n FROM products WHERE status = 'draft'"))?.n ?? 0,
      reviewsPending: (await db.one<{ n: number }>("SELECT COUNT(*) n FROM reviews WHERE status = 'pending'"))?.n ?? 0,
      messagesNew: (await db.one<{ n: number }>("SELECT COUNT(*) n FROM contact_messages WHERE status = 'new'"))?.n ?? 0,
      chatsUnread: (await db.one<{ n: number }>("SELECT COALESCE(SUM(staff_unread), 0) n FROM conversations WHERE status <> 'closed'"))?.n ?? 0,
      paymentsToVerify: (await db.one<{ n: number }>("SELECT COUNT(*) n FROM payments WHERE status = 'awaiting_verification'"))?.n ?? 0,
      returnsOpen: (await db.one<{ n: number }>("SELECT COUNT(*) n FROM return_requests WHERE status IN ('requested','approved','received')"))?.n ?? 0,
    },
  };
}

export type Overview = Awaited<ReturnType<typeof overview>>;
