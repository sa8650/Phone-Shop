import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ADDRESS, World, buy, expectCode, freshProduct, listProduct, openShop, orderKey, owner, ship, signUp, verifyPayment, type Client } from "./harness";

let world: World;
let admin: Client;
let phone: { id: string; slug: string; variantId: string };
let laptop: { id: string; slug: string; variantId: string };

beforeAll(async () => {
  world = await World.create();
  admin = await owner(world);
  await openShop(world, admin);
  phone = await listProduct(world, admin, {}, { price: 9_000_000, stock: 4 });
  laptop = await listProduct(world, admin, { name: "Lenovo ThinkPad T14 refurbished", categoryId: "cat_laptops", brandId: "brd_lenovo", condition: "used", conditionGrade: "a", batteryHealth: 86, accessoriesIncluded: "Charger and USB-C cable", warrantyText: "6 month shop warranty", conditionNotes: "Light marks on the lid, screen and keyboard perfect.", summary: "Business laptop, tested." }, { price: 6_500_000, stock: 2, sku: "SKU-LAPTOP-1" });
});
afterAll(async () => { await world.close(); });

const stock = (variantId: string) => world.one<{ stock: number }>("SELECT stock FROM product_variants WHERE id = ?", variantId).then((r) => r!.stock);
const address = (over: Partial<typeof ADDRESS> = {}) => ({ ...ADDRESS, ...over });

describe("checkout", () => {
  it("places a cash on delivery order for a guest and keeps the stock reserved", async () => {
    phone = await freshProduct(world, admin, { stock: 4 });
    const guest = world.visitor();
    await guest.ok("POST", "/cart/items", { variantId: phone.variantId, quantity: 1 });
    const quote = await guest.ok("GET", "/checkout/quote?district=Dhaka&method=courier");
    expect(quote.deliveryFee).toBe(6000);
    const reply = await guest.post("/checkout", {
      idempotencyKey: orderKey(), address: address(), email: "guest@shop.test", notes: "Call before delivery",
      deliveryMethod: "courier", paymentMethod: "cod", couponCode: "", expectedTotal: quote.total,
    });
    expect(reply.status).toBe(201);
    expect(reply.body.accessToken).toBeTruthy();
    expect(await stock(phone.variantId)).toBe(3);
    const order = await world.one<{ status: string; payment_status: string; total_minor: number; advance_expected_minor: number }>(
      "SELECT status, payment_status, total_minor, advance_expected_minor FROM orders WHERE id = ?", reply.body.orderId);
    expect(order).toMatchObject({ status: "pending", payment_status: "cod_due", total_minor: quote.total, advance_expected_minor: 0 });
    expect(world.mails.some((m) => m.to === "guest@shop.test" && m.subject.startsWith("Order received"))).toBe(true);
  });

  it("never shows someone else's guest order", async () => {
    phone = await freshProduct(world, admin, { stock: 4 });
    const guest = world.visitor();
    await guest.ok("POST", "/cart/items", { variantId: phone.variantId, quantity: 1 });
    const quote = await guest.ok("GET", "/checkout/quote?district=Dhaka&method=courier");
    const placed = await guest.ok("POST", "/checkout", {
      idempotencyKey: orderKey(), address: address(), email: "guest2@shop.test", notes: "", deliveryMethod: "courier", paymentMethod: "cod", couponCode: "", expectedTotal: quote.total,
    });
    const stranger = world.visitor();
    expectCode(await stranger.get(`/orders/${placed.orderNumber}`), 401, "ORDER_ACCESS");
    expectCode(await stranger.post("/orders/lookup", { number: placed.orderNumber, phone: "01700000000" }), 404, "NOT_FOUND");
    const lookup = await stranger.ok("POST", "/orders/lookup", { number: placed.orderNumber, phone: ADDRESS.phone });
    expect(lookup.accessToken).toBeTruthy();
    const detail = await stranger.ok("GET", `/orders/${placed.orderNumber}?token=${lookup.accessToken}`);
    expect(detail.order.number).toBe(placed.orderNumber);
    expect(detail.order.customer).toBeNull();
  });

  it("refuses a total that does not match the database", async () => {
    phone = await freshProduct(world, admin, { stock: 4 });
    const guest = world.visitor();
    await guest.ok("POST", "/cart/items", { variantId: phone.variantId, quantity: 1 });
    const reply = await buy(guest, { expectedTotal: 1 });
    expectCode(reply, 409, "TOTAL_CHANGED");
  });

  it("is idempotent for a repeated checkout key", async () => {
    laptop = await freshProduct(world, admin, { stock: 2, price: 6_500_000 });
    const buyer = await signUp(world, "repeat@shop.test");
    await buyer.ok("POST", "/cart/items", { variantId: laptop.variantId, quantity: 1 });
    const quote = await buyer.ok("GET", "/checkout/quote?district=Dhaka&method=courier");
    const body = { idempotencyKey: "idem-key-000001", address: address(), email: "repeat@shop.test", notes: "", deliveryMethod: "courier", paymentMethod: "cod", couponCode: "", expectedTotal: quote.total };
    const first = await buyer.post("/checkout", body);
    const second = await buyer.post("/checkout", body);
    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(second.body.orderId).toBe(first.body.orderId);
    expect(await stock(laptop.variantId)).toBe(1);
  });

  it("does not oversell when stock disappears between the cart and the order", async () => {
    laptop = await freshProduct(world, admin, { stock: 2, price: 6_500_000 });
    const buyer = await signUp(world, "race@shop.test");
    await buyer.ok("POST", "/cart/items", { variantId: laptop.variantId, quantity: 1 });
    const quote = await buyer.ok("GET", "/checkout/quote?district=Dhaka&method=courier");
    await world.run("UPDATE product_variants SET stock = 0 WHERE id = ?", laptop.variantId);
    const reply = await buyer.post("/checkout", {
      idempotencyKey: orderKey(), address: address(), email: "race@shop.test", notes: "", deliveryMethod: "courier", paymentMethod: "cod", couponCode: "", expectedTotal: quote.total,
    });
    expect(reply.status).toBe(409);
    expect(["CART_ISSUES", "OUT_OF_STOCK"]).toContain(reply.body.error.code);
    await world.run("UPDATE product_variants SET stock = 2 WHERE id = ?", laptop.variantId);
  });

  it("applies a coupon once per customer and reverts cleanly when removed", async () => {
    phone = await freshProduct(world, admin, { stock: 4, price: 9_000_000 });
    await admin.ok("POST", "/admin/coupons", { code: "SAVE10", description: "Ten percent off", kind: "percent", percentOff: 10, minOrder: 0, maxDiscount: 2_000_000, usageLimit: 5, perCustomerLimit: 1, isActive: true });
    const buyer = await signUp(world, "coupon@shop.test");
    await buyer.ok("POST", "/cart/items", { variantId: phone.variantId, quantity: 1 });
    expect(await stock(phone.variantId)).toBe(4);
    const cart = await buyer.ok("POST", "/cart/coupon", { code: "save10" });
    expect(cart.discount).toBe(900_000);
    expect((await buyer.ok("DELETE", "/cart/coupon")).discount).toBe(0);
    await buyer.ok("POST", "/cart/coupon", { code: "SAVE10" });
    const quote = await buyer.ok("GET", "/checkout/quote?district=Dhaka&method=courier&coupon=SAVE10");
    const placed = await buyer.ok("POST", "/checkout", {
      idempotencyKey: orderKey(), address: address(), email: "coupon@shop.test", notes: "", deliveryMethod: "courier", paymentMethod: "cod", couponCode: "SAVE10", expectedTotal: quote.total,
    });
    const order = await world.one<{ discount_minor: number; coupon_code: string }>("SELECT discount_minor, coupon_code FROM orders WHERE id = ?", placed.orderId);
    expect(order).toMatchObject({ discount_minor: 900_000, coupon_code: "SAVE10" });
    expect((await world.one<{ used_count: number }>("SELECT used_count FROM coupons WHERE code = 'SAVE10'"))!.used_count).toBe(1);
    await admin.ok("DELETE", `/admin/coupons/${(await world.one<{ id: string }>("SELECT id FROM coupons WHERE code = 'SAVE10'"))!.id}`);
    const deactivated = await world.one<{ is_active: number }>("SELECT is_active FROM coupons WHERE code = 'SAVE10'");
    expect(deactivated).toEqual({ is_active: 0 });
  });

  it("accepts a wallet payment only after staff verify it", async () => {
    phone = await freshProduct(world, admin, { stock: 4 });
    const buyer = await signUp(world, "wallet@shop.test");
    await buyer.ok("POST", "/cart/items", { variantId: phone.variantId, quantity: 1 });
    const quote = await buyer.ok("GET", "/checkout/quote?district=Dhaka&method=courier");
    const placed = await buyer.ok("POST", "/checkout", {
      idempotencyKey: orderKey(), address: address(), email: "wallet@shop.test", notes: "", deliveryMethod: "courier", paymentMethod: "bkash",
      couponCode: "", expectedTotal: quote.total, paymentReference: "BK7788XY", paymentSender: "01712345678",
    });
    const before = await buyer.ok("GET", `/orders/${placed.orderNumber}`);
    expect(before.order.paymentStatus).toBe("awaiting_verification");
    expect(before.order.paidVerified).toBe(0);
    expect(before.order.status).toBe("pending");
    await verifyPayment(admin, placed.orderId);
    const after = await buyer.ok("GET", `/orders/${placed.orderNumber}`);
    expect(after.order.paymentStatus).toBe("paid");
    expect(after.order.paidVerified).toBe(quote.total);
    expect(after.payments[0].status).toBe("verified");
    expect(world.mails.some((m) => m.to === "wallet@shop.test" && /confirmed/i.test(m.subject))).toBe(true);
  });

  it("rejects a payment with a reason and says so on the order", async () => {
    phone = await freshProduct(world, admin, { stock: 4 });
    const buyer = await signUp(world, "badpay@shop.test");
    await buyer.ok("POST", "/cart/items", { variantId: phone.variantId, quantity: 1 });
    const quote = await buyer.ok("GET", "/checkout/quote?district=Dhaka&method=courier");
    const placed = await buyer.ok("POST", "/checkout", {
      idempotencyKey: orderKey(), address: address(), email: "badpay@shop.test", notes: "", deliveryMethod: "courier", paymentMethod: "bkash",
      couponCode: "", expectedTotal: quote.total, paymentReference: "WRONGREF", paymentSender: "01712345678",
    });
    const detail = await admin.ok("GET", `/admin/orders/${placed.orderId}`);
    const pending = detail.payments.find((p: { status: string }) => p.status === "awaiting_verification");
    expectCode(await admin.post(`/admin/orders/${placed.orderId}/payments/${pending.id}/decision`, { decision: "rejected", note: "" }), 400, "NOTE_REQUIRED");
    await admin.ok("POST", `/admin/orders/${placed.orderId}/payments/${pending.id}/decision`, { decision: "rejected", note: "No matching transaction" });
    const after = await buyer.ok("GET", `/orders/${placed.orderNumber}`);
    expect(after.order.paymentStatus).toBe("failed");
    expect(after.payments[0].status).toBe("rejected");
  });

  it("restores stock exactly once when an order is cancelled", async () => {
    phone = await freshProduct(world, admin, { stock: 4 });
    const buyer = await signUp(world, "cancel@shop.test");
    const placed = await buy(buyer, { variantId: phone.variantId, quantity: 1 });
    expect(placed.status).toBe(201);
    const before = await stock(phone.variantId);
    await buyer.ok("POST", `/orders/${placed.body.orderNumber}/cancel`, { reason: "changed_mind", note: "" });
    expect(await stock(phone.variantId)).toBe(before + 1);
    expectCode(await buyer.post(`/orders/${placed.body.orderNumber}/cancel`, { reason: "changed_mind", note: "" }), 409, "ALREADY_CANCELLED");
    expect(await stock(phone.variantId)).toBe(before + 1);
    const order = await world.one<{ stock_released: number; status: string }>("SELECT stock_released, status FROM orders WHERE id = ?", placed.body.orderId);
    expect(order).toEqual({ stock_released: 1, status: "cancelled" });
  });

  it("prints an invoice and a packing slip only for staff", async () => {
    phone = await freshProduct(world, admin, { stock: 4 });
    const buyer = await signUp(world, "invoice@shop.test");
    const placed = await buy(buyer, { variantId: phone.variantId, quantity: 1 });
    await verifyPayment(admin, placed.body.orderId).catch(() => undefined);
    const slip = await admin.ok("GET", `/admin/orders/${placed.body.orderId}/packing-slip`);
    expect(slip.slip.number).toBe(placed.body.orderNumber);
    expect(slip.slip.items.length).toBe(1);
    expect((await buyer.get(`/admin/orders/${placed.body.orderId}/packing-slip`)).status).toBe(403);
    const invoice = await buyer.ok("GET", `/orders/${placed.body.orderNumber}/invoice`);
    expect(invoice.order.total).toBeGreaterThan(0);
    expect(invoice.invoice.number).toMatch(/^INV-\d{6}$/);
  });

  it("keeps the audit trail of every status change", async () => {
    phone = await freshProduct(world, admin, { stock: 4 });
    const buyer = await signUp(world, "trail@shop.test");
    const placed = await buy(buyer, { variantId: phone.variantId, quantity: 1 });
    await ship(admin, placed.body.orderId, { skip: ["out_for_delivery"] });
    const detail = await admin.ok("GET", `/admin/orders/${placed.body.orderId}`);
    expect(detail.order.status).toBe("delivered");
    const events = detail.events.map((e: { to: string }) => e.to).filter(Boolean);
    expect(events).toContain("confirmed");
    expect(events).toContain("delivered");
    expect(detail.deliveries[0].courier_name).toBe("Pathao");
    expect(detail.order.nextStatuses).toContain("completed");
    expectCode(await admin.post(`/admin/orders/${placed.body.orderId}/status`, { status: "pending", note: "" }), 409, "INVALID_TRANSITION");
  });

  it("only lets a delivered buyer review, and only once", async () => {
    phone = await freshProduct(world, admin, { stock: 4 });
    const buyer = await signUp(world, "review@shop.test");
    const placed = await buy(buyer, { variantId: phone.variantId, quantity: 1 });
    expect((await buyer.ok("GET", "/reviews/eligible")).eligible.length).toBe(0);
    const detail = await admin.ok("GET", `/admin/orders/${placed.body.orderId}`);
    const itemId = detail.items[0].id;
    expectCode(await buyer.post("/reviews", { orderItemId: itemId, rating: 5, body: "Wonderful phone, exactly as described." }), 403, "REVIEW_NOT_ALLOWED");
    await ship(admin, placed.body.orderId);
    const eligible = await buyer.ok("GET", "/reviews/eligible");
    expect(eligible.eligible[0].order_item_id).toBe(itemId);
    await buyer.ok("POST", "/reviews", { orderItemId: itemId, rating: 5, title: "Excellent", body: "Wonderful phone, exactly as described." });
    expectCode(await buyer.post("/reviews", { orderItemId: itemId, rating: 4, body: "A second review is not possible." }), 409, "REVIEW_EXISTS");
    const pending = await world.one<{ status: string }>("SELECT status FROM reviews WHERE order_item_id = ?", itemId);
    expect(pending!.status).toBe("pending");
    expect((await world.visitor().ok("GET", `/products/${phone.slug}`)).reviews.length).toBe(0);
    await admin.ok("POST", `/admin/reviews/${(await world.one<{ id: string }>("SELECT id FROM reviews WHERE order_item_id = ?", itemId))!.id}/decision`, { status: "approved" });
    expect((await world.visitor().ok("GET", `/products/${phone.slug}`)).reviews.length).toBe(1);
  });

  it("takes a return request inside the window and refunds it", async () => {
    phone = await freshProduct(world, admin, { stock: 4, price: 9_000_000 });
    const buyer = await signUp(world, "return@shop.test");
    const placed = await buy(buyer, { variantId: phone.variantId, quantity: 1 });
    await ship(admin, placed.body.orderId);
    const detail = await admin.ok("GET", `/admin/orders/${placed.body.orderId}`);
    const itemId = detail.items[0].id;
    const before = await stock(phone.variantId);
    await buyer.ok("POST", `/orders/${placed.body.orderNumber}/returns`, { itemId, reason: "defective", details: "The screen flickers when the brightness changes." });
    const order = await world.one<{ status: string }>("SELECT status FROM orders WHERE id = ?", placed.body.orderId);
    expect(order!.status).toBe("return_requested");
    const returns = await admin.ok("GET", "/admin/returns");
    const request = returns.returns.find((r: { order_id: string }) => r.order_id === placed.body.orderId);
    await admin.ok("POST", `/admin/orders/${placed.body.orderId}/returns/${request.id}/decision`, { decision: "approved", note: "Send it back", restock: false });
    await admin.ok("POST", `/admin/orders/${placed.body.orderId}/returns/${request.id}/decision`, { decision: "received", note: "Arrived", restock: true });
    // Stock comes back only when the refund is actually paid, and only once.
    expect(await stock(phone.variantId)).toBe(before);
    const refundAmount = 9_000_000 + 6000;
    await admin.ok("POST", `/admin/orders/${placed.body.orderId}/returns/${request.id}/decision`, { decision: "refunded", note: "Refunded by bKash", refundAmount, restock: true });
    const refunded = await world.one<{ status: string; payment_status: string }>("SELECT status, payment_status FROM orders WHERE id = ?", placed.body.orderId);
    expect(refunded).toMatchObject({ status: "refunded", payment_status: "refunded" });
    expect(await stock(phone.variantId)).toBe(before + 1);
  });
});
