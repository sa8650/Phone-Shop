import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ADDRESS, PASSWORD, World, expectCode, freshProduct, openShop, orderKey, owner, signUp, type Client } from "./harness";

let world: World;
let admin: Client;
let phone: { slug: string; variantId: string };

beforeAll(async () => {
  world = await World.create();
  admin = await owner(world);
  await openShop(world, admin);
  phone = await freshProduct(world, admin, { stock: 5 });
});
afterAll(async () => { await world.close(); });

const setVerification = async (required: boolean) => {
  const site = await admin.ok<{ site: { general: Record<string, unknown> } }>("GET", "/admin/settings/site");
  await admin.ok("PUT", "/admin/settings/site", { general: { ...site.site.general, emailVerificationRequired: required } });
};

describe("email verification setting", () => {
  it("creates a usable session without an OTP when verification is off", async () => {
    await setVerification(false);
    const client = world.visitor();
    const registered = await client.ok("POST", "/auth/register", {
      fullName: "No OTP Person", email: "no-otp@shop.test", password: PASSWORD, acceptTerms: true,
    });
    expect(registered.next).toBe("signed-in");
    expect(registered.user.email).toBe("no-otp@shop.test");
    expect(world.mails.some((mail) => mail.to === "no-otp@shop.test" && /^\\d{6} is your/.test(mail.subject))).toBe(false);
    const session = await client.refresh();
    expect(session.user.email).toBe("no-otp@shop.test");
  });

  it("enforces verification on the server again once it is on", async () => {
    await setVerification(true);
    const client = world.visitor();
    const registered = await client.ok("POST", "/auth/register", {
      fullName: "Pending Person", email: "pending@shop.test", password: PASSWORD, acceptTerms: true,
    });
    expect(registered.next).toBe("verify");
    const denied = await world.visitor().post("/auth/login", { email: "pending@shop.test", password: PASSWORD });
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe("EMAIL_UNVERIFIED");
    expect(denied.body.error.details).toMatchObject({ email: "pending@shop.test", next: "verify", canResend: true });

    // The resend route works for an address that is still pending, and the new code finishes it.
    await client.ok("POST", "/auth/resend-otp", { email: "pending@shop.test", purpose: "verify_email" });
    const code = world.code("pending@shop.test");
    const verified = await client.ok("POST", "/auth/verify-email", { email: "pending@shop.test", code });
    expect(verified.user.email).toBe("pending@shop.test");
  });

  it("publishes the switch so the interface can explain the flow", async () => {
    const session = await world.visitor().ok("GET", "/session");
    expect(session.site.general.emailVerificationRequired).toBe(true);
  });
});

describe("custom manual payment methods", () => {
  let methodId = "";
  const method = async (overrides: Record<string, unknown> = {}) => admin.ok<{ method: { id: string; code: string } }>("POST", "/admin/payment-methods", {
    label: "USDT", kind: "crypto", instructions: "Send USDT on TRC20 only.", accountNumber: "TWalletAddress123",
    accountName: "Shop treasury", network: "TRC20", requirements: ["reference", "senderNumber"], isActive: true, position: 20,
    ...overrides,
  });

  it("creates a method, shows it at checkout and keeps the payment pending", async () => {
    const created = await method();
    methodId = created.method.id;
    expect(created.method.code).toBe("usdt");
    const buyer = await signUp(world, "crypto@shop.test");
    await buyer.ok("POST", "/cart/items", { variantId: phone.variantId, quantity: 1 });
    const quote = await buyer.ok("GET", "/checkout/quote?district=Dhaka&method=courier");
    const listed = quote.paymentMethods.find((m: { id: string }) => m.id === "usdt");
    expect(listed).toMatchObject({ label: "USDT", network: "TRC20", accountNumber: "TWalletAddress123" });
    expect(listed.requirements).toEqual(["reference", "senderNumber"]);
    expectCode(await buyer.post("/checkout", {
      idempotencyKey: orderKey(), address: ADDRESS, email: "crypto@shop.test", notes: "", deliveryMethod: "courier",
      paymentMethod: "usdt", couponCode: "", expectedTotal: quote.total,
    }), 422, "VALIDATION");
    const placed = await buyer.ok("POST", "/checkout", {
      idempotencyKey: orderKey(), address: ADDRESS, email: "crypto@shop.test", notes: "", deliveryMethod: "courier",
      paymentMethod: "usdt", couponCode: "", expectedTotal: quote.total, paymentReference: "0xabc123", paymentSender: "TFromWallet",
    });
    const detail = await buyer.ok("GET", `/orders/${placed.orderNumber}`);
    expect(detail.order.paymentStatus).toBe("awaiting_verification");
    expect(detail.order.paymentMethodLabel).toBe("USDT");
    expect(detail.paymentMethodDetails).toMatchObject({ id: "usdt", instructions: "Send USDT on TRC20 only." });
    const row = await world.one<{ method: string; status: string }>("SELECT method, status FROM payments WHERE order_id = ?", placed.orderId);
    expect(row).toEqual({ method: "usdt", status: "awaiting_verification" });
  });

  it("refuses to delete a method that already handled a payment", async () => {
    const blocked = await admin.delete(`/admin/payment-methods/${methodId}`);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe("METHOD_IN_USE");
    await admin.ok("PUT", `/admin/payment-methods/${methodId}`, {
      label: "USDT", kind: "crypto", instructions: "Send USDT on TRC20 only.", accountNumber: "TWalletAddress123",
      accountName: "Shop treasury", network: "TRC20", requirements: ["reference", "senderNumber"], isActive: false, position: 20,
    });
    const quote = await world.visitor().ok("GET", "/checkout/quote?district=Dhaka&method=courier");
    expect(quote.paymentMethods.some((m: { id: string }) => m.id === "usdt")).toBe(false);
  });
});

describe("category safety", () => {
  it("keeps names and web addresses unique", async () => {
    const made = await admin.ok<{ category: { id: string; slug: string } }>("POST", "/admin/categories", { name: "Tablets", blurb: "Big screens", isActive: true });
    expect(made.category.slug).toBe("tablets");
    expectCode(await admin.post("/admin/categories", { name: "tablets" }), 409, "CATEGORY_NAME_TAKEN");
    const renamed = await admin.put(`/admin/categories/${made.category.id}`, { name: "Tablets", blurb: "Big screens", description: "", position: 9, isActive: true, specs: [] });
    expect(renamed.status).toBe(200);
  });

  it("hides an inactive category from the shop and the new-product form but leaves its products alone", async () => {
    const product = await freshProduct(world, admin, { stock: 2 });
    const row = await world.one<{ category_id: string }>("SELECT category_id FROM products WHERE id = ?", product.id);
    await admin.ok("PATCH", `/admin/categories/${row.category_id}/status`, { isActive: false });
    const home = await world.visitor().ok("GET", "/home");
    const categories = home.sections.find((section: { key: string }) => section.key === "categories").categories as { id: string }[];
    expect(categories.some((category) => category.id === row.category_id)).toBe(false);
    const list = await admin.ok<{ categories: { id: string }[] }>("GET", "/admin/products");
    expect(list.categories.some((category) => category.id === row.category_id)).toBe(false);
    const stillThere = await world.visitor().get(`/products/${product.slug}`);
    expect(stillThere.status).toBe(200);
    await admin.ok("PATCH", `/admin/categories/${row.category_id}/status`, { isActive: true });
  });

  it("requires a destination before deleting a category that still has products", async () => {
    const product = await freshProduct(world, admin, { stock: 2 });
    const source = await world.one<{ category_id: string }>("SELECT category_id FROM products WHERE id = ?", product.id);
    const target = await admin.ok<{ category: { id: string } }>("POST", "/admin/categories", { name: `Overflow ${Date.now()}`, blurb: "", isActive: true });
    const blocked = await admin.delete(`/admin/categories/${source.category_id}`);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe("CATEGORY_HAS_PRODUCTS");
    const moved = await admin.ok<{ movedProducts: number }>("DELETE", `/admin/categories/${source.category_id}?reassignTo=${target.category.id}`);
    expect(moved.movedProducts).toBeGreaterThan(0);
    expect(await world.one("SELECT id FROM categories WHERE id = ?", source.category_id)).toBeNull();
    expect((await world.one<{ category_id: string }>("SELECT category_id FROM products WHERE id = ?", product.id))!.category_id).toBe(target.category.id);
    expect((await world.visitor().get(`/products/${product.slug}`)).status).toBe(200);
  });
});

describe("hero banners", () => {
  it("serves desktop and mobile crops plus the side stack from the database", async () => {
    const desktop = await admin.upload("banner");
    const mobile = await admin.upload("banner");
    const hero = await admin.ok<{ id: string }>("POST", "/admin/banners", {
      placement: "home_hero", title: "Weekend stock drop", subtitle: "Phones added every Friday.", alt: "Phones on a table",
      imageAssetId: desktop.id, imageMobileAssetId: mobile.id, link: "/shop", ctaLabel: "Shop", tone: "ink", position: 5, isActive: true,
    });
    const side = await admin.ok<{ id: string }>("POST", "/admin/banners", {
      placement: "home_strip", slot: "hero_side", title: "Trade in", link: "/shop?condition=used", ctaLabel: "See", tone: "accent", position: 5, isActive: true,
    });
    const home = await world.visitor().ok("GET", "/home");
    const section = home.sections.find((s: { key: string }) => s.key === "hero");
    const slide = section.banners.find((banner: { id: string }) => banner.id === hero.id);
    const mobileAsset = await world.one<{ object_key: string }>("SELECT object_key FROM media_assets WHERE id = ?", mobile.id);
    expect(slide).toMatchObject({ title: "Weekend stock drop", imageMobile: `/media/${mobileAsset.object_key}`, alt: "Phones on a table" });
    expect(section.sideBanners.some((banner: { id: string }) => banner.id === side.id)).toBe(true);

    await admin.ok("PATCH", `/admin/banners/${side.id}/active`, { isActive: false });
    const hidden = await world.visitor().ok("GET", "/home");
    expect(hidden.sections.find((s: { key: string }) => s.key === "hero").sideBanners.some((banner: { id: string }) => banner.id === side.id)).toBe(false);

    const reordered = await admin.post("/admin/banners/reorder", { ids: [hero.id], placement: "home_hero", slot: "" });
    expect(reordered.status).toBe(200);
  });
});

describe("buyer and seller chat", () => {
  let conversationId = "";
  let token = "";
  let guest: Client;

  it("starts a guest conversation and remembers it with a private token", async () => {
    guest = world.visitor();
    const created = await guest.ok<{ conversation: { id: string }; token: string }>("POST", "/chat", {
      name: "Guest Buyer", email: "chat-guest@shop.test", message: "Is the phone still in stock?",
    });
    conversationId = created.conversation.id;
    token = created.token;
    expect(token.length).toBeGreaterThan(20);
    const stored = await world.one<{ token_hash: string }>("SELECT token_hash FROM conversations WHERE id = ?", conversationId);
    expect(stored.token_hash).not.toBe(token);
    expect(token).not.toBe(stored.token_hash);
  });

  it("only lets the holder of the token or the owner read the thread", async () => {
    expectCode(await world.visitor().get(`/chat/${conversationId}`), 404, "NOT_FOUND");
    const mine = await guest.ok<{ messages: { body: string }[] }>("GET", `/chat/${conversationId}`, undefined, { "x-chat-token": token });
    expect(mine.messages[0]!.body).toBe("Is the phone still in stock?");
  });

  it("lets staff reply and the buyer poll the reply without refreshing", async () => {
    expectCode(await world.visitor().get("/admin/conversations"), 401, "UNAUTHORIZED");
    const inbox = await admin.ok<{ conversations: { id: string; unread: number; name: string }[] }>("GET", "/admin/conversations?status=open");
    expect(inbox.conversations.find((item) => item.id === conversationId)?.unread).toBeGreaterThan(0);
    await admin.ok("POST", `/admin/conversations/${conversationId}/messages`, { message: "Yes, six units left." });
    const poll = await guest.ok<{ messages: { sender: string; body: string }[] }>("GET", `/chat/${conversationId}?after=0`, undefined, { "x-chat-token": token });
    expect(poll.messages.map((message) => message.sender)).toEqual(["customer", "staff"]);
    const updated = await admin.ok<{ conversation: { status: string } }>("GET", `/admin/conversations/${conversationId}`);
    expect(updated.conversation.status).toBe("pending");
  });

  it("closes a thread and refuses further customer messages", async () => {
    await admin.ok("PATCH", `/admin/conversations/${conversationId}`, { status: "closed" });
    expectCode(await guest.post(`/chat/${conversationId}/messages`, { message: "One more thing" }, { "x-chat-token": token }), 409, "CHAT_CLOSED");
  });

  it("shows a signed-in customer only their own conversations", async () => {
    const customer = await signUp(world, "chat-owner@shop.test");
    const mine = await customer.ok<{ conversations: unknown[] }>("GET", "/chat");
    expect(mine.conversations).toEqual([]);
    const created = await customer.ok<{ conversation: { id: string } }>("POST", "/chat", { message: "Question about my order." });
    const list = await customer.ok<{ conversations: { id: string }[] }>("GET", "/chat");
    expect(list.conversations.map((item) => item.id)).toEqual([created.conversation.id]);
    const stranger = await signUp(world, "chat-stranger@shop.test");
    expectCode(await stranger.get(`/chat/${created.conversation.id}`), 404, "NOT_FOUND");
  });
});
