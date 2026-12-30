import { Hono } from "hono";
import { z } from "zod";
import { DELIVERY_STATUSES, ORDER_STATUS_LABEL, ORDER_TRANSITIONS, PAYMENT_METHOD_LABEL, RETURN_REASONS, RETURN_STATUS_LABEL, STAFF_CANCEL_REASONS, type OrderStatus } from "../../../shared/domain";
import type { AppEnv } from "../../env";
import { readPage, paged, likeTerm } from "../../lib/db";
import { badRequest, notFound } from "../../lib/errors";
import { auditStmt } from "../../lib/notify";
import { requirePermission } from "../../lib/session";
import { getSettings } from "../../lib/settings";
import { minor, readBody } from "../../lib/validate";
import { cancelOrder, changeStatus, decidePayment, decideReturn, loadOrderFor, orderDetail, orderEvent, refundOrder, saveDelivery } from "../../services/orders";

export const adminOrders = new Hono<AppEnv>();

adminOrders.get("/orders", async (c) => {
  requirePermission(c, "orders.view");
  const query = c.req.query();
  const page = readPage(query, 20, 60);
  const clauses = ["1 = 1"];
  const params: (string | number)[] = [];
  if (query.status && query.status !== "all") {
    if (query.status === "open") clauses.push("o.status NOT IN ('completed','cancelled','refunded')");
    else if (query.status === "attention") clauses.push("(o.status = 'payment_verification' OR o.payment_status = 'awaiting_verification')");
    else { clauses.push("o.status = ?"); params.push(query.status); }
  }
  if (query.payment && query.payment !== "all") { clauses.push("o.payment_status = ?"); params.push(query.payment); }
  if (query.q) {
    const term = likeTerm(query.q);
    clauses.push("(o.order_number LIKE ? ESCAPE '\\' OR o.customer_name LIKE ? ESCAPE '\\' OR o.phone LIKE ? ESCAPE '\\' OR o.email LIKE ? ESCAPE '\\')");
    params.push(term, term, term, term);
  }
  if (query.from) { clauses.push("o.created_at >= ?"); params.push(Number(query.from)); }
  if (query.to) { clauses.push("o.created_at <= ?"); params.push(Number(query.to)); }
  const where = clauses.join(" AND ");
  const rows = await c.var.db.all<{ id: string; order_number: string; invoice_number: string; customer_name: string; phone: string; status: OrderStatus; payment_status: string; payment_method: string; total_minor: number; created_at: number; items: number; pending_payments: number }>(
    `SELECT o.id, o.order_number, o.invoice_number, o.customer_name, o.phone, o.status, o.payment_status, o.payment_method, o.total_minor, o.created_at,
            (SELECT COALESCE(SUM(quantity),0) FROM order_items WHERE order_id = o.id) items,
            (SELECT COUNT(*) FROM payments WHERE order_id = o.id AND status = 'awaiting_verification') pending_payments
     FROM orders o WHERE ${where} ORDER BY o.created_at DESC LIMIT ? OFFSET ?`, ...params, page.pageSize, page.offset);
  const total = (await c.var.db.one<{ n: number }>(`SELECT COUNT(*) n FROM orders o WHERE ${where}`, ...params))?.n ?? 0;
  const counts = await c.var.db.all<{ status: string; n: number }>("SELECT status, COUNT(*) n FROM orders GROUP BY status");
  return c.json({
    ...paged(rows.map((r) => ({ ...r, statusLabel: ORDER_STATUS_LABEL[r.status], paymentLabel: PAYMENT_METHOD_LABEL[r.payment_method as keyof typeof PAYMENT_METHOD_LABEL] ?? r.payment_method })), total, page),
    counts: Object.fromEntries(counts.map((r) => [r.status, r.n])),
    statuses: ORDER_STATUS_LABEL,
  });
});

adminOrders.get("/orders/:id", async (c) => {
  requirePermission(c, "orders.view");
  const order = await loadOrderFor(c, c.req.param("id"));
  return c.json(await orderDetail(c, order, { staff: true }));
});

adminOrders.post("/orders/:id/status", async (c) => {
  requirePermission(c, "orders.manage");
  const order = await loadOrderFor(c, c.req.param("id"));
  const input = await readBody(c, z.object({ status: z.enum(Object.keys(ORDER_STATUS_LABEL) as [OrderStatus, ...OrderStatus[]]), note: z.string().trim().max(300).optional().default("") }));
  if (input.status === "cancelled") throw badRequest("Cancel the order from the cancel action, so the reason is recorded.", "USE_CANCEL");
  if (input.status === "return_requested" || input.status === "refunded") throw badRequest("Returns and refunds have their own actions.", "USE_RETURN");
  await changeStatus(c, order, input.status, input.note);
  await c.var.db.run("INSERT INTO audit_logs (id, actor_id, actor_label, action, target_type, target_id, summary, metadata, ip_hash, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
    `aud_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`, c.var.user!.id, c.var.user!.email, "order.status", "order", order.id, `Status ${order.status} → ${input.status}`, "{}", c.var.ipHash, Date.now());
  return c.json({ ok: true, status: input.status, next: ORDER_TRANSITIONS[input.status] });
});

adminOrders.post("/orders/:id/notes", async (c) => {
  requirePermission(c, "orders.manage");
  const order = await loadOrderFor(c, c.req.param("id"));
  const input = await readBody(c, z.object({ note: z.string().trim().min(2, "Write the note.").max(500) }));
  await c.var.db.batch([orderEvent(c.var.db, order.id, "note", order.status, order.status, input.note, c.var.user!.id, "staff")]);
  return c.json({ ok: true });
});

adminOrders.post("/orders/:id/delivery", async (c) => {
  requirePermission(c, "orders.manage");
  const order = await loadOrderFor(c, c.req.param("id"));
  const input = await readBody(c, z.object({
    courierName: z.string().trim().max(80).optional().default(""),
    consignmentNumber: z.string().trim().max(80).optional().default(""),
    trackingUrl: z.union([z.literal(""), z.string().trim().max(400).pipe(z.url({ protocol: /^https?$/, error: "Enter a full link starting with https://." }))]).optional().default(""),
    status: z.enum(DELIVERY_STATUSES),
    fee: minor.optional().default(0),
    note: z.string().trim().max(300).optional().default(""),
  }));
  await saveDelivery(c, order, input);
  return c.json({ ok: true });
});

adminOrders.post("/orders/:id/cancel", async (c) => {
  requirePermission(c, "orders.cancel");
  const order = await loadOrderFor(c, c.req.param("id"));
  const input = await readBody(c, z.object({ reason: z.string().trim().min(1), note: z.string().trim().max(300).optional().default("") }));
  if (!STAFF_CANCEL_REASONS[input.reason]) throw badRequest("Choose a reason from the list.", "REASON");
  await cancelOrder(c, order, input.reason, input.note, "staff");
  return c.json({ ok: true });
});

adminOrders.post("/orders/:id/payments/:paymentId/decision", async (c) => {
  requirePermission(c, "orders.verify_payment");
  const order = await loadOrderFor(c, c.req.param("id"));
  const input = await readBody(c, z.object({ decision: z.enum(["verified", "rejected"]), note: z.string().trim().max(300).optional().default("") }));
  if (input.decision === "rejected" && !input.note) throw badRequest("Say why the payment could not be matched.", "NOTE_REQUIRED");
  await decidePayment(c, order, c.req.param("paymentId"), input.decision, input.note);
  await c.var.db.batch([auditStmt(c, "payment.decide", "order", order.id, `Payment ${input.decision}`, { paymentId: c.req.param("paymentId") })]);
  return c.json({ ok: true });
});

adminOrders.post("/orders/:id/refund", async (c) => {
  requirePermission(c, "orders.refund");
  const order = await loadOrderFor(c, c.req.param("id"));
  const input = await readBody(c, z.object({ amount: minor.refine((v) => v > 0, "Enter the refund amount."), note: z.string().trim().max(300).optional().default(""), restock: z.boolean().optional().default(false) }));
  await refundOrder(c, order, input.amount, input.note, input.restock);
  return c.json({ ok: true });
});

adminOrders.get("/returns", async (c) => {
  requirePermission(c, "orders.refund");
  const rows = await c.var.db.all<{ id: string; order_id: string; order_number: string; customer_name: string; phone: string; reason: string; details: string; status: string; created_at: number; item: string; evidence_asset_id: string | null }>(
    `SELECT r.id, r.order_id, o.order_number, o.customer_name, o.phone, r.reason, r.details, r.status, r.created_at, oi.name item, r.evidence_asset_id
     FROM return_requests r JOIN orders o ON o.id = r.order_id JOIN order_items oi ON oi.id = r.order_item_id
     ORDER BY r.created_at DESC LIMIT 100`);
  return c.json({
    returns: rows.map((r) => ({ ...r, reasonLabel: RETURN_REASONS[r.reason] ?? r.reason, statusLabel: RETURN_STATUS_LABEL[r.status as keyof typeof RETURN_STATUS_LABEL] ?? r.status, evidence: r.evidence_asset_id ? `/api/admin/media/${r.evidence_asset_id}` : null })),
  });
});

adminOrders.post("/orders/:id/returns/:returnId/decision", async (c) => {
  requirePermission(c, "orders.refund");
  const order = await loadOrderFor(c, c.req.param("id"));
  const input = await readBody(c, z.object({
    decision: z.enum(["approved", "rejected", "received", "refunded"]),
    note: z.string().trim().max(300).optional().default(""),
    refundAmount: minor.optional().default(0),
    restock: z.boolean().optional().default(true),
  }));
  if (input.decision === "refunded" && input.refundAmount <= 0) throw badRequest("Enter the amount being refunded.", "REFUND_AMOUNT");
  await decideReturn(c, order, c.req.param("returnId"), input.decision, input.note, input.refundAmount, input.restock);
  return c.json({ ok: true });
});

adminOrders.get("/payments", async (c) => {
  requirePermission(c, "orders.view");
  const status = c.req.query("status") ?? "awaiting_verification";
  const rows = await c.var.db.all<{ id: string; order_id: string; order_number: string; customer_name: string; method: string; kind: string; amount_minor: number; status: string; reference: string; sender_number: string; proof_asset_id: string | null; created_at: number; total_minor: number }>(
    `SELECT p.id, p.order_id, o.order_number, o.customer_name, p.method, p.kind, p.amount_minor, p.status, p.reference, p.sender_number, p.proof_asset_id, p.created_at, o.total_minor
     FROM payments p JOIN orders o ON o.id = p.order_id WHERE (? = 'all' OR p.status = ?) ORDER BY p.created_at DESC LIMIT 100`, status, status);
  const methods = await c.var.db.all<{ code: string; label: string }>("SELECT code, label FROM payment_methods");
  const labels = new Map(methods.map((row) => [row.code, row.label]));
  return c.json({ payments: rows.map((r) => ({ ...r, methodLabel: labels.get(r.method) ?? PAYMENT_METHOD_LABEL[r.method as keyof typeof PAYMENT_METHOD_LABEL] ?? r.method, proof: r.proof_asset_id ? `/api/admin/media/${r.proof_asset_id}` : null })) });
});

/** Packing slip data. Prices stay on the invoice, so a slip can travel with the parcel. */
adminOrders.get("/orders/:id/packing-slip", async (c) => {
  requirePermission(c, "orders.view");
  const order = await loadOrderFor(c, c.req.param("id"));
  const { shop } = await getSettings(c.var.db);
  const detail = await orderDetail(c, order, { staff: true });
  return c.json({
    slip: {
      number: order.order_number, placedAt: order.created_at, note: shop.orders.packingSlipNote,
      customer: { name: order.customer_name, phone: order.phone, address: order.address_line, district: order.district, area: order.area },
      delivery: order.delivery_method,
      items: detail.items.map((i) => ({ name: i.name, variant: i.variantName, sku: i.sku, quantity: i.quantity, condition: i.condition })),
    },
  });
});

adminOrders.get("/payments/:id", async (c) => {
  const row = await c.var.db.one("SELECT order_id FROM payments WHERE id = ?", c.req.param("id"));
  if (!row) throw notFound("That payment");
  return c.redirect(`/console/orders/${(row as { order_id: string }).order_id}`);
});
