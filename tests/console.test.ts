import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { World, expectCode, freshProduct, openShop, owner, signUp, type Client } from "./harness";

let world: World;
let admin: Client;
beforeAll(async () => {
  world = await World.create();
  admin = await owner(world);
  await openShop(world, admin);
});
afterAll(async () => { await world.close(); });

describe("console", () => {
  it("keeps Site Settings and Shop Settings apart, in both directions", async () => {
    const shopWithSite = await admin.put("/admin/settings/shop", { identity: { siteName: "Hijacked" } });
    expectCode(shopWithSite, 422, "SETTINGS_OWNERSHIP");
    const siteWithShop = await admin.put("/admin/settings/site", { business: { legalName: "Someone else" } });
    expectCode(siteWithShop, 422, "SETTINGS_OWNERSHIP");
    const both = await admin.put("/admin/settings/site", { general: { signupEnabled: true }, payments: { cod: { enabled: false } } });
    expectCode(both, 422, "SETTINGS_OWNERSHIP");
    const settings = await admin.ok("GET", "/admin/settings/site");
    expect(settings.site.identity.siteName).toBe("Voltra");
    expect(settings.shop).toBeUndefined();
  });

  it("refuses a blank or oversized shop name instead of silently saving it", async () => {
    const blank = await admin.put("/admin/settings/site", { identity: { siteName: "   " } });
    expectCode(blank, 422, "VALIDATION");
    expect(blank.body.error.details.fields["identity.siteName"]).toBeTruthy();
    const long = await admin.put("/admin/settings/site", { identity: { siteName: "N".repeat(81) } });
    expectCode(long, 422, "VALIDATION");
    expect((await admin.ok("GET", "/admin/settings/site")).site.identity.siteName).toBe("Voltra");
  });

  it("applies branding without a rebuild", async () => {
    const page = await world.fetch(new Request("https://shop.test/"));
    expect(await page.text()).toContain("--site-brand:#1f3cff");
    await admin.ok("PUT", "/admin/settings/site", { identity: { siteName: "Voltra Dhaka" }, appearance: { brandColor: "#ff5a1f", accentColor: "#101010" } });
    const branded = await world.fetch(new Request("https://shop.test/"));
    const html = await branded.text();
    expect(html).toContain("--site-brand:#ff5a1f");
    expect(html).toContain("--brand:var(--site-brand)");
    expect(html).toContain("Voltra Dhaka");
    const publicSettings = await world.visitor().ok("GET", "/session");
    expect(publicSettings.site.name).toBe("Voltra Dhaka");
    expect(publicSettings.site.colors.brand).toBe("#ff5a1f");
  });

  it("writes the announcement from Banner Management with display order", async () => {
    const banners = await admin.ok("GET", "/admin/banners");
    expect(banners.announcement).toBeTruthy();
    await admin.ok("PUT", "/admin/banners/announcement", { enabled: true, text: "Eid sale is live", link: "/shop", tone: "accent", position: 2 });
    const site = await admin.ok("GET", "/admin/settings/site");
    expect(site.site.navigation.announcement).toMatchObject({ enabled: true, text: "Eid sale is live", tone: "accent", position: 2 });
    expect((await world.visitor().ok("GET", "/session")).site.navigation.announcement.text).toBe("Eid sale is live");
    expect((await world.visitor().ok("GET", "/home")).announcement.position).toBe(2);
    const empty = await admin.put("/admin/banners/announcement", { enabled: true, text: "   ", link: "/shop", tone: "accent" });
    expectCode(empty, 422, "VALIDATION");
    expect(empty.body.error.details.fields.text).toBeTruthy();
    const off = await admin.put("/admin/banners/announcement", { enabled: false, text: "", link: "", tone: "ink", position: 0 });
    expect(off.status).toBe(200);
    await admin.ok("PUT", "/admin/banners/announcement", { enabled: true, text: "Eid sale is live", link: "/shop", tone: "accent", position: 0 });
  });

  it("lets the shop hide or show a homepage section and reorder it", async () => {
    const home = await admin.ok("GET", "/admin/homepage");
    const sections = home.sections.map((s: { id: string; key: string; heading: string; subheading: string; position: number; config: unknown }) => ({
      id: s.id, key: s.key, heading: s.heading, subheading: s.subheading, position: s.position, config: s.config, isEnabled: s.key !== "reviews",
    }));
    await admin.ok("PUT", "/admin/homepage", { sections });
    const after = await world.visitor().ok("GET", "/home");
    expect(after.sections.map((s: { key: string }) => s.key)).not.toContain("reviews");
    await admin.ok("PUT", "/admin/homepage", { sections: sections.map((s: { key: string; isEnabled: boolean }) => ({ ...s, isEnabled: true })) });
    expect((await world.visitor().ok("GET", "/home")).sections.map((s: { key: string }) => s.key)).toContain("reviews");
  });

  it("manages banners that the storefront actually shows", async () => {
    const image = await admin.upload("banner");
    expectCode(await admin.post("/admin/banners", { placement: "home_hero", title: "Winter offer", imageAssetId: "med_not_uploaded", tone: "ink" }), 400, "MEDIA_UNKNOWN");
    await admin.ok("POST", "/admin/banners", { placement: "home_hero", eyebrow: "Offer", title: "Winter offer", subtitle: "Laptops from ৳45,000", imageAssetId: image.id, link: "/laptops", ctaLabel: "Shop laptops", tone: "ink", position: 0, isActive: true });
    const publicHome = await world.visitor().ok("GET", "/home");
    const hero = publicHome.sections.find((s: { key: string }) => s.key === "hero");
    expect(JSON.stringify(hero)).toContain("Winter offer");
  });

  it("gives every role only what its permissions allow", async () => {
    const roles = await admin.ok("GET", "/admin/roles");
    expect(roles.roles.some((r: { id: string }) => r.id === "role_owner")).toBe(true);
    const support = roles.roles.find((r: { id: string }) => r.id === "role_support");
    const agent = await signUp(world, "agent@shop.test", "Support Agent");
    await admin.ok("POST", "/admin/staff", { email: "agent@shop.test", roleId: support.id });
    const session = await agent.refresh();
    expect(session.user.permissions).toContain("orders.view");
    expect(session.user.permissions).not.toContain("settings.shop");
    await agent.ok("GET", "/admin/orders");
    expectCode(await agent.get("/admin/settings/shop"), 403, "ADMIN_FORBIDDEN");
    expectCode(await agent.put("/admin/settings/shop", { pricing: { taxPercent: 5 } }), 403, "ADMIN_FORBIDDEN");
    expectCode(await admin.post("/admin/staff", { email: "nobody@shop.test", roleId: support.id }), 404, "NO_ACCOUNT");
    const staff = await admin.ok("GET", "/admin/roles");
    const self = staff.members.find((s: { role_id: string }) => s.role_id === "role_owner");
    expectCode(await admin.delete(`/admin/staff/${self.user_id}`), 400, "SELF");
    await admin.ok("DELETE", `/admin/staff/${(await world.one<{ user_id: string }>("SELECT user_id FROM admin_members WHERE role_id = ?", support.id))!.user_id}`);
    expectCode(await agent.get("/admin/orders"), 403, "ADMIN_FORBIDDEN");
  });

  it("counts customers, orders and money from real rows", async () => {
    const p = await freshProduct(world, admin, { stock: 4, price: 3_000_000 });
    const buyer = await signUp(world, "analytics@shop.test", "Analytics Buyer");
    await buyer.ok("POST", "/cart/items", { variantId: p.variantId, quantity: 1 });
    const quote = await buyer.ok("GET", "/checkout/quote?district=Dhaka&method=courier");
    await buyer.ok("POST", "/checkout", { idempotencyKey: "analytics-key-0001", address: { fullName: "Karim Ahmed", phone: "01912345678", addressLine: "Flat 3B, House 12", district: "Dhaka", area: "Dhanmondi", postalCode: "1205", instructions: "" }, email: "analytics@shop.test", notes: "", deliveryMethod: "courier", paymentMethod: "cod", couponCode: "", expectedTotal: quote.total });
    const dashboard = await admin.ok("GET", "/admin/dashboard?range=30");
    const orders = await world.one<{ n: number }>("SELECT COUNT(*) n FROM orders");
    expect(dashboard.totals.orders).toBe(orders!.n);
    expect(dashboard.totals.revenue).toBeGreaterThanOrEqual(0);
    const revenue = await world.one<{ total: number }>("SELECT COALESCE(SUM(total_minor),0) total FROM orders WHERE status <> 'cancelled'");
    expect(dashboard.totals.revenue).toBe(revenue!.total);
    expect(dashboard.recentOrders.length).toBeGreaterThan(0);
    expect(dashboard.series.length).toBeGreaterThan(0);
    const analytics = await admin.ok("GET", "/admin/analytics?range=7d");
    expect(analytics.range.days).toBe(7);
    const customers = await admin.ok("GET", "/admin/customers?q=analytics");
    expect(customers.items[0].email).toBe("analytics@shop.test");
    expect(customers.items[0].orders).toBe(1);
    const one = await admin.ok("GET", `/admin/customers/${customers.items[0].id}`);
    expect(one.orders.length).toBe(1);
    expect(one.customer.email).toBe("analytics@shop.test");
  });

  it("logs every email it sends and proves the sender", async () => {
    const log = await admin.ok("GET", "/admin/email-log");
    expect(log.logs.length).toBeGreaterThan(0);
    expect(log.logs.some((e: { template: string }) => e.template === "verifyEmail")).toBe(true);
    const emailStatus = await admin.ok("GET", "/admin/settings/email/status");
    expect(emailStatus.provider).toBe("ready");
    expect(emailStatus.sender).toBe("ready");
    const test = await admin.ok("POST", "/admin/settings/email/test", { to: "owner@shop.test" });
    expect(test.ok).toBe(true);
    expect(world.mails.some((m) => m.subject === "Test email from your shop")).toBe(true);
    const failed = await admin.ok("GET", "/admin/email-log?status=failed");
    expect(Array.isArray(failed.logs)).toBe(true);
  });

  it("never shows the API key in any console payload", async () => {
    const health = await admin.ok("GET", "/admin/health");
    const settings = await admin.ok("GET", "/admin/settings/site");
    const text = JSON.stringify({ health, settings });
    expect(text).not.toContain("test-brevo-key");
    expect(health.config.find((c: { key: string }) => c.key === "BREVO_API_KEY").state).toBe("ready");
    expect(health.checks.find((c: { key: string }) => c.key === "migrations").state).toBe("ready");
  });

  it("records who changed what", async () => {
    const p = await freshProduct(world, admin, { stock: 3 });
    await admin.ok("POST", `/admin/variants/${p.variantId}/stock`, { mode: "add", value: 2, reason: "Supplier delivery" });
    await admin.ok("PUT", "/admin/settings/shop", { inventory: { lowStockThreshold: 4 } });
    const audit = await admin.ok("GET", "/admin/audit");
    const actions = audit.items.map((l: { action: string }) => l.action);
    expect(actions).toContain("stock.adjust");
    expect(actions).toContain("settings.shop");
    expect(audit.items.map((l: { actor_label: string }) => l.actor_label)).toContain("owner@shop.test");
    expect(JSON.stringify(audit)).not.toContain("correct-horse");
  });

  it("replies to a customer message through the shop inbox", async () => {
    const visitor = world.visitor();
    await visitor.ok("POST", "/contact", { name: "Rumana Islam", email: "rumana@shop.test", phone: "01812345678", subject: "Warranty question", message: "Does the used ThinkPad come with a warranty?", orderNumber: "" });
    const inbox = await admin.ok("GET", "/admin/messages");
    const message = inbox.messages.find((m: { email: string }) => m.email === "rumana@shop.test");
    expect(message).toBeTruthy();
    await admin.ok("POST", `/admin/messages/${message.id}/reply`, { reply: "Yes, six months on the laptop and the battery." });
    expect(world.mails.some((m) => m.to === "rumana@shop.test" && m.subject.startsWith("Re: Warranty question"))).toBe(true);
    const after = await admin.ok("GET", "/admin/messages");
    expect(after.messages.find((m: { id: string }) => m.id === message.id).status).toBe("closed");
  });

  it("publishes a content page and edits the FAQ list", async () => {
    await admin.ok("GET", "/admin/pages");
    await admin.ok("PUT", "/admin/pages/about", { title: "About Voltra", metaDescription: "Who we are and how we grade used devices.", body: "We test every used device before it reaches the shelf.", isPublished: true });
    const page = await world.visitor().ok("GET", "/pages/about");
    expect(page.page.title).toBe("About Voltra");
    await admin.ok("POST", "/admin/faqs", { question: "Do you deliver outside Dhaka?", answer: "Yes, to all 64 districts by courier.", position: 1, isPublished: true });
    const faqs = await world.visitor().ok("GET", "/faqs");
    expect(faqs.faqs.some((f: { question: string }) => f.question.includes("outside Dhaka"))).toBe(true);
    // The page shows when the answers were last changed, so the timestamp has to follow the newest edit.
    expect(faqs.updatedAt).toBe(Date.now());
    const reserved = await admin.put("/admin/pages/about", { title: "x", metaDescription: "", body: "", isPublished: true });
    expectCode(reserved, 422, "VALIDATION");
  });

  it("shows every console screen to an owner without a server error", async () => {
    for (const path of ["/admin/dashboard", "/admin/analytics", "/admin/products", "/admin/inventory", "/admin/categories", "/admin/brands", "/admin/orders", "/admin/returns", "/admin/payments", "/admin/customers", "/admin/reviews", "/admin/coupons", "/admin/banners", "/admin/homepage", "/admin/pages", "/admin/faqs", "/admin/messages", "/admin/newsletter", "/admin/email-log", "/admin/roles", "/admin/zones", "/admin/settings/site", "/admin/settings/shop", "/admin/health", "/admin/audit", "/admin/notifications"]) {
      const reply = await admin.get(path);
      expect({ path, status: reply.status }).toEqual({ path, status: 200 });
    }
  });
});
