import type { Ctx } from "../env";
import type { Db } from "../lib/db";
import { keyedHash, newId, randomToken } from "../lib/crypto";
import { badRequest, notFound } from "../lib/errors";
import { readCookie, writeCookie } from "../lib/session";
import { effectivePrice, applyCoupon, deliveryQuote, taxFor } from "./pricing";
import type { ShopSettings } from "../../shared/settings";
import { MAX_LINE_QUANTITY } from "../../shared/domain";

export const CART_COOKIE = "voltra_cart";
const CART_DAYS = 60;

export interface CartRow { id: string; user_id: string | null; coupon_code: string }

interface LineRow {
  variant_id: string; product_id: string; quantity: number; name: string; slug: string; variant_name: string; sku: string;
  condition: "new" | "used"; unit_price: number; compare_at: number | null; stock: number; variant_active: number;
  status: string; category_id: string; category_name: string; category_slug: string; brand: string | null; image_key: string | null;
  sale_ends_at: number | null;
}

export interface CartLine {
  variantId: string; productId: string; quantity: number; name: string; slug: string; variantName: string; sku: string;
  condition: "new" | "used"; unitPrice: number; compareAt: number | null; stock: number; available: boolean;
  category: { id: string; name: string; slug: string }; brand: string | null; image: string | null; lineTotal: number; saleEndsAt: number | null;
}

/** The signed-in customer's cart, else the guest cart named by the cookie. */
export async function findCart(c: Ctx, create = false): Promise<CartRow | null> {
  const { db } = c.var;
  if (c.var.user) {
    const existing = await db.one<CartRow>("SELECT id, user_id, coupon_code FROM carts WHERE user_id = ?", c.var.user.id);
    if (existing) return existing;
    if (!create) return null;
    const id = newId("crt");
    const now = Date.now();
    await db.run("INSERT INTO carts (id, user_id, coupon_code, created_at, updated_at) VALUES (?,?,?,?,?)", id, c.var.user.id, "", now, now);
    return { id, user_id: c.var.user.id, coupon_code: "" };
  }
  const token = readCookie(c, CART_COOKIE);
  if (!token) return create ? createGuestCart(c) : null;
  const hash = await keyedHash(c.env, "cart", token);
  const existing = await db.one<CartRow>("SELECT id, user_id, coupon_code FROM carts WHERE token_hash = ?", hash);
  if (existing) return existing;
  return create ? createGuestCart(c) : null;
}

async function createGuestCart(c: Ctx): Promise<CartRow> {
  const token = randomToken();
  const hash = await keyedHash(c.env, "cart", token);
  const id = newId("crt");
  const now = Date.now();
  await c.var.db.run("INSERT INTO carts (id, token_hash, coupon_code, created_at, updated_at) VALUES (?,?,?,?,?)", id, hash, "", now, now);
  writeCookie(c, CART_COOKIE, token, CART_DAYS * 86_400);
  return { id, user_id: null, coupon_code: "" };
}

/** After sign-in, the guest cart's items move into the customer's own cart and the guest cart is dropped. */
export async function mergeGuestCart(c: Ctx, userId: string): Promise<void> {
  const token = readCookie(c, CART_COOKIE);
  if (!token) return;
  const hash = await keyedHash(c.env, "cart", token);
  const guest = await c.var.db.one<CartRow>("SELECT id, user_id, coupon_code FROM carts WHERE token_hash = ?", hash);
  if (!guest) return;
  const now = Date.now();
  let mine = await c.var.db.one<CartRow>("SELECT id, user_id, coupon_code FROM carts WHERE user_id = ?", userId);
  if (!mine) {
    await c.var.db.run("UPDATE carts SET user_id = ?, token_hash = NULL, updated_at = ? WHERE id = ?", userId, now, guest.id);
    writeCookie(c, CART_COOKIE, "", 0);
    return;
  }
  // Two carts: add the guest quantities to the customer's own, never beyond the stock shown.
  await c.var.db.batch([
    c.var.db.stmt(
      `INSERT INTO cart_items (cart_id, variant_id, quantity, created_at, updated_at)
       SELECT ?1, g.variant_id, g.quantity, ?2, ?2 FROM cart_items g WHERE g.cart_id = ?3
       ON CONFLICT (cart_id, variant_id) DO UPDATE SET quantity = MIN(quantity + excluded.quantity, ${MAX_LINE_QUANTITY}), updated_at = excluded.updated_at`,
      mine.id, now, guest.id,
    ),
    c.var.db.stmt("DELETE FROM carts WHERE id = ?", guest.id),
  ]);
  writeCookie(c, CART_COOKIE, "", 0);
  mine = await c.var.db.one<CartRow>("SELECT id, user_id, coupon_code FROM carts WHERE user_id = ?", userId);
}

export async function cartLines(db: Db, cartId: string): Promise<CartLine[]> {
  const now = Date.now();
  const rows = await db.all<LineRow>(
    `SELECT v.id variant_id, p.id product_id, ci.quantity, p.name, p.slug, v.name variant_name, v.sku, p.condition,
            ${effectivePrice("v", now)} unit_price, v.compare_at_minor compare_at, v.stock, v.is_active variant_active,
            p.status, p.category_id, c.name category_name, c.slug category_slug, b.name brand, m.object_key image_key,
            CASE WHEN v.sale_price_minor IS NOT NULL AND (v.sale_starts_at IS NULL OR v.sale_starts_at <= ${now}) AND (v.sale_ends_at IS NULL OR v.sale_ends_at > ${now}) THEN v.sale_ends_at ELSE NULL END sale_ends_at
     FROM cart_items ci
     JOIN product_variants v ON v.id = ci.variant_id
     JOIN products p ON p.id = v.product_id
     JOIN categories c ON c.id = p.category_id
     LEFT JOIN brands b ON b.id = p.brand_id
     LEFT JOIN media_assets m ON m.id = COALESCE(v.image_asset_id, p.primary_image_id)
     WHERE ci.cart_id = ?
     ORDER BY ci.created_at`,
    cartId,
  );
  return rows.map((r) => ({
    variantId: r.variant_id, productId: r.product_id, quantity: r.quantity, name: r.name, slug: r.slug,
    variantName: r.variant_name, sku: r.sku, condition: r.condition, unitPrice: r.unit_price, compareAt: r.compare_at,
    stock: r.stock, available: r.variant_active === 1 && r.status === "published" && r.stock >= r.quantity,
    category: { id: r.category_id, name: r.category_name, slug: r.category_slug }, brand: r.brand,
    image: r.image_key ? `/media/${r.image_key}` : null, lineTotal: r.unit_price * r.quantity, saleEndsAt: r.sale_ends_at,
  }));
}

export interface CartQuote {
  lines: CartLine[];
  subtotal: number;
  discount: number;
  deliveryFee: number;
  tax: number;
  total: number;
  itemCount: number;
  coupon: { id: string; code: string; description: string; discount: number; message: string } | null;
  couponError: string | null;
  issues: string[];
  delivery: Awaited<ReturnType<typeof deliveryQuote>>;
  deliveryZone: { id: string; name: string; minDays: number; maxDays: number } | null;
  paymentAdvance: number;
}

/** Everything the basket costs, calculated from database prices only. */
export async function quoteCart(
  c: Ctx, cart: CartRow | null,
  options: { district?: string; method?: "courier" | "pickup"; couponCode?: string; shop: ShopSettings },
): Promise<CartQuote> {
  const lines = cart ? await cartLines(c.var.db, cart.id) : [];
  const subtotal = lines.reduce((sum, l) => sum + l.lineTotal, 0);
  const issues = lines.flatMap((l) => {
    if (l.condition === "used" && l.quantity > l.stock) return [`${l.name} has only ${l.stock} left.`];
    if (l.stock < l.quantity) return [`${l.name} has only ${l.stock} left.`];
    if (!l.available) return [`${l.name} is no longer available. Remove it to continue.`];
    return [];
  });
  const method = options.method ?? "courier";
  const delivery = method === "pickup"
    ? { options: [], pickup: { enabled: options.shop.delivery.pickupEnabled, fee: 0 } }
    : await deliveryQuote(c.var.db, options.shop, options.district ?? "", subtotal);
  const chosen = method === "pickup" ? null : delivery.options[0] ?? null;
  if (method === "courier" && !chosen) {
    // A quote must never show free delivery for a district the shop cannot reach.
    issues.push(options.district ? "We do not deliver to that district yet. Choose store pickup, or contact us and we will arrange it." : "Choose a district so we can price the delivery.");
  }
  const deliveryFee = method === "pickup" ? 0 : chosen?.fee ?? 0;

  const buyerKey = c.var.user?.id ?? cart?.id ?? "guest";
  const code = options.couponCode ?? cart?.coupon_code ?? "";
  const { coupon, error } = await applyCoupon(
    c.var.db, code, lines.map((l) => ({ productId: l.productId, categoryId: l.category.id, lineTotal: l.lineTotal })), subtotal, buyerKey,
  );
  const discount = coupon?.discount ?? 0;
  const tax = taxFor(options.shop, Math.max(0, subtotal - discount));
  const total = Math.max(0, subtotal - discount + tax + deliveryFee);
  return {
    lines, subtotal, discount, deliveryFee, tax, total,
    itemCount: lines.reduce((sum, l) => sum + l.quantity, 0),
    coupon: coupon ? { id: coupon.coupon.id, code: coupon.coupon.code, description: coupon.coupon.description, discount, message: coupon.message } : null,
    couponError: error,
    issues,
    delivery,
    deliveryZone: chosen ? { id: chosen.id, name: chosen.name, minDays: chosen.minDays, maxDays: chosen.maxDays } : null,
    paymentAdvance: advanceFor(options.shop, total, deliveryFee),
  };
}

/** How much the shop asks for before shipping, from Shop Settings. Never more than the total. */
export function advanceFor(shop: ShopSettings, total: number, deliveryFee: number): number {
  const cfg = shop.payments.cod;
  const mode = cfg.advanceMode;
  if (mode === "none") return 0;
  if (mode === "delivery_charge") return Math.min(deliveryFee, total);
  if (mode === "full") return total;
  return Math.min(Math.max(0, cfg.advanceAmount), total);
}

export async function setQuantity(c: Ctx, variantId: string, quantity: number): Promise<CartRow> {
  const cart = (await findCart(c, true))!;
  const variant = await c.var.db.one<{ id: string; stock: number; is_active: number; status: string }>(
    "SELECT v.id, v.stock, v.is_active, p.status FROM product_variants v JOIN products p ON p.id = v.product_id WHERE v.id = ?", variantId);
  if (!variant || variant.is_active !== 1 || variant.status !== "published") throw notFound("That product");
  const now = Date.now();
  if (quantity <= 0) {
    await c.var.db.run("DELETE FROM cart_items WHERE cart_id = ? AND variant_id = ?", cart.id, variantId);
  } else {
    if (quantity > MAX_LINE_QUANTITY) throw badRequest(`You can order at most ${MAX_LINE_QUANTITY} of one item.`, "QUANTITY_LIMIT");
    if (variant.stock < quantity) throw badRequest(variant.stock > 0 ? `Only ${variant.stock} left in stock.` : "That item is out of stock.", "OUT_OF_STOCK");
    await c.var.db.run(
      `INSERT INTO cart_items (cart_id, variant_id, quantity, created_at, updated_at) VALUES (?,?,?,?,?)
       ON CONFLICT (cart_id, variant_id) DO UPDATE SET quantity = excluded.quantity, updated_at = excluded.updated_at`,
      cart.id, variantId, quantity, now, now,
    );
  }
  await c.var.db.run("UPDATE carts SET updated_at = ? WHERE id = ?", now, cart.id);
  return cart;
}

export const clearCart = (db: Db, cartId: string): D1PreparedStatement[] => [
  db.stmt("DELETE FROM cart_items WHERE cart_id = ?", cartId),
  db.stmt("UPDATE carts SET coupon_code = '', updated_at = ? WHERE id = ?", Date.now(), cartId),
];
