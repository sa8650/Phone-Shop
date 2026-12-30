import {
  CAN_REVIEW, CANCELLABLE_BY_CUSTOMER, DELIVERY_METHOD_LABEL, ORDER_STATUS_LABEL, ORDER_TRANSITIONS, PAYMENT_METHOD_LABEL, PRE_DISPATCH,
  RELEASES_STOCK, RETURN_REASONS, RETURN_WINDOW_START, formatMoney, type DeliveryMethod, type OrderStatus,
  type PaymentStatus,
} from "../../shared/domain";
import type { Ctx } from "../env";
import { findPaymentMethod, parseRequirements, toPublicMethod, type PublicPaymentMethod } from "./payments";
import { keyedHash, newId, randomCode, safeEqualText } from "../lib/crypto";
import type { Db } from "../lib/db";
import { background, describeStatus, sendEmail, templates } from "../lib/email";
import { AppError, badRequest, conflict, notFound } from "../lib/errors";
import { notifyStaffStmt, notifyStmt } from "../lib/notify";
import { advanceFor, clearCart, findCart, quoteCart, type CartQuote } from "./cart";
import { applyCoupon, couponGuardStatement, couponIncrementStatement, couponUseStatement } from "./pricing";
import { getSettings } from "../lib/settings";

export interface PlaceOrderInput {
  idempotencyKey: string;
  fullName: string;
  phone: string;
  email: string;
  division: string;
  district: string;
  area: string;
  addressLine: string;
  postalCode: string;
  notes: string;
  deliveryMethod: DeliveryMethod;
  paymentMethod: string;
  couponCode: string;
  expectedTotal: number;
  paymentReference: string;
  paymentSender: string;
  paymentProofAssetId: string;
}

export interface PlacedOrder { orderId: string; orderNumber: string; accessToken: string | null; duplicate: boolean }

const ORDER_PATH = (number: string, token: string | null) => `/orders/${number}${token ? `?token=${token}` : ""}`;

/** Order numbers are readable and unique: prefix, date, and a random tail that is retried on collision. */
const newOrderNumber = (prefix: string, now: number): string =>
  `${prefix}-${new Date(now).toISOString().slice(2, 10).replace(/-/g, "")}-${randomCode(4)}`;

/** Statement that moves stock only when enough is left. `CHECK (stock >= 0)` backs it up in the schema. */
const decrementStock = (db: Db, variantId: string, quantity: number, now: number): D1PreparedStatement =>
  db.stmt("UPDATE product_variants SET stock = stock - ?, updated_at = ? WHERE id = ? AND stock >= ? AND is_active = 1", quantity, now, variantId, quantity);

const stockMovement = (db: Db, variantId: string, orderId: string, delta: number, reason: string, actorId: string | null, now: number): D1PreparedStatement =>
  db.stmt(
    `INSERT INTO inventory_movements (id, variant_id, order_id, delta, reason, balance_after, actor_id, note, created_at)
     VALUES (?,?,?,?,?,(SELECT stock FROM product_variants WHERE id = ?),?,?,?)`,
    newId("mov"), variantId, orderId, delta, reason, variantId, actorId, "", now,
  );

/** Restores the stock of an order exactly once. Safe to call twice: the order flag and the unique index both guard it. */
export const releaseStockStatements = (db: Db, orderId: string, reason: "cancelled" | "returned", actorId: string | null, now: number): D1PreparedStatement[] => [
  db.stmt(
    `UPDATE product_variants SET stock = stock + (SELECT SUM(oi.quantity) FROM order_items oi WHERE oi.order_id = ?1 AND oi.variant_id = product_variants.id), updated_at = ?2
     WHERE EXISTS (SELECT 1 FROM orders WHERE id = ?1 AND stock_released = 0)
       AND EXISTS (SELECT 1 FROM order_items WHERE order_id = ?1 AND variant_id = product_variants.id)`,
    orderId, now,
  ),
  db.stmt(
    `INSERT INTO inventory_movements (id, variant_id, order_id, delta, reason, balance_after, actor_id, note, created_at)
     SELECT 'mov_' || lower(hex(randomblob(11))), v.id, ?1, oi.quantity, ?2, v.stock, ?3, '', ?4
     FROM order_items oi JOIN product_variants v ON v.id = oi.variant_id
     WHERE oi.order_id = ?1 AND EXISTS (SELECT 1 FROM orders WHERE id = ?1 AND stock_released = 0)`,
    orderId, reason, actorId, now,
  ),
  db.stmt("UPDATE orders SET stock_released = 1 WHERE id = ? AND stock_released = 0", orderId),
  recomputeProductsForOrder(db, orderId, now),
];

/** Keeps the numbers the shop lists from (price range, total stock) in step with the variants. */
export const recomputeProductsForOrder = (db: Db, orderId: string, now: number): D1PreparedStatement =>
  db.stmt(
    `UPDATE products SET
       min_price_minor = COALESCE((SELECT MIN(CASE WHEN v.sale_price_minor IS NOT NULL AND (v.sale_starts_at IS NULL OR v.sale_starts_at <= ?2) AND (v.sale_ends_at IS NULL OR v.sale_ends_at > ?2) THEN v.sale_price_minor ELSE v.price_minor END) FROM product_variants v WHERE v.product_id = products.id AND v.is_active = 1), 0),
       max_price_minor = COALESCE((SELECT MAX(CASE WHEN v.sale_price_minor IS NOT NULL AND (v.sale_starts_at IS NULL OR v.sale_starts_at <= ?2) AND (v.sale_ends_at IS NULL OR v.sale_ends_at > ?2) THEN v.sale_price_minor ELSE v.price_minor END) FROM product_variants v WHERE v.product_id = products.id AND v.is_active = 1), 0),
       total_stock = COALESCE((SELECT SUM(v.stock) FROM product_variants v WHERE v.product_id = products.id AND v.is_active = 1), 0),
       updated_at = ?2
     WHERE id IN (SELECT product_id FROM order_items WHERE order_id = ?1 AND product_id IS NOT NULL)`,
    orderId, now,
  );

export const recomputeProductsForVariants = (db: Db, variantIds: string[], now: number): D1PreparedStatement =>
  db.stmt(
    `UPDATE products SET
       min_price_minor = COALESCE((SELECT MIN(CASE WHEN v.sale_price_minor IS NOT NULL AND (v.sale_starts_at IS NULL OR v.sale_starts_at <= ?2) AND (v.sale_ends_at IS NULL OR v.sale_ends_at > ?2) THEN v.sale_price_minor ELSE v.price_minor END) FROM product_variants v WHERE v.product_id = products.id AND v.is_active = 1), 0),
       max_price_minor = COALESCE((SELECT MAX(CASE WHEN v.sale_price_minor IS NOT NULL AND (v.sale_starts_at IS NULL OR v.sale_starts_at <= ?2) AND (v.sale_ends_at IS NULL OR v.sale_ends_at > ?2) THEN v.sale_price_minor ELSE v.price_minor END) FROM product_variants v WHERE v.product_id = products.id AND v.is_active = 1), 0),
       total_stock = COALESCE((SELECT SUM(v.stock) FROM product_variants v WHERE v.product_id = products.id AND v.is_active = 1), 0),
       updated_at = ?2
     WHERE id IN (SELECT product_id FROM product_variants WHERE id IN (${variantIds.map(() => "?").join(",") || "''"}))`,
    now, now, ...variantIds,
  );

export const orderEvent = (db: Db, orderId: string, type: string, from: string, to: string, message: string, actorId: string | null, actorKind: "customer" | "staff" | "system", now = Date.now()): D1PreparedStatement =>
  db.stmt(
    "INSERT INTO order_events (id, order_id, type, from_status, to_status, message, actor_id, actor_kind, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
    newId("oev"), orderId, type, from, to, message.slice(0, 400), actorId, actorKind, now,
  );

const paymentStatusFor = (method: string, advance: number, reference: string): PaymentStatus => {
  if (method === "cod") {
    if (advance <= 0) return "cod_due";
    return reference ? "awaiting_verification" : "unpaid";
  }
  return reference ? "awaiting_verification" : "unpaid";
};

// --------------------------------------------------------------- placing an order

export async function placeOrder(c: Ctx, input: PlaceOrderInput): Promise<PlacedOrder> {
  const { db } = c.var;
  const { shop } = await getSettings(db);
  const cart = await findCart(c);
  if (!cart) throw badRequest("Your cart is empty.", "CART_EMPTY");
  const checkoutKey = `${cart.id}:${input.idempotencyKey}`;
  const existing = await db.one<{ id: string; order_number: string }>("SELECT id, order_number FROM orders WHERE checkout_key = ?", checkoutKey);
  if (existing) return { orderId: existing.id, orderNumber: existing.order_number, accessToken: c.var.user ? null : await guestOrderToken(c, existing.order_number), duplicate: true };

  if (input.deliveryMethod === "pickup" && !shop.delivery.pickupEnabled) throw conflict("Store pickup is not available right now.", "PICKUP_UNAVAILABLE");
  const methodCode = input.paymentMethod.trim().toLowerCase();
  const method = methodCode === "cod" ? null : await findPaymentMethod(db, methodCode);
  const methodEnabled = methodCode === "cod" ? shop.payments.cod.enabled : Boolean(method?.is_active);
  if (!methodEnabled) throw conflict("That payment method is not available right now.", "PAYMENT_METHOD_UNAVAILABLE");
  const methodLabel = methodCode === "cod" ? PAYMENT_METHOD_LABEL.cod : method!.label;
  const requirements = method ? parseRequirements(method.requirements).filter((item) => item !== "proof" || shop.payments.allowCustomerPaymentProof) : [];

  const quote = await quoteCart(c, cart, { district: input.district, method: input.deliveryMethod, couponCode: input.couponCode, shop });
  if (!quote.lines.length) throw badRequest("Your cart is empty.", "CART_EMPTY");
  if (quote.issues.length) throw conflict(quote.issues[0]!, "CART_ISSUES", { issues: quote.issues });
  if (input.couponCode && quote.couponError) throw conflict(quote.couponError, "COUPON_UNAVAILABLE");
  if (input.deliveryMethod === "courier" && !quote.delivery.options.length) throw conflict("We do not deliver to that district yet. Choose store pickup or contact us.", "ZONE_UNAVAILABLE");
  if (input.expectedTotal !== quote.total) throw conflict("Prices or delivery charges changed. Review the updated total before ordering.", "TOTAL_CHANGED", { total: quote.total });

  const couponId = quote.coupon?.id ?? "";
  const advance = quote.paymentAdvance;
  if (requirements.includes("reference") && !input.paymentReference.trim()) {
    throw new AppError(422, "VALIDATION", `Enter the ${method?.label ?? "payment"} transaction or reference ID.`, { fields: { paymentReference: "Enter the transaction or reference ID shown in your payment receipt." } });
  }
  if (advance > 0 && !input.paymentReference.trim()) {
    throw new AppError(422, "VALIDATION", "Enter the transaction ID of the advance payment.", { fields: { paymentReference: "Enter the transaction ID of the advance payment." } });
  }
  if (requirements.includes("senderNumber") && input.paymentSender.trim().length < 6) {
    throw new AppError(422, "VALIDATION", "Enter the wallet or account number you paid from.", { fields: { paymentSender: "Enter the number the money was sent from." } });
  }
  if (requirements.includes("proof") && !c.var.user?.emailVerified) {
    throw new AppError(422, "VALIDATION", "Sign in with a verified email to use this payment method, or choose another method.");
  }
  if (requirements.includes("proof") && !input.paymentProofAssetId) {
    throw new AppError(422, "VALIDATION", "Attach a screenshot of the payment receipt.", { fields: { paymentProofAssetId: "Attach the receipt image." } });
  }
  const paymentStatus = paymentStatusFor(methodCode, advance, input.paymentReference);

  const now = Date.now();
  const orderId = newId("ord");
  const orderNumber = newOrderNumber(shop.orders.orderPrefix || "VL", now);
  const accessToken = c.var.user ? null : await guestOrderToken(c, orderNumber);
  const buyerId = c.var.user?.id ?? null;

  // 1. Reserve stock. Every decrement is guarded; a short line aborts before any order row exists.
  const reservations = quote.lines.map((l) => decrementStock(db, l.variantId, l.quantity, now));
  const reservationResults = await db.batch(reservations);
  const shortIdx = reservationResults.findIndex((r) => (r.meta.changes ?? 0) === 0);
  if (shortIdx !== -1) {
    // Put back what did succeed, so no stock is lost to an order that never happened.
    const restore = quote.lines.slice(0, shortIdx).map((l) => db.stmt("UPDATE product_variants SET stock = stock + ?, updated_at = ? WHERE id = ?", l.quantity, now, l.variantId));
    await db.batch(restore);
    throw conflict(`${quote.lines[shortIdx]!.name} just sold out. Review your cart and try again.`, "INSUFFICIENT_STOCK");
  }

  const items = quote.lines.map((l) => ({ id: newId("itm"), ...l }));
  const itemsJson = JSON.stringify(items.map((i) => ({ id: i.id, v: i.variantId, q: i.quantity, u: i.unitPrice })));
  try {
    const statements: D1PreparedStatement[] = [
      db.stmt("INSERT INTO counters (key, value) VALUES ('invoice', ?) ON CONFLICT (key) DO UPDATE SET value = value + 1", shop.orders.nextInvoiceNumber),
      db.stmt(
        `INSERT INTO orders (id, order_number, invoice_number, checkout_key, guest_access_hash, cart_id, user_id, status, payment_status, payment_method, payment_method_label,
           customer_name, phone, email, division, district, area, address_line, postal_code, notes, delivery_method, delivery_zone_id, delivery_fee_minor,
           subtotal_minor, discount_minor, tax_minor, total_minor, advance_expected_minor, coupon_id, coupon_code, placed_ip_hash, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        orderId, orderNumber, "", checkoutKey, null, cart.id, buyerId,
        shop.orders.confirmCodAutomatically && methodCode === "cod" && advance === 0 ? "confirmed" : "pending",
        paymentStatus, methodCode, methodLabel,
        input.fullName, input.phone, input.email, input.division, input.district, input.area, input.addressLine, input.postalCode, input.notes,
        input.deliveryMethod, quote.deliveryZone?.id ?? null, quote.deliveryFee,
        quote.subtotal, quote.discount, quote.tax, quote.total, advance, quote.coupon ? quote.coupon.code : "", quote.coupon ? quote.coupon.code : "",
        c.var.ipHash, now, now,
      ),
      // The invoice number comes from the counter, read inside the same transaction.
      db.stmt("UPDATE orders SET invoice_number = (SELECT ? || '-' || printf('%06d', value) FROM counters WHERE key = 'invoice') WHERE id = ?", shop.orders.invoicePrefix || "INV", orderId),
      // Items are written from the database's own prices, never from the request body.
      db.stmt(
        `INSERT INTO order_items (id, order_id, product_id, variant_id, product_slug, name, variant_name, sku, condition, unit_price_minor, quantity, line_total_minor, image_asset_id, spec_summary)
         SELECT j.value->>'id', ?1, p.id, v.id, p.slug, p.name, v.name, v.sku, p.condition, j.value->>'u', j.value->>'q', (j.value->>'u') * (j.value->>'q'),
                COALESCE(v.image_asset_id, p.primary_image_id),
                COALESCE((SELECT group_concat(CASE WHEN ps.value <> '' THEN ps.value END, ' · ') FROM (SELECT value FROM product_specs WHERE product_id = p.id ORDER BY key LIMIT 4) ps), '')
         FROM json_each(?2) j JOIN product_variants v ON v.id = j.value->>'v' JOIN products p ON p.id = v.product_id
         WHERE p.status = 'published'`,
        orderId, itemsJson,
      ),
      // Fails the whole batch when any item was not written at the agreed price.
      db.stmt("UPDATE orders SET status = status WHERE id = ? AND subtotal_minor = (SELECT COALESCE(SUM(line_total_minor), 0) FROM order_items WHERE order_id = ?) AND ? = (SELECT COUNT(*) FROM order_items WHERE order_id = ?)", orderId, orderId, items.length, orderId),
      db.stmt("DELETE FROM orders WHERE id = ? AND NOT EXISTS (SELECT 1 FROM order_items WHERE order_id = ?)", orderId, orderId),
      ...quote.lines.map((l) => stockMovement(db, l.variantId, orderId, -l.quantity, "order_reserved", buyerId, now)),
      db.stmt("UPDATE products SET sold_count = sold_count + (SELECT SUM(quantity) FROM order_items WHERE order_id = ? AND product_id = products.id) WHERE id IN (SELECT product_id FROM order_items WHERE order_id = ?)", orderId, orderId),
      recomputeProductsForOrder(db, orderId, now),
      orderEvent(db, orderId, "placed", "", "pending", "Order placed by the customer", buyerId, buyerId ? "customer" : "customer", now),
      ...(quote.coupon ? [
        couponUseStatement(db, couponId, orderId, buyerId, quote.discount, now, input.phone),
        couponIncrementStatement(db, couponId, now),
        couponGuardStatement(db, orderId, couponId),
      ] : []),
      ...clearCart(db, cart.id),
      ...(advance > 0 || input.paymentReference ? [
        db.stmt(
          `INSERT INTO payments (id, order_id, method, kind, amount_minor, status, reference, sender_number, proof_asset_id, note, created_at, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
          newId("pay"), orderId, methodCode, advance > 0 ? "advance" : "balance",
          advance > 0 ? advance : quote.total,
          input.paymentReference ? "awaiting_verification" : "awaiting_verification",
          input.paymentReference.toUpperCase(), input.paymentSender, input.paymentProofAssetId || null, "", now, now,
        ),
      ] : []),
      notifyStaffStmt(db, "orders.view", {
        kind: "order_new", title: `New order ${orderNumber}`,
        body: `${quote.itemCount} item(s), ${formatMoney(quote.total)}, ${methodLabel}`,
        link: `/console/orders/${orderId}`,
      }),
      ...(buyerId ? [notifyStmt(db, buyerId, "customer", { kind: "order_placed", title: `Order ${orderNumber} received`, body: "We will confirm it shortly.", link: `/orders/${orderNumber}` })] : []),
    ];
    await db.batch(statements);
  } catch (err) {
    // The order was not written, so the reservation must not stand.
    await db.batch(quote.lines.map((l) => db.stmt("UPDATE product_variants SET stock = stock + ?, updated_at = ? WHERE id = ?", l.quantity, now, l.variantId)));
    const message = err instanceof Error ? err.message : "";
    if (/UNIQUE/i.test(message) && /checkout_key/.test(message)) {
      const duplicate = await db.one<{ id: string; order_number: string }>("SELECT id, order_number FROM orders WHERE checkout_key = ?", checkoutKey);
      if (duplicate) return { orderId: duplicate.id, orderNumber: duplicate.order_number, accessToken: await guestOrderToken(c, duplicate.order_number), duplicate: true };
    }
    if (/coupon_uses|counter/i.test(message)) throw conflict("This coupon can no longer be used. Remove it and order again.", "COUPON_UNAVAILABLE");
    throw err;
  }

  await alertLowStock(c, orderId);
  background(c, async () => {
    const rows: [string, string][] = [
      ["Items", String(quote.itemCount)],
      ["Subtotal", formatMoney(quote.subtotal)],
      ...(quote.discount ? [["Coupon", `- ${formatMoney(quote.discount)}`] as [string, string]] : []),
      ["Delivery", quote.deliveryFee ? formatMoney(quote.deliveryFee) : "Free"],
      ...(quote.tax ? [["Tax", formatMoney(quote.tax)] as [string, string]] : []),
      ["Total", formatMoney(quote.total)],
      ["Payment", methodLabel],
      ...(advance ? [["Advance due now", formatMoney(advance)] as [string, string]] : []),
    ];
    const to = input.email || c.var.user?.email;
    if (to) await sendEmail(c, { to, template: templates.orderPlaced(input.fullName, orderNumber, rows, ORDER_PATH(orderNumber, accessToken)), userId: buyerId, orderId });
    await sendEmail(c, { to: shop.business.supportEmail || (await getSettings(db)).site.email.senderEmail, template: templates.newOrder(orderNumber, rows, `/console/orders/${orderId}`), orderId });
  });
  return { orderId, orderNumber, accessToken, duplicate: false };
}

async function alertLowStock(c: Ctx, orderId: string): Promise<void> {
  const { shop } = await getSettings(c.var.db);
  const low = await c.var.db.all<{ name: string; variant: string; stock: number; threshold: number }>(
    `SELECT p.name, v.name variant, v.stock, COALESCE(v.low_stock_threshold, ?) threshold
     FROM order_items oi JOIN product_variants v ON v.id = oi.variant_id JOIN products p ON p.id = v.product_id
     WHERE oi.order_id = ? AND v.stock <= COALESCE(v.low_stock_threshold, ?)`,
    shop.inventory.lowStockThreshold, orderId, shop.inventory.lowStockThreshold,
  );
  if (!low.length) return;
  await c.var.db.batch(low.map((l) => notifyStaffStmt(c.var.db, "inventory.manage", {
    kind: "stock_low",
    title: l.stock > 0 ? `Low stock: ${l.name}` : `Out of stock: ${l.name}`,
    body: `${l.variant} · ${l.stock} left`,
    link: "/console/inventory",
  })));
}

// ------------------------------------------------------------------ order access

export const orderAccessTokenHeader = "x-order-token";

/**
 * A guest order is opened with a token derived from the order number and SESSION_SECRET. It is
 * checked by recomputing it, so nothing has to be stored and an old email link keeps working.
 */
export const guestOrderToken = (c: Ctx, orderNumber: string): Promise<string> => keyedHash(c.env, "order-access", orderNumber);

export interface OrderRow {
  id: string; order_number: string; invoice_number: string; user_id: string | null; status: OrderStatus; payment_status: PaymentStatus;
  payment_method: string; payment_method_label: string; customer_name: string; phone: string; email: string; division: string;
  district: string; area: string; address_line: string; postal_code: string; notes: string; delivery_method: DeliveryMethod;
  delivery_fee_minor: number; subtotal_minor: number; discount_minor: number; tax_minor: number; total_minor: number; advance_expected_minor: number;
  coupon_code: string; cancel_reason: string; cancel_note: string; created_at: number; updated_at: number; delivered_at: number | null; completed_at: number | null;
  guest_access_hash: string | null; stock_released: number;
}

/** Loads an order and proves the caller may see it: its owner, staff with permission, or a guest with the order token. */
export async function loadOrderFor(c: Ctx, key: string, permission = "orders.view"): Promise<OrderRow> {
  const byId = key.startsWith("ord_");
  const order = await c.var.db.one<OrderRow>(`SELECT * FROM orders WHERE ${byId ? "id" : "order_number"} = ?`, key);
  if (!order) throw notFound("That order");
  const staff = Boolean(c.var.user?.permissions?.length) && (c.var.user?.permissions?.includes("*") || c.var.user?.permissions?.includes(permission));
  if (staff) return order;
  if (order.user_id && c.var.user?.id === order.user_id) return order;
  const token = c.req.header(orderAccessTokenHeader) ?? c.req.query("token") ?? "";
  if (!c.var.user && token && safeEqualText(token, await guestOrderToken(c, order.order_number))) return order;
  throw new AppError(401, "ORDER_ACCESS", "Open this order from your account, or with the link we emailed you.");
}

/** Order details for the customer or for staff. Private notes stay behind a permission. */
export async function orderDetail(c: Ctx, order: OrderRow, options: { staff: boolean }) {
  const [items, events, payments, deliveries, returns] = await Promise.all([
    c.var.db.all<{ id: string; product_id: string; variant_id: string; product_slug: string; name: string; variant_name: string; sku: string; condition: string; unit_price_minor: number; quantity: number; line_total_minor: number; image_key: string | null; spec_summary: string }>(
      `SELECT oi.*, m.object_key image_key FROM order_items oi LEFT JOIN media_assets m ON m.id = oi.image_asset_id WHERE oi.order_id = ? ORDER BY oi.rowid`, order.id),
    c.var.db.all<{ id: string; type: string; from_status: string; to_status: string; message: string; actor_kind: string; created_at: number; actor: string | null }>(
      `SELECT e.id, e.type, e.from_status, e.to_status, e.message, e.actor_kind, e.created_at, u.full_name actor
       FROM order_events e LEFT JOIN users u ON u.id = e.actor_id WHERE e.order_id = ? ORDER BY e.created_at`, order.id),
    c.var.db.all<{ id: string; method: string; kind: string; amount_minor: number; status: string; reference: string; sender_number: string; proof_asset_id: string | null; note: string; rejection_reason: string; created_at: number; verified_at: number | null }>(
      "SELECT id, method, kind, amount_minor, status, reference, sender_number, proof_asset_id, note, rejection_reason, created_at, verified_at FROM payments WHERE order_id = ? ORDER BY created_at", order.id),
    c.var.db.all<{ id: string; courier_name: string; consignment_number: string; tracking_url: string; status: string; shipped_at: number | null; delivered_at: number | null; note: string; fee_minor: number }>(
      "SELECT id, courier_name, consignment_number, tracking_url, status, shipped_at, delivered_at, note, fee_minor FROM deliveries WHERE order_id = ? ORDER BY created_at DESC", order.id),
    c.var.db.all<{ id: string; order_item_id: string; reason: string; details: string; status: string; refund_amount_minor: number; decision_note: string; created_at: number }>(
      "SELECT id, order_item_id, reason, details, status, refund_amount_minor, decision_note, created_at FROM return_requests WHERE order_id = ? ORDER BY created_at DESC", order.id),
  ]);
  const reviewed = await c.var.db.all<{ order_item_id: string }>("SELECT order_item_id FROM reviews WHERE order_id = ?", order.id);
  const { shop } = await getSettings(c.var.db);
  const methodRow = order.payment_method === "cod" ? null : await findPaymentMethod(c.var.db, order.payment_method);
  const paymentMethodDetails: PublicPaymentMethod | null = methodRow ? toPublicMethod(methodRow, shop.payments.allowCustomerPaymentProof) : null;
  const paidVerified = payments.filter((p) => p.status === "verified" || p.status === "collected").reduce((sum, p) => sum + p.amount_minor, 0);
  const refunded = payments.filter((p) => p.kind === "refund").reduce((sum, p) => sum + p.amount_minor, 0);
  return {
    paymentMethodDetails,
    order: {
      id: order.id, number: order.order_number, invoice: order.invoice_number, status: order.status, statusLabel: ORDER_STATUS_LABEL[order.status],
      paymentStatus: order.payment_status, paymentMethod: order.payment_method, paymentMethodLabel: order.payment_method_label,
      placedAt: order.created_at, updatedAt: order.updated_at, deliveredAt: order.delivered_at, completedAt: order.completed_at,
      notes: order.notes, deliveryMethod: order.delivery_method, deliveryMethodLabel: DELIVERY_METHOD_LABEL[order.delivery_method],
      deliveryFee: order.delivery_fee_minor, subtotal: order.subtotal_minor, discount: order.discount_minor, tax: order.tax_minor,
      total: order.total_minor, advanceExpected: order.advance_expected_minor, couponCode: order.coupon_code,
      cancelReason: order.cancel_reason, cancelNote: order.cancel_note,
      paidVerified, refunded,
      canCancel: PRE_DISPATCH.includes(order.status) && order.status !== "cancelled",
      canReview: CAN_REVIEW.includes(order.status),
      canRequestReturn: RETURN_WINDOW_START.includes(order.status),
      nextStatuses: options.staff ? ORDER_TRANSITIONS[order.status] : [],
      customer: options.staff ? { name: order.customer_name, phone: order.phone, email: order.email, address: order.address_line, district: order.district, area: order.area, division: order.division, postalCode: order.postal_code } : null,
    },
    items: items.map((i) => ({
      id: i.id, productId: i.product_id, variantId: i.variant_id, slug: i.product_slug, name: i.name, variantName: i.variant_name, sku: i.sku,
      condition: i.condition, unitPrice: i.unit_price_minor, quantity: i.quantity, lineTotal: i.line_total_minor,
      image: i.image_key ? `/media/${i.image_key}` : null, specs: i.spec_summary, reviewed: reviewed.some((r) => r.order_item_id === i.id),
    })),
    events: events.map((e) => ({ id: e.id, type: e.type, from: e.from_status, to: e.to_status, message: e.message, actorKind: e.actor_kind, actor: e.actor, at: e.created_at })),
    payments: payments.map((p) => ({ ...p, proofUrl: options.staff && p.proof_asset_id ? `/api/admin/media/${p.proof_asset_id}` : null })),
    deliveries,
    returns: returns.map((r) => ({ ...r, reasonLabel: RETURN_REASONS[r.reason] ?? r.reason })),
  };
}

export type OrderDetail = Awaited<ReturnType<typeof orderDetail>>;

// ---------------------------------------------------------------- order changes

export async function changeStatus(c: Ctx, order: OrderRow, to: OrderStatus, note: string): Promise<void> {
  if (order.status === to) throw conflict(`The order is already ${ORDER_STATUS_LABEL[to].toLowerCase()}.`, "SAME_STATUS");
  const allowed = ORDER_TRANSITIONS[order.status] ?? [];
  if (!allowed.includes(to)) {
    throw conflict(`An order that is ${ORDER_STATUS_LABEL[order.status].toLowerCase()} cannot become ${ORDER_STATUS_LABEL[to].toLowerCase()}.`, "INVALID_TRANSITION");
  }
  const now = Date.now();
  const statements = [
    c.var.db.stmt(
      "UPDATE orders SET status = ?, updated_at = ?, confirmed_at = CASE WHEN ? = 'confirmed' AND confirmed_at IS NULL THEN ? ELSE confirmed_at END, delivered_at = CASE WHEN ? = 'delivered' AND delivered_at IS NULL THEN ? ELSE delivered_at END, completed_at = CASE WHEN ? = 'completed' AND completed_at IS NULL THEN ? ELSE completed_at END WHERE id = ? AND status = ?",
      to, now, to, now, to, now, to, now, order.id, order.status,
    ),
    orderEvent(c.var.db, order.id, "status", order.status, to, note, c.var.user?.id ?? null, "staff", now),
    ...(RELEASES_STOCK.includes(to) ? releaseStockStatements(c.var.db, order.id, to === "cancelled" ? "cancelled" : "returned", c.var.user?.id ?? null, now) : []),
    ...(order.user_id ? [notifyStmt(c.var.db, order.user_id, "customer", { kind: "order_status", title: `Order ${order.order_number}: ${ORDER_STATUS_LABEL[to]}`, body: note, link: `/orders/${order.order_number}` })] : []),
  ];
  const results = await c.var.db.batch(statements);
  if ((results[0]?.meta.changes ?? 0) === 0) throw conflict("The order changed while you were looking at it. Reload and try again.", "STALE_ORDER");
  await c.var.db.run("UPDATE products SET updated_at = ? WHERE id IN (SELECT product_id FROM order_items WHERE order_id = ?)", now, order.id);
  background(c, async () => {
    if (!order.email) return;
    await sendEmail(c, {
      to: order.email, orderId: order.id, userId: order.user_id,
      template: templates.orderUpdate(order.customer_name, order.order_number, ORDER_STATUS_LABEL[to], [["Status", ORDER_STATUS_LABEL[to]], ["Total", formatMoney(order.total_minor)]], ORDER_PATH(order.order_number, null)),
    });
  });
}

export async function cancelOrder(c: Ctx, order: OrderRow, reason: string, note: string, by: "customer" | "staff"): Promise<void> {
  if (order.status === "cancelled") throw conflict("This order is already cancelled.", "ALREADY_CANCELLED");
  if (!PRE_DISPATCH.includes(order.status)) throw conflict("This order has left the shop, so it can no longer be cancelled.", "NOT_CANCELLABLE");
  if (by === "customer" && !CANCELLABLE_BY_CUSTOMER.includes(order.status)) {
    throw conflict("This order is already being prepared. Contact us and we will help you cancel it.", "NOT_CANCELLABLE");
  }
  const now = Date.now();
  const label = by === "customer" ? "Cancelled by the customer" : `Cancelled by the shop: ${reason}`;
  const results = await c.var.db.batch([
    c.var.db.stmt(
      "UPDATE orders SET status = 'cancelled', cancel_reason = ?, cancel_note = ?, cancelled_by = ?, cancelled_at = ?, updated_at = ? WHERE id = ? AND status = ?",
      reason, note, by, now, now, order.id, order.status,
    ),
    orderEvent(c.var.db, order.id, "cancelled", order.status, "cancelled", note ? `${label} · ${note}` : label, c.var.user?.id ?? null, by === "customer" ? "customer" : "staff", now),
    ...releaseStockStatements(c.var.db, order.id, "cancelled", c.var.user?.id ?? null, now),
    ...(order.user_id ? [notifyStmt(c.var.db, order.user_id, "customer", { kind: "order_cancelled", title: `Order ${order.order_number} cancelled`, body: note || reason, link: `/orders/${order.order_number}` })] : []),
  ]);
  if ((results[0]?.meta.changes ?? 0) === 0) throw conflict("The order can no longer be cancelled. Reload and check its status.", "NOT_CANCELLABLE");
  background(c, async () => {
    if (!order.email) return;
    await sendEmail(c, { to: order.email, orderId: order.id, userId: order.user_id, template: templates.orderCancelled(order.customer_name, order.order_number, note || reason, ORDER_PATH(order.order_number, null)) });
  });
}

/** Customer submits a transaction ID for an advance payment. Nothing is marked paid here. */
export async function submitPayment(c: Ctx, order: OrderRow, input: { amount: number; method: string; reference: string; sender: string; proofAssetId: string }): Promise<void> {
  if (["paid", "refunded"].includes(order.payment_status)) throw conflict("This order's payment is already settled.", "PAYMENT_SETTLED");
  if (order.status === "cancelled") throw conflict("This order was cancelled.", "ORDER_CANCELLED");
  const used = await c.var.db.one("SELECT 1 FROM payments WHERE reference = ? AND reference <> '' AND status IN ('awaiting_verification','verified')", input.reference);
  if (used) throw conflict("That transaction ID was already used for another payment.", "REFERENCE_USED");
  const now = Date.now();
  await c.var.db.batch([
    c.var.db.stmt(
      "INSERT INTO payments (id, order_id, method, kind, amount_minor, status, reference, sender_number, proof_asset_id, note, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
      newId("pay"), order.id, input.method, order.payment_method === "cod" ? "advance" : "balance", input.amount, "awaiting_verification",
      input.reference.toUpperCase(), input.sender, input.proofAssetId || null, "Sent by the customer", now, now,
    ),
    c.var.db.stmt("UPDATE orders SET payment_status = 'awaiting_verification', updated_at = ? WHERE id = ?", now, order.id),
    orderEvent(c.var.db, order.id, "payment_submitted", order.status, order.status, `Payment reference ${input.reference.toUpperCase()} sent for verification`, c.var.user?.id ?? null, c.var.user ? "customer" : "system", now),
    notifyStaffStmt(c.var.db, "orders.verify_payment", { kind: "payment_verify", title: `Payment to verify: ${order.order_number}`, body: `${formatMoney(input.amount)} · ${input.reference.toUpperCase()}`, link: `/console/orders/${order.id}` }),
  ]);
}

/** Staff confirm or reject a manual payment. Money is reported as received only after this. */
export async function decidePayment(c: Ctx, order: OrderRow, paymentId: string, decision: "verified" | "rejected", note: string): Promise<void> {
  const payment = await c.var.db.one<{ id: string; amount_minor: number; status: string; kind: string; method: string }>("SELECT id, amount_minor, status, kind, method FROM payments WHERE id = ? AND order_id = ?", paymentId, order.id);
  if (!payment) throw notFound("That payment");
  if (payment.status !== "awaiting_verification") throw conflict("That payment was already handled.", "PAYMENT_HANDLED");
  const now = Date.now();
  const actor = c.var.user!.id;

  if (decision === "rejected") {
    await c.var.db.batch([
      c.var.db.stmt("UPDATE payments SET status = 'rejected', rejection_reason = ?, verified_by = ?, verified_at = ?, updated_at = ? WHERE id = ? AND status = 'awaiting_verification'", note, actor, now, now, payment.id),
      c.var.db.stmt("UPDATE orders SET payment_status = CASE WHEN payment_method = 'cod' THEN 'unpaid' ELSE 'failed' END, updated_at = ? WHERE id = ?", now, order.id),
      orderEvent(c.var.db, order.id, "payment_rejected", order.status, order.status, note || "The payment could not be matched", actor, "staff", now),
      ...(order.user_id ? [notifyStmt(c.var.db, order.user_id, "customer", { kind: "payment_rejected", title: `Payment needs attention: ${order.order_number}`, body: note, link: `/orders/${order.order_number}` })] : []),
    ]);
    background(c, async () => {
      if (order.email) await sendEmail(c, { to: order.email, orderId: order.id, userId: order.user_id, template: templates.paymentRejected(order.customer_name, order.order_number, note, ORDER_PATH(order.order_number, null)) });
    });
    return;
  }

  const verified = await c.var.db.all<{ total: number }>("SELECT COALESCE(SUM(amount_minor), 0) total FROM payments WHERE order_id = ? AND status IN ('verified', 'collected')", order.id);
  const already = verified[0]?.total ?? 0;
  const paid = already + payment.amount_minor;
  const nextStatus: PaymentStatus = paid >= order.total_minor ? "paid" : paid > 0 ? "partially_paid" : "unpaid";
  const results = await c.var.db.batch([
    c.var.db.stmt("UPDATE payments SET status = 'verified', note = ?, verified_by = ?, verified_at = ?, updated_at = ? WHERE id = ? AND status = 'awaiting_verification'", note, actor, now, now, payment.id),
    c.var.db.stmt("UPDATE orders SET payment_status = ?, updated_at = ? WHERE id = ?", nextStatus, now, order.id),
    orderEvent(c.var.db, order.id, "payment_verified", order.status, order.status, `${formatMoney(payment.amount_minor)} verified · order is ${nextStatus.replace("_", " ")}`, actor, "staff", now),
    ...(order.user_id ? [notifyStmt(c.var.db, order.user_id, "customer", { kind: "payment_verified", title: `Payment confirmed: ${order.order_number}`, body: `${formatMoney(payment.amount_minor)} received`, link: `/orders/${order.order_number}` })] : []),
  ]);
  if ((results[0]?.meta.changes ?? 0) === 0) throw conflict("That payment was already handled.", "PAYMENT_HANDLED");
  background(c, async () => {
    if (order.email) await sendEmail(c, { to: order.email, orderId: order.id, userId: order.user_id, template: templates.paymentVerified(order.customer_name, order.order_number, payment.amount_minor, nextStatus.replace("_", " "), ORDER_PATH(order.order_number, null)) });
  });
}

/** Records a refund as a payment row and moves the order on. Stock returns only when the item came back. */
export async function refundOrder(c: Ctx, order: OrderRow, amount: number, note: string, restock: boolean): Promise<void> {
  if (amount <= 0 || amount > order.total_minor) throw badRequest("The refund must be more than zero and no more than the order total.", "REFUND_AMOUNT");
  const now = Date.now();
  const actor = c.var.user!.id;
  await c.var.db.batch([
    c.var.db.stmt("INSERT INTO payments (id, order_id, method, kind, amount_minor, status, note, verified_by, verified_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
      newId("pay"), order.id, order.payment_method, "refund", amount, "refunded", note, actor, now, now, now),
    c.var.db.stmt("UPDATE orders SET payment_status = 'refunded', status = 'refunded', updated_at = ? WHERE id = ?", now, order.id),
    orderEvent(c.var.db, order.id, "refund", order.status, "refunded", `${formatMoney(amount)} refunded${note ? ` · ${note}` : ""}`, actor, "staff", now),
    ...(restock ? releaseStockStatements(c.var.db, order.id, "returned", actor, now) : []),
    ...(order.user_id ? [notifyStmt(c.var.db, order.user_id, "customer", { kind: "refund", title: `Refund recorded: ${order.order_number}`, body: `${formatMoney(amount)}`, link: `/orders/${order.order_number}` })] : []),
  ]);
}

// ------------------------------------------------------------------- delivery

export interface DeliveryInput { courierName: string; consignmentNumber: string; trackingUrl: string; status: "pending" | "ready" | "shipped" | "out_for_delivery" | "delivered" | "failed" | "returned"; fee: number; note: string }

/** Records the real courier details. Nothing is invented: an empty field stays empty. */
export async function saveDelivery(c: Ctx, order: OrderRow, input: DeliveryInput): Promise<void> {
  const now = Date.now();
  const existing = await c.var.db.one<{ id: string }>("SELECT id FROM deliveries WHERE order_id = ? ORDER BY created_at DESC LIMIT 1", order.id);
  const id = existing?.id ?? newId("dlv");
  const shippedAt = input.status === "shipped" || input.status === "out_for_delivery" || input.status === "delivered" ? now : null;
  await c.var.db.batch([
    existing
      ? c.var.db.stmt(
        "UPDATE deliveries SET courier_name = ?, consignment_number = ?, tracking_url = ?, status = ?, fee_minor = ?, note = ?, shipped_at = COALESCE(shipped_at, ?), delivered_at = CASE WHEN ? = 'delivered' THEN COALESCE(delivered_at, ?) ELSE delivered_at END, updated_at = ? WHERE id = ?",
        input.courierName, input.consignmentNumber, input.trackingUrl, input.status, input.fee, input.note, shippedAt, input.status, now, now, id,
      )
      : c.var.db.stmt(
        "INSERT INTO deliveries (id, order_id, courier_name, consignment_number, tracking_url, status, fee_minor, note, shipped_at, delivered_at, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
        id, order.id, input.courierName, input.consignmentNumber, input.trackingUrl, input.status, input.fee, input.note, shippedAt, input.status === "delivered" ? now : null, c.var.user!.id, now, now,
      ),
    orderEvent(c.var.db, order.id, "delivery", order.status, order.status, `${input.courierName || "Courier"}${input.consignmentNumber ? ` · ${input.consignmentNumber}` : ""} · ${input.status.replace(/_/g, " ")}`, c.var.user!.id, "staff", now),
  ]);
  if (order.email && input.status === "shipped" && input.courierName) {
    const email = order.email;
    background(c, async () => {
      await sendEmail(c, { to: email, orderId: order.id, userId: order.user_id, template: templates.shipment(order.customer_name, order.order_number, input.courierName, input.consignmentNumber, ORDER_PATH(order.order_number, null)) });
    });
  }
}

// -------------------------------------------------------------------- returns

export async function requestReturn(c: Ctx, order: OrderRow, itemId: string, reason: string, details: string, evidenceAssetId: string): Promise<void> {
  const { shop } = await getSettings(c.var.db);
  if (!RETURN_WINDOW_START.includes(order.status) && order.status !== "return_requested") throw conflict("This order can no longer be returned.", "RETURN_CLOSED");
  const deliveredAt = order.delivered_at ?? order.completed_at ?? order.updated_at;
  if (Date.now() - deliveredAt > shop.afterSales.returnWindowDays * 86_400_000) throw conflict(`The ${shop.afterSales.returnWindowDays}-day return period has passed.`, "RETURN_EXPIRED");
  if (reason === "changed_mind" && !shop.afterSales.allowChangeOfMind) throw conflict("We cannot accept a return for a change of mind. Contact us if the item is faulty.", "RETURN_NOT_ALLOWED");
  const item = await c.var.db.one<{ id: string; line_total_minor: number }>("SELECT id, line_total_minor FROM order_items WHERE id = ? AND order_id = ?", itemId, order.id);
  if (!item) throw notFound("That item");
  const open = await c.var.db.one("SELECT 1 FROM return_requests WHERE order_item_id = ? AND status IN ('requested','approved','received')", itemId);
  if (open) throw conflict("There is already an open return for this item.", "RETURN_EXISTS");
  const now = Date.now();
  await c.var.db.batch([
    c.var.db.stmt("INSERT INTO return_requests (id, order_id, order_item_id, user_id, reason, details, status, evidence_asset_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
      newId("ret"), order.id, itemId, c.var.user?.id ?? null, reason, details, "requested", evidenceAssetId || null, now, now),
    c.var.db.stmt("UPDATE orders SET status = 'return_requested', updated_at = ? WHERE id = ?", now, order.id),
    orderEvent(c.var.db, order.id, "return_requested", order.status, "return_requested", `Return requested · ${RETURN_REASONS[reason] ?? reason}`, c.var.user?.id ?? null, c.var.user ? "customer" : "system", now),
    notifyStaffStmt(c.var.db, "orders.refund", { kind: "return_requested", title: `Return requested: ${order.order_number}`, body: details.slice(0, 120), link: `/console/orders/${order.id}` }),
  ]);
}

export async function decideReturn(c: Ctx, order: OrderRow, returnId: string, decision: "approved" | "rejected" | "received" | "refunded", note: string, refundAmount: number, restock: boolean): Promise<void> {
  const request = await c.var.db.one<{ id: string; order_item_id: string; status: string }>("SELECT id, order_item_id, status FROM return_requests WHERE id = ? AND order_id = ?", returnId, order.id);
  if (!request) throw notFound("That return request");
  if (["refunded", "rejected", "withdrawn"].includes(request.status)) throw conflict("That return request is already closed.", "RETURN_CLOSED");
  const now = Date.now();
  const actor = c.var.user!.id;
  const statements = [
    c.var.db.stmt("UPDATE return_requests SET status = ?, decision_note = ?, refund_amount_minor = ?, handled_by = ?, resolved_at = CASE WHEN ? IN ('refunded','rejected') THEN ? ELSE resolved_at END, updated_at = ? WHERE id = ?",
      decision, note, refundAmount, actor, decision, now, now, returnId),
    orderEvent(c.var.db, order.id, "return", request.status, decision, note || `Return ${decision}`, actor, "staff", now),
  ];
  if (decision === "rejected") {
    statements.push(c.var.db.stmt("UPDATE orders SET status = 'delivered', updated_at = ? WHERE id = ? AND status = 'return_requested'", now, order.id));
  }
  if (decision === "refunded") {
    statements.push(
      c.var.db.stmt("INSERT INTO payments (id, order_id, method, kind, amount_minor, status, note, verified_by, verified_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
        newId("pay"), order.id, order.payment_method, "refund", refundAmount, "refunded", note, actor, now, now, now),
      c.var.db.stmt("UPDATE orders SET status = 'refunded', payment_status = 'refunded', updated_at = ? WHERE id = ?", now, order.id),
      ...(restock ? releaseStockStatements(c.var.db, order.id, "returned", actor, now) : []),
    );
  }
  if (decision === "received") statements.push(c.var.db.stmt("UPDATE orders SET status = 'returned', updated_at = ? WHERE id = ?", now, order.id));
  await c.var.db.batch(statements);
  background(c, async () => {
    if (!order.email) return;
    await sendEmail(c, { to: order.email, orderId: order.id, userId: order.user_id, template: templates.returnUpdate(order.customer_name, order.order_number, decision, note, ORDER_PATH(order.order_number, null)) });
  });
}

export { applyCoupon, advanceFor, type CartQuote, describeStatus };
