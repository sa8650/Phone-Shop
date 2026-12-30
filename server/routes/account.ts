import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../env";
import { hashPassword, verifyPassword } from "../lib/crypto";
import { AppError, badRequest, forbidden, notFound, unauthorized } from "../lib/errors";
import { readPage, paged } from "../lib/db";
import { limit } from "../lib/ratelimit";
import { requireUser } from "../lib/session";
import { phone as phoneField, readBody, text } from "../lib/validate";
import { isDistrict } from "../../shared/locations";
import { ORDER_STATUS_LABEL, type OrderStatus } from "../../shared/domain";

export const account = new Hono<AppEnv>();

account.get("/account", async (c) => {
  const user = requireUser(c);
  const { db } = c.var;
  const [profile, counts, orders, notifications, addresses] = await Promise.all([
    db.one<{ id: string; email: string; full_name: string; phone: string | null; preferred_district: string | null; marketing_opt_in: number; created_at: number; password_changed_at: number | null }>(
      "SELECT id, email, full_name, phone, preferred_district, marketing_opt_in, created_at, password_changed_at FROM users WHERE id = ?", user.id),
    db.one<{ orders: number; delivered: number; reviews: number; wishlist: number }>(
      `SELECT (SELECT COUNT(*) FROM orders WHERE user_id = ?1) orders,
              (SELECT COUNT(*) FROM orders WHERE user_id = ?1 AND status IN ('delivered','completed')) delivered,
              (SELECT COUNT(*) FROM reviews WHERE user_id = ?1) reviews,
              (SELECT COUNT(*) FROM wishlists WHERE user_id = ?1) wishlist`, user.id),
    db.all<{ id: string; order_number: string; status: OrderStatus; total_minor: number; created_at: number; payment_status: string; items: number }>(
      `SELECT o.id, o.order_number, o.status, o.total_minor, o.created_at, o.payment_status,
              (SELECT SUM(quantity) FROM order_items WHERE order_id = o.id) items
       FROM orders o WHERE o.user_id = ? ORDER BY o.created_at DESC LIMIT 5`, user.id),
    db.all<{ id: string; title: string; body: string; link: string; kind: string; created_at: number; read_at: number | null }>(
      "SELECT id, title, body, link, kind, created_at, read_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 8", user.id),
    db.all<{ id: string; label: string; full_name: string; phone: string; address_line: string; district: string; area: string; postal_code: string; instructions: string; is_default: number }>(
      "SELECT id, label, full_name, phone, address_line, district, area, postal_code, instructions, is_default FROM user_addresses WHERE user_id = ? ORDER BY is_default DESC, created_at DESC", user.id),
  ]);
  return c.json({
    profile: { ...profile, role: user.roleName, permissions: user.permissions },
    counts: counts ?? { orders: 0, delivered: 0, reviews: 0, wishlist: 0 },
    recentOrders: orders.map((o) => ({ ...o, statusLabel: ORDER_STATUS_LABEL[o.status] })),
    notifications, addresses,
  });
});

account.patch("/account/profile", async (c) => {
  const user = requireUser(c);
  const input = await readBody(c, z.object({
    fullName: text("Full name", 2, 100),
    phone: phoneField,
    preferredDistrict: z.union([z.literal(""), z.string().refine(isDistrict, "Choose a district from the list.")]).optional().default(""),
    marketingOptIn: z.boolean().optional().default(false),
  }));
  await c.var.db.run("UPDATE users SET full_name = ?, phone = ?, preferred_district = ?, marketing_opt_in = ?, updated_at = ? WHERE id = ?",
    input.fullName, input.phone, input.preferredDistrict || null, input.marketingOptIn, Date.now(), user.id);
  return c.json({ ok: true });
});

account.get("/account/orders", async (c) => {
  const user = requireUser(c);
  const page = readPage(c.req.query(), 10, 30);
  const rows = await c.var.db.all<{ id: string; order_number: string; status: OrderStatus; payment_status: string; total_minor: number; created_at: number; items: number; delivery: string | null }>(
    `SELECT o.id, o.order_number, o.status, o.payment_status, o.total_minor, o.created_at,
            (SELECT SUM(quantity) FROM order_items WHERE order_id = o.id) items,
            (SELECT courier_name FROM deliveries WHERE order_id = o.id ORDER BY created_at DESC LIMIT 1) delivery
     FROM orders o WHERE o.user_id = ? ORDER BY o.created_at DESC LIMIT ? OFFSET ?`, user.id, page.pageSize, page.offset);
  const total = (await c.var.db.one<{ n: number }>("SELECT COUNT(*) n FROM orders WHERE user_id = ?", user.id))?.n ?? 0;
  return c.json(paged(rows.map((r) => ({ ...r, statusLabel: ORDER_STATUS_LABEL[r.status] })), total, page));
});

account.get("/account/reviews", async (c) => {
  const user = requireUser(c);
  const rows = await c.var.db.all<{ id: string; rating: number; title: string; body: string; status: string; created_at: number; product: string; slug: string }>(
    `SELECT r.id, r.rating, r.title, r.body, r.status, r.created_at, p.name product, p.slug
     FROM reviews r JOIN products p ON p.id = r.product_id WHERE r.user_id = ? ORDER BY r.created_at DESC`, user.id);
  return c.json({ reviews: rows });
});

account.get("/account/notifications", async (c) => {
  const user = requireUser(c);
  const rows = await c.var.db.all<{ id: string; title: string; body: string; link: string; kind: string; created_at: number; read_at: number | null }>(
    "SELECT id, title, body, link, kind, created_at, read_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 100", user.id);
  return c.json({ notifications: rows, unread: rows.filter((r) => !r.read_at).length });
});

account.post("/account/notifications/read", async (c) => {
  const user = requireUser(c);
  const input = await readBody(c, z.object({ ids: z.array(z.string().max(60)).max(100).optional().default([]) }));
  if (input.ids.length) {
    await c.var.db.run(`UPDATE notifications SET read_at = ? WHERE user_id = ? AND id IN (${input.ids.map(() => "?").join(",")})`, Date.now(), user.id, ...input.ids);
  } else {
    await c.var.db.run("UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL", Date.now(), user.id);
  }
  return c.json({ ok: true });
});

// ------------------------------------------------------------------ addresses

const addressSchema = z.object({
  label: z.string().trim().max(40).optional().default("Home"),
  fullName: text("Full name", 2, 100),
  phone: phoneField,
  addressLine: text("Address", 5, 300),
  district: z.string().refine(isDistrict, "Choose a district from the list."),
  area: text("City or upazila", 1, 60),
  postalCode: z.union([z.literal(""), z.string().trim().regex(/^\d{4}$/, "Postal codes have 4 digits.")]).optional().default(""),
  instructions: z.string().trim().max(300).optional().default(""),
  isDefault: z.boolean().optional().default(false),
});

account.post("/account/addresses", async (c) => {
  const user = requireUser(c);
  const input = await readBody(c, addressSchema);
  const count = (await c.var.db.one<{ n: number }>("SELECT COUNT(*) n FROM user_addresses WHERE user_id = ?", user.id))?.n ?? 0;
  if (count >= 10) throw badRequest("You can save up to 10 addresses. Delete one first.", "ADDRESS_LIMIT");
  const id = `adr_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
  const now = Date.now();
  const makeDefault = input.isDefault || count === 0;
  await c.var.db.batch([
    ...(makeDefault ? [c.var.db.stmt("UPDATE user_addresses SET is_default = 0 WHERE user_id = ?", user.id)] : []),
    c.var.db.stmt("INSERT INTO user_addresses (id, user_id, label, full_name, phone, address_line, district, area, postal_code, instructions, is_default, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
      id, user.id, input.label || "Home", input.fullName, input.phone, input.addressLine, input.district, input.area, input.postalCode, input.instructions, makeDefault, now, now),
  ]);
  return c.json({ ok: true, id });
});

account.put("/account/addresses/:id", async (c) => {
  const user = requireUser(c);
  const input = await readBody(c, addressSchema);
  const now = Date.now();
  const existing = await c.var.db.one("SELECT 1 FROM user_addresses WHERE id = ? AND user_id = ?", c.req.param("id"), user.id);
  if (!existing) throw notFound("That address");
  await c.var.db.batch([
    ...(input.isDefault ? [c.var.db.stmt("UPDATE user_addresses SET is_default = 0 WHERE user_id = ?", user.id)] : []),
    c.var.db.stmt("UPDATE user_addresses SET label = ?, full_name = ?, phone = ?, address_line = ?, district = ?, area = ?, postal_code = ?, instructions = ?, is_default = ?, updated_at = ? WHERE id = ? AND user_id = ?",
      input.label || "Home", input.fullName, input.phone, input.addressLine, input.district, input.area, input.postalCode, input.instructions, input.isDefault, now, c.req.param("id"), user.id),
  ]);
  return c.json({ ok: true });
});

account.delete("/account/addresses/:id", async (c) => {
  const user = requireUser(c);
  await c.var.db.run("DELETE FROM user_addresses WHERE id = ? AND user_id = ?", c.req.param("id"), user.id);
  return c.json({ ok: true });
});

// --------------------------------------------------------------------- wishlist

export const wishlist = new Hono<AppEnv>();

wishlist.get("/wishlist", async (c) => {
  if (!c.var.user) return c.json({ items: [], guest: true });
  const rows = await c.var.db.all<{ product_id: string; name: string; slug: string; price: number; stock: number; condition: string; image_key: string | null; status: string }>(
    `SELECT w.product_id, p.name, p.slug, p.status status, p.condition,
            (SELECT MIN(CASE WHEN v.sale_price_minor IS NOT NULL THEN v.sale_price_minor ELSE v.price_minor END) FROM product_variants v WHERE v.product_id = p.id AND v.is_active = 1) price,
            (SELECT SUM(v.stock) FROM product_variants v WHERE v.product_id = p.id AND v.is_active = 1) stock, m.object_key image_key
     FROM wishlists w JOIN products p ON p.id = w.product_id LEFT JOIN media_assets m ON m.id = p.primary_image_id
     WHERE w.user_id = ? ORDER BY w.created_at DESC`, c.var.user.id);
  return c.json({ items: rows.map((r) => ({ ...r, image: r.image_key ? `/media/${r.image_key}` : null })), guest: false });
});

wishlist.post("/wishlist", async (c) => {
  const user = requireUser(c);
  const input = await readBody(c, z.object({ productId: z.string().trim().min(3).max(60) }));
  const product = await c.var.db.one("SELECT 1 FROM products WHERE id = ? AND status = 'published'", input.productId);
  if (!product) throw notFound("That product");
  await c.var.db.run("INSERT OR IGNORE INTO wishlists (user_id, product_id, created_at) VALUES (?,?,?)", user.id, input.productId, Date.now());
  const count = (await c.var.db.one<{ n: number }>("SELECT COUNT(*) n FROM wishlists WHERE user_id = ?", user.id))?.n ?? 0;
  return c.json({ ok: true, saved: true, count });
});

wishlist.delete("/wishlist/:productId", async (c) => {
  const user = requireUser(c);
  await c.var.db.run("DELETE FROM wishlists WHERE user_id = ? AND product_id = ?", user.id, c.req.param("productId"));
  const count = (await c.var.db.one<{ n: number }>("SELECT COUNT(*) n FROM wishlists WHERE user_id = ?", user.id))?.n ?? 0;
  return c.json({ ok: true, saved: false, count });
});

/** Saved products from a guest device are moved into the account after sign-in. */
wishlist.post("/wishlist/merge", async (c) => {
  const user = requireUser(c);
  const input = await readBody(c, z.object({ productIds: z.array(z.string().trim().min(3).max(60)).max(60) }));
  if (!input.productIds.length) return c.json({ ok: true, merged: 0 });
  const now = Date.now();
  const exists = await c.var.db.all<{ id: string }>(`SELECT id FROM products WHERE status = 'published' AND id IN (${input.productIds.map(() => "?").join(",")})`, ...input.productIds);
  await c.var.db.batch(exists.map((p) => c.var.db.stmt("INSERT OR IGNORE INTO wishlists (user_id, product_id, created_at) VALUES (?,?,?)", user.id, p.id, now)));
  return c.json({ ok: true, merged: exists.length });
});

// --------------------------------------------------------------- security

account.post("/account/close", async (c) => {
  const user = requireUser(c);
  const input = await readBody(c, z.object({ password: z.string().min(1, "Enter your password.").max(128), confirm: z.literal(true, { error: "Confirm that you want to close the account." }) }));
  const row = await c.var.db.one<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = ?", user.id);
  if (!row || !(await verifyPassword(row.password_hash, input.password))) throw unauthorized("That password is not correct.");
  await limit(c, "login", user.email);
  const open = await c.var.db.one<{ n: number }>("SELECT COUNT(*) n FROM orders WHERE user_id = ? AND status NOT IN ('completed','cancelled','refunded')", user.id);
  if ((open?.n ?? 0) > 0) throw new AppError(409, "OPEN_ORDERS", "You still have orders in progress. Close the account after they are finished, or contact us.");
  const now = Date.now();
  // Orders stay for accounting, but they no longer point at the person and the profile is scrubbed.
  await c.var.db.batch([
    c.var.db.stmt("UPDATE users SET status = 'closed', email = ?, full_name = 'Closed account', phone = NULL, password_hash = ?, status_reason = 'Closed by the customer', updated_at = ? WHERE id = ?", `closed-${user.id}@invalid.local`, await hashPassword(c.env, crypto.randomUUID()), now, user.id),
    c.var.db.stmt("UPDATE user_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL", now, user.id),
    c.var.db.stmt("DELETE FROM user_addresses WHERE user_id = ?", user.id),
    c.var.db.stmt("DELETE FROM wishlists WHERE user_id = ?", user.id),
  ]);
  return c.json({ ok: true });
});

// ---------------------------------------------------------------- reviews

export const reviews = new Hono<AppEnv>();

/** Items the customer actually received and has not reviewed yet. */
reviews.get("/reviews/eligible", async (c) => {
  const user = requireUser(c);
  const rows = await c.var.db.all<{ order_item_id: string; product_id: string; name: string; slug: string; order_number: string; delivered_at: number | null; created_at: number; image_key: string | null }>(
    `SELECT oi.id order_item_id, oi.product_id, oi.name, p.slug, o.order_number, o.delivered_at, o.created_at, m.object_key image_key
     FROM order_items oi JOIN orders o ON o.id = oi.order_id JOIN products p ON p.id = oi.product_id
     LEFT JOIN media_assets m ON m.id = oi.image_asset_id
     WHERE o.user_id = ? AND o.status IN ('delivered','completed')
       AND NOT EXISTS (SELECT 1 FROM reviews r WHERE r.order_item_id = oi.id)
     ORDER BY o.created_at DESC`, user.id);
  return c.json({ eligible: rows.map((r) => ({ ...r, image: r.image_key ? `/media/${r.image_key}` : null })) });
});

reviews.post("/reviews", async (c) => {
  const user = requireUser(c);
  const input = await readBody(c, z.object({
    orderItemId: z.string().trim().min(3).max(60),
    rating: z.number().int().min(1, "Choose a star rating.").max(5),
    title: z.string().trim().max(100).optional().default(""),
    body: text("Your review", 15, 2000),
    assetIds: z.array(z.string().trim().max(60)).max(4).optional().default([]),
  }));
  await limit(c, "review", user.id);
  const item = await c.var.db.one<{ id: string; product_id: string; order_id: string }>(
    `SELECT oi.id, oi.product_id, oi.order_id FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE oi.id = ? AND o.user_id = ? AND o.status IN ('delivered','completed')`, input.orderItemId, user.id);
  if (!item) throw forbidden("Only a delivered order can be reviewed.", "REVIEW_NOT_ALLOWED");
  const already = await c.var.db.one("SELECT 1 FROM reviews WHERE order_item_id = ?", item.id);
  if (already) throw new AppError(409, "REVIEW_EXISTS", "You already reviewed this item.");
  if (input.assetIds.length) {
    const { assertAssets } = await import("../lib/media");
    await assertAssets(c, input.assetIds, ["review"]);
  }
  const now = Date.now();
  const reviewId = `rev_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
  await c.var.db.batch([
    c.var.db.stmt(
      "INSERT INTO reviews (id, product_id, user_id, order_id, order_item_id, rating, title, body, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,'pending',?,?)",
      reviewId, item.product_id, user.id, item.order_id, item.id, input.rating, input.title, input.body, now, now,
    ),
    ...input.assetIds.map((assetId, i) => c.var.db.stmt("INSERT INTO review_images (id, review_id, asset_id, position) VALUES (?,?,?,?)", `rvi_${crypto.randomUUID().replace(/-/g, "").slice(0, 18)}`, reviewId, assetId, i)),
  ]);
  return c.json({ ok: true, message: "Thank you. Your review appears once we have read it." });
});

/** A customer can withdraw a review they wrote; staff hide the rest in the console. */
reviews.delete("/reviews/:id", async (c) => {
  const user = requireUser(c);
  await c.var.db.run("DELETE FROM reviews WHERE id = ? AND user_id = ? AND status = 'pending'", c.req.param("id"), user.id);
  return c.json({ ok: true });
});

