import { Hono } from "hono";
import { z } from "zod";
import { CUSTOMER_CANCEL_REASONS, RETURN_REASONS, type DeliveryMethod } from "../../shared/domain";
import type { AppEnv, Ctx } from "../env";
import { AppError, badRequest, conflict, forbidden, notFound } from "../lib/errors";
import { limit } from "../lib/ratelimit";
import { getSettings } from "../lib/settings";
import { minor, optionalEmail, phone as phoneField, readBody, text } from "../lib/validate";
import { assertAssets } from "../lib/media";
import { clearCart, findCart, quoteCart, setQuantity } from "../services/cart";
import { cancelOrder, guestOrderToken, loadOrderFor, orderDetail, placeOrder, requestReturn, submitPayment, type OrderRow } from "../services/orders";
import { validateDistrictArea } from "../services/pricing";
import { listPaymentMethods, toPublicMethod } from "../services/payments";
import { firstBanner } from "../services/presentation";

export const cart = new Hono<AppEnv>();

/** The basket as the browser needs it: lines, money, coupons and the delivery options. */
async function cartPayload(c: Ctx, query: Record<string, string> = {}) {
  const { shop } = await getSettings(c.var.db);
  const cartRow = await findCart(c);
  const method = query.method === "pickup" ? "pickup" : "courier";
  const quote = await quoteCart(c, cartRow, { district: query.district ?? "", method, couponCode: query.coupon ?? (query.coupon === "" ? "" : undefined), shop });
  const zones = await c.var.db.all<{ id: string; name: string; district: string; fee_minor: number; free_over_minor: number | null; min_days: number; max_days: number }>(
    "SELECT id, name, district, fee_minor, free_over_minor, min_days, max_days FROM delivery_zones WHERE is_active = 1 ORDER BY position, fee_minor");
  return {
    items: quote.lines.map((l) => ({ ...l })),
    subtotal: quote.subtotal, discount: quote.discount, tax: quote.tax, deliveryFee: quote.deliveryFee, total: quote.total,
    itemCount: quote.itemCount, coupon: quote.coupon, couponError: quote.couponError, issues: quote.issues,
    deliveryOptions: quote.delivery.options, zone: quote.deliveryZone, zones,
    pickup: { enabled: shop.delivery.pickupEnabled, location: shop.delivery.pickupLocation, hours: shop.delivery.pickupHours, instructions: shop.delivery.pickupInstructions },
    advance: quote.paymentAdvance,
    taxConfig: { enabled: shop.pricing.taxEnabled, label: shop.pricing.taxLabel, percent: shop.pricing.taxPercent },
    currency: shop.pricing,
  };
}

cart.get("/cart", async (c) => c.json(await cartPayload(c, c.req.query())));

cart.post("/cart/items", async (c) => {
  const input = await readBody(c, z.object({ variantId: z.string().trim().min(3).max(60), quantity: z.number().int().min(1).max(20).optional().default(1) }));
  await setQuantity(c, input.variantId, input.quantity);
  return c.json(await cartPayload(c, c.req.query()));
});

cart.patch("/cart/items/:variantId", async (c) => {
  const input = await readBody(c, z.object({ quantity: z.number().int().min(0).max(20) }));
  await setQuantity(c, c.req.param("variantId"), input.quantity);
  return c.json(await cartPayload(c, c.req.query()));
});

cart.delete("/cart/items/:variantId", async (c) => {
  const row = await findCart(c);
  if (row) await c.var.db.run("DELETE FROM cart_items WHERE cart_id = ? AND variant_id = ?", row.id, c.req.param("variantId"));
  return c.json(await cartPayload(c, c.req.query()));
});

cart.post("/cart/coupon", async (c) => {
  const input = await readBody(c, z.object({ code: z.string().trim().max(40) }));
  const row = await findCart(c, true);
  await c.var.db.run("UPDATE carts SET coupon_code = ?, updated_at = ? WHERE id = ?", input.code.toUpperCase(), Date.now(), row!.id);
  return c.json(await cartPayload(c, { ...c.req.query(), coupon: input.code }));
});

cart.delete("/cart/coupon", async (c) => {
  const row = await findCart(c);
  if (row) await c.var.db.run("UPDATE carts SET coupon_code = '', updated_at = ? WHERE id = ?", Date.now(), row.id);
  return c.json(await cartPayload(c, { ...c.req.query(), coupon: "" }));
});

cart.post("/cart/clear", async (c) => {
  const row = await findCart(c);
  if (row) await c.var.db.batch(clearCart(c.var.db, row.id));
  return c.json(await cartPayload(c));
});

export const checkout = new Hono<AppEnv>();

checkout.get("/checkout/quote", async (c) => {
  const query = c.req.query();
  const { shop } = await getSettings(c.var.db);
  const cartRow = await findCart(c);
  const quote = await quoteCart(c, cartRow, { district: query.district ?? "", method: query.method === "pickup" ? "pickup" : "courier", couponCode: query.coupon, shop });
  return c.json({
    subtotal: quote.subtotal, discount: quote.discount, tax: quote.tax, deliveryFee: quote.deliveryFee, total: quote.total,
    itemCount: quote.itemCount, coupon: quote.coupon, couponError: quote.couponError, issues: quote.issues,
    deliveryOptions: quote.delivery.options, zone: quote.deliveryZone, advance: quote.paymentAdvance,
    paymentMethods: (await listPaymentMethods(c.var.db))
      .map((row) => toPublicMethod(row, shop.payments.allowCustomerPaymentProof))
      // A guest cannot upload a private receipt, so do not offer a method that requires one.
      .filter((method) => !method.requirements.includes("proof") || Boolean(c.var.user?.emailVerified)),
    codEnabled: shop.payments.cod.enabled,
    advanceMode: shop.payments.cod.advanceMode,
    verificationNote: shop.payments.verificationNote,
    banner: await firstBanner(c.var.db, "checkout"),
  });
});

const placeSchema = z.object({
  idempotencyKey: z.string().trim().min(8).max(80),
  address: z.object({
    fullName: text("Full name", 2, 100),
    phone: phoneField,
    addressLine: text("Address", 5, 300),
    district: z.string().trim().min(2, "Choose a district."),
    area: z.string().trim().min(1, "Choose a city or upazila."),
    postalCode: z.union([z.literal(""), z.string().trim().regex(/^\d{4}$/, "Postal codes have 4 digits.")]).optional().default(""),
    instructions: z.string().trim().max(300).optional().default(""),
  }),
  email: optionalEmail,
  notes: z.string().trim().max(500).optional().default(""),
  deliveryMethod: z.enum(["courier", "pickup"]),
  paymentMethod: z.string({ error: "Choose a payment method." }).trim().min(2, "Choose a payment method.").max(40).regex(/^[a-z0-9][a-z0-9_-]*$/, "That payment method is not valid."),
  couponCode: z.string().trim().max(40).optional().default(""),
  expectedTotal: minor,
  paymentReference: z.string().trim().max(60).optional().default(""),
  paymentSender: z.string().trim().max(30).optional().default(""),
  paymentProofAssetId: z.string().trim().max(60).optional().default(""),
});

checkout.post("/checkout", async (c) => {
  const input = await readBody(c, placeSchema);
  const user = c.var.user;
  if (!user && !input.email) throw new AppError(422, "VALIDATION", "Add an email address so we can send your order updates.", { fields: { email: "Add an email address so we can send your order updates." } });
  if (input.deliveryMethod === "courier") validateDistrictArea(input.address.district, input.address.area);
  await limit(c, "checkout", user?.id ?? input.address.phone);
  if (input.paymentProofAssetId) await assertAssets(c, [input.paymentProofAssetId], ["payment_proof"]);
  const result = await placeOrder(c, {
    idempotencyKey: input.idempotencyKey, fullName: input.address.fullName, phone: input.address.phone, email: input.email || user?.email || "",
    division: "", district: input.address.district, area: input.address.area, addressLine: input.address.addressLine,
    postalCode: input.address.postalCode, notes: [input.address.instructions, input.notes].filter(Boolean).join(" · "),
    deliveryMethod: input.deliveryMethod as DeliveryMethod, paymentMethod: input.paymentMethod,
    couponCode: input.couponCode, expectedTotal: input.expectedTotal, paymentReference: input.paymentReference,
    paymentSender: input.paymentSender, paymentProofAssetId: input.paymentProofAssetId,
  });
  return c.json({ ...result, path: `/orders/${result.orderNumber}${result.accessToken ? `?token=${result.accessToken}` : ""}` }, result.duplicate ? 200 : 201);
});

/** Published order access: the owner, staff, or a guest holding the derived token. */
checkout.get("/orders/:number", async (c) => {
  const order = await loadOrderFor(c, c.req.param("number"));
  const staff = Boolean(c.var.user?.permissions?.length);
  return c.json(await orderDetail(c, order, { staff }));
});

/** A guest who lost the email link proves the order with its number and phone number. */
checkout.post("/orders/lookup", async (c) => {
  const input = await readBody(c, z.object({ number: z.string().trim().min(3).max(40), phone: phoneField }));
  await limit(c, "order_lookup", input.number);
  const order = await c.var.db.one<{ id: string; order_number: string; phone: string }>("SELECT id, order_number, phone FROM orders WHERE order_number = ? COLLATE NOCASE", input.number);
  if (!order || order.phone !== input.phone) throw notFound("No order matches that number and mobile number.");
  const detail = await orderDetail(c, await loadOrderForById(c, order.id), { staff: false });
  return c.json({ ...detail, accessToken: await guestOrderToken(c, order.order_number) });
});

/** Shared by the lookup route, which has already proved ownership with the phone number. */
async function loadOrderForById(c: Ctx, id: string): Promise<OrderRow> {
  const order = await c.var.db.one<OrderRow>("SELECT * FROM orders WHERE id = ?", id);
  if (!order) throw notFound("That order");
  return order;
}

checkout.post("/orders/:number/payments", async (c) => {
  const order = await loadOrderFor(c, c.req.param("number"));
  const input = await readBody(c, z.object({
    amount: minor.refine((v) => v > 0, "Enter the amount you paid."),
    method: z.string().trim().min(2).max(40).regex(/^[a-z0-9][a-z0-9_-]*$/, "That payment method is not valid."),
    reference: z.string().trim().min(4, "Enter the transaction ID.").max(60),
    sender: z.string().trim().max(30).optional().default(""),
    proofAssetId: z.string().trim().max(60).optional().default(""),
  }));
  if (c.var.user && order.user_id && order.user_id !== c.var.user.id) throw forbidden("That is not your order.");
  if (input.proofAssetId) await assertAssets(c, [input.proofAssetId], ["payment_proof"]);
  await limit(c, "message", input.reference);
  // The method is the order's method; a request cannot rewrite history with an arbitrary code.
  await submitPayment(c, order, { amount: input.amount, method: order.payment_method, reference: input.reference, sender: input.sender, proofAssetId: input.proofAssetId });
  return c.json({ ok: true, message: "Thank you. Our team checks the payment and updates the order." });
});

checkout.post("/orders/:number/cancel", async (c) => {
  const order = await loadOrderFor(c, c.req.param("number"));
  const input = await readBody(c, z.object({ reason: z.string().trim().min(1).max(40), note: z.string().trim().max(300).optional().default("") }));
  const { shop } = await getSettings(c.var.db);
  if (!shop.orders.allowCustomerCancel) throw conflict("Orders cannot be cancelled from the website. Contact us instead.", "CANCEL_CLOSED");
  if (!CUSTOMER_CANCEL_REASONS[input.reason]) throw badRequest("Choose a reason from the list.", "REASON");
  await cancelOrder(c, order, input.reason, input.note, "customer");
  return c.json({ ok: true });
});

checkout.post("/orders/:number/returns", async (c) => {
  const order = await loadOrderFor(c, c.req.param("number"));
  const input = await readBody(c, z.object({
    itemId: z.string().trim().min(3).max(60),
    reason: z.string().trim().min(1).max(40),
    details: z.string().trim().max(500).optional().default(""),
    evidenceAssetId: z.string().trim().max(60).optional().default(""),
  }));
  if (!RETURN_REASONS[input.reason]) throw badRequest("Choose a reason from the list.", "REASON");
  if (input.evidenceAssetId) await assertAssets(c, [input.evidenceAssetId], ["evidence"]);
  await requestReturn(c, order, input.itemId, input.reason, input.details, input.evidenceAssetId);
  return c.json({ ok: true });
});

/** The invoice a customer may print. It shows the shop's legal details and the prices that were charged. */
checkout.get("/orders/:number/invoice", async (c) => {
  const order = await loadOrderFor(c, c.req.param("number"));
  const detail = await orderDetail(c, order, { staff: false });
  const { shop } = await getSettings(c.var.db);
  return c.json({
    invoice: {
      number: order.invoice_number, order: order.order_number, placedAt: order.created_at,
      business: { name: shop.business.legalName, address: shop.business.address, phone: shop.business.phone, email: shop.business.supportEmail, bin: shop.business.binVat },
      note: shop.orders.invoiceNote, currency: shop.pricing,
    },
    ...detail,
  });
});

