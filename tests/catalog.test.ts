import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { World, expectCode, freshProduct, listProduct, openShop, owner, ship, signUp, verifyPayment, type Client } from "./harness";

let world: World;
let admin: Client;
beforeAll(async () => {
  world = await World.create();
  admin = await owner(world);
  await openShop(world, admin);
});
afterAll(async () => { await world.close(); });

describe("catalog", () => {
  it("validates a product before it can be published", async () => {
    const base = {
      name: "Test validation phone", categoryId: "cat_smartphones", description: "A phone used to prove that validation works.",
      condition: "used", images: [], variants: [{ sku: "VAL-1", price: 1_000_000, stock: 1 }], specs: {},
    };
    expectCode(await admin.post("/admin/products", { ...base, conditionGrade: "" }), 422, "VALIDATION");
    expectCode(await admin.post("/admin/products", { ...base, conditionGrade: "a" }), 422, "VALIDATION");
    const made = await admin.ok("POST", "/admin/products", { ...base, conditionGrade: "a", batteryHealth: 91, conditionNotes: "Tested", status: "published" });
    expectCode(await admin.post("/admin/products", { ...base, name: "Second phone", conditionGrade: "a", batteryHealth: 90, conditionNotes: "Tested" }), 409, "SKU_TAKEN");
    const stored = await world.one<{ condition: string; condition_grade: string }>("SELECT condition, condition_grade FROM products WHERE id = ?", made.id);
    expect(stored).toEqual({ condition: "used", condition_grade: "a" });
  });

  it("refuses to publish a product twice under the same slug", async () => {
    const first = await listProduct(world, admin);
    const second = await listProduct(world, admin);
    expect(first.slug).not.toBe(second.slug);
    expect(first.slug).toBe("samsung-galaxy-s24-256-gb");
    expect(second.slug).toMatch(/^samsung-galaxy-s24-256-gb-\d$/);
  });

  it("filters, sorts and counts the storefront from real data", async () => {
    const cheap = await freshProduct(world, admin, { stock: 3, price: 2_000_000 });
    const costly = await freshProduct(world, admin, { stock: 0, price: 20_000_000 });
    const used = await freshProduct(world, admin, { stock: 2, price: 8_000_000, condition: "used" });
    const view = world.visitor();
    const all = await view.ok("GET", "/products?category=smartphones&pageSize=60");
    expect(all.total).toBeGreaterThanOrEqual(3);
    const cheapOnly = await view.ok("GET", "/products?minPrice=1000000&maxPrice=3000000&category=smartphones&pageSize=60");
    expect(cheapOnly.items.map((p: { id: string }) => p.id)).toContain(cheap.id);
    expect(cheapOnly.items.map((p: { id: string }) => p.id)).not.toContain(costly.id);
    const sorted = await view.ok("GET", "/products?category=smartphones&sort=price_asc&pageSize=60");
    const prices = sorted.items.map((p: { price: number }) => p.price);
    expect([...prices].sort((a, b) => a - b)).toEqual(prices);
    const inStock = await view.ok("GET", "/products?category=smartphones&inStock=1&pageSize=60");
    expect(inStock.items.map((p: { id: string }) => p.id)).not.toContain(costly.id);
    const usedOnly = await view.ok("GET", "/products?condition=used&pageSize=60");
    expect(usedOnly.items.every((p: { condition: string }) => p.condition === "used")).toBe(true);
    expect(usedOnly.items.map((p: { id: string }) => p.id)).toContain(used.id);
    const searched = await view.ok("GET", `/products?q=${encodeURIComponent("Test Phone")}&pageSize=60`);
    expect(searched.items.length).toBeGreaterThan(0);
    expect((await view.ok("GET", "/products?q=zzzzzz")).items.length).toBe(0);
    const suggestion = await view.ok("GET", "/search/suggest?q=Test");
    expect(suggestion.products.length).toBeGreaterThan(0);
  });

  it("shows only filter values that lead somewhere", async () => {
    const view = world.visitor();
    await view.ok("POST", "/admin/products", {}).catch(() => undefined);
    const listed = await view.ok("GET", "/products?category=smartphones");
    expect(Array.isArray(listed.specFilters)).toBe(true);
    for (const field of listed.specFilters) {
      for (const value of field.values) expect(value.count).toBeGreaterThan(0);
    }
    expect(listed.facets.categories.length).toBeGreaterThan(0);
    expect(listed.facets.price.max).toBeGreaterThan(0);
  });

  it("serves a product page with honest condition details", async () => {
    const used = await freshProduct(world, admin, { condition: "used", stock: 2 });
    const detail = await world.visitor().ok("GET", `/products/${used.slug}`);
    expect(detail.product.condition).toBe("used");
    expect(detail.product.grade).toBe("a");
    expect(detail.product.batteryHealth).toBe(88);
    expect(detail.product.conditionNotes).toContain("Small mark");
    expect(detail.product.variants[0].price).toBe(5_000_000);
    expect((await world.visitor().get("/products/does-not-exist")).status).toBe(404);
  });

  it("keeps drafts out of the shop", async () => {
    const draft = await freshProduct(world, admin);
    await admin.ok("POST", `/admin/products/${draft.id}/status`, { status: "draft" });
    expect((await world.visitor().get(`/products/${draft.slug}`)).status).toBe(404);
    const listed = await world.visitor().ok("GET", "/products?pageSize=60");
    expect(listed.items.map((p: { id: string }) => p.id)).not.toContain(draft.id);
    await admin.ok("POST", `/admin/products/${draft.id}/status`, { status: "published" });
    expect((await world.visitor().get(`/products/${draft.slug}`)).status).toBe(200);
  });

  it("adjusts stock from the inventory screen and never below zero", async () => {
    const p = await freshProduct(world, admin, { stock: 5 });
    const adjusted = await admin.ok("POST", `/admin/variants/${p.variantId}/stock`, { mode: "add", value: -2, reason: "Damaged in the shop" });
    expect(adjusted.stock).toBe(3);
    expectCode(await admin.post(`/admin/variants/${p.variantId}/stock`, { mode: "add", value: -9, reason: "Typo" }), 400, "STOCK_NEGATIVE");
    const inventory = await admin.ok("GET", "/admin/inventory");
    expect(Array.isArray(inventory.items)).toBe(true);
    expect(inventory.items.some((v: { id: string }) => v.id === p.variantId)).toBe(true);
  });

  it("archives a product instead of deleting one that is on an order", async () => {
    const p = await freshProduct(world, admin, { stock: 2 });
    const buyer = await signUp(world, "archive@shop.test");
    await buyer.ok("POST", "/cart/items", { variantId: p.variantId, quantity: 1 });
    const quote = await buyer.ok("GET", "/checkout/quote?district=Dhaka&method=courier");
    await buyer.ok("POST", "/checkout", { idempotencyKey: "archive-key-0001", address: { fullName: "Karim Ahmed", phone: "01912345678", addressLine: "Flat 3B, House 12", district: "Dhaka", area: "Dhanmondi", postalCode: "1205", instructions: "" }, email: "archive@shop.test", notes: "", deliveryMethod: "courier", paymentMethod: "cod", couponCode: "", expectedTotal: quote.total });
    const deleted = await admin.ok("DELETE", `/admin/products/${p.id}`);
    expect(deleted.archived).toBe(true);
    const row = await world.one<{ status: string }>("SELECT status FROM products WHERE id = ?", p.id);
    expect(row!.status).toBe("archived");
    const extra = await freshProduct(world, admin, { stock: 1 });
    expect((await admin.ok("DELETE", `/admin/products/${extra.id}`)).archived).toBe(false);
    expect(await world.one("SELECT 1 FROM products WHERE id = ?", extra.id)).toBeNull();
  });

  it("lets an editor write stock but not publish", async () => {
    const role = await admin.ok("POST", "/admin/roles", { name: "Stock keeper", description: "Stock only", permissions: ["inventory.manage", "products.view"] });
    const staff = await signUp(world, "stock@shop.test", "Stock Keeper");
    await admin.ok("POST", "/admin/staff", { email: "stock@shop.test", roleId: (await world.one<{ id: string }>("SELECT id FROM admin_roles WHERE name = 'Stock keeper'"))!.id });
    void role;
    const p = await freshProduct(world, admin, { stock: 4 });
    expect((await staff.ok("POST", `/admin/variants/${p.variantId}/stock`, { mode: "add", value: 1, reason: "Delivery" })).stock).toBe(5);
    expectCode(await staff.post("/admin/products", {}), 403, "ADMIN_FORBIDDEN");
    expectCode(await staff.get("/admin/orders"), 403, "ADMIN_FORBIDDEN");
    const health = await staff.ok("GET", "/admin/health");
    expect(health.checks.length).toBeGreaterThan(3);
  });

  it("moderates reviews and republishes the rating from approved reviews only", async () => {
    const p = await freshProduct(world, admin, { stock: 2 });
    const buyer = await signUp(world, "rating@shop.test");
    await buyer.ok("POST", "/cart/items", { variantId: p.variantId, quantity: 1 });
    const quote = await buyer.ok("GET", "/checkout/quote?district=Dhaka&method=courier");
    const placed = await buyer.ok("POST", "/checkout", { idempotencyKey: "rating-key-0001", address: { fullName: "Karim Ahmed", phone: "01912345678", addressLine: "Flat 3B, House 12", district: "Dhaka", area: "Dhanmondi", postalCode: "1205", instructions: "" }, email: "rating@shop.test", notes: "", deliveryMethod: "courier", paymentMethod: "cod", couponCode: "", expectedTotal: quote.total });
    await verifyPayment(admin, placed.orderId).catch(() => undefined);
    await ship(admin, placed.orderId);
    const itemId = (await admin.ok("GET", `/admin/orders/${placed.orderId}`)).items[0].id;
    await buyer.ok("POST", "/reviews", { orderItemId: itemId, rating: 4, title: "Good value", body: "The laptop is fast and the battery lasts a full day." });
    const queue = await admin.ok("GET", "/admin/reviews?status=pending");
    const review = queue.reviews.find((r: { order_number: string }) => r.order_number === placed.orderNumber);
    expect(review).toBeTruthy();
    await admin.ok("POST", `/admin/reviews/${review.id}/decision`, { status: "approved", note: "Read and approved" });
    const product = await world.one<{ rating_avg: number; rating_count: number }>("SELECT rating_avg, rating_count FROM products WHERE id = ?", p.id);
    expect(product).toEqual({ rating_avg: 4, rating_count: 1 });
    await admin.ok("POST", `/admin/reviews/${review.id}/decision`, { status: "rejected", note: "Removed after a report" });
    expect(await world.one<{ rating_count: number }>("SELECT rating_count FROM products WHERE id = ?", p.id)).toEqual({ rating_count: 0 });
  });

  it("edits the specifications a category uses", async () => {
    const before = await admin.ok("GET", "/admin/categories");
    const phones = before.categories.find((c: { slug: string }) => c.slug === "smartphones");
    expect(phones).toBeTruthy();
    expect(Array.isArray(phones.specs)).toBe(true);
    const keep = (phones.specs as { key: string; label: string; type: string; unit: string; options: string[]; group: string; position: number; isEnabled: number; isFilterable: number; isUsedOnly: number }[]).map((f: { key: string; label: string; type: string; unit: string; options: string[]; group: string; position: number; isEnabled: number; isFilterable: number; isUsedOnly: number }) => ({
      key: f.key, label: f.label, type: f.type, unit: f.unit ?? "", options: f.options ?? [], group: f.group ?? "Details",
      position: f.position, isEnabled: Boolean(f.isEnabled), isFilterable: Boolean(f.isFilterable), isUsedOnly: Boolean(f.isUsedOnly),
    }));
    await admin.ok("PUT", `/admin/categories/${phones.id}`, { name: phones.name, position: phones.position, isActive: true, specs: [...keep, { key: "camera", label: "Camera", type: "text", unit: "MP", group: "Camera", position: 99, isFilterable: false, isEnabled: true }] });
    const after = await admin.ok("GET", "/admin/categories");
    const updated = after.categories.find((c: { id: string }) => c.id === phones.id);
    expect(updated.specs.map((f: { key: string }) => f.key)).toContain("camera");
  });

  it("keeps laptop products out of the smartphones list and vice-versa (regression)", async () => {
    // freshProduct ignores categoryId/brandId, so use listProduct directly with overrides.
    const laptop = await listProduct(world, admin, { name: "ThinkPad T14", categoryId: "cat_laptops", brandId: "brd_lenovo" });
    const phone  = await listProduct(world, admin, { name: "Galaxy A15",   categoryId: "cat_smartphones", brandId: "brd_samsung" });
    const view = world.visitor();
    const smartphones = await view.ok("GET", "/products?category=smartphones&pageSize=60");
    const laptops = await view.ok("GET", "/products?category=laptops&pageSize=60");
    expect(smartphones.items.map((p: { id: string }) => p.id)).toContain(phone.id);
    expect(smartphones.items.map((p: { id: string }) => p.id)).not.toContain(laptop.id);
    expect(laptops.items.map((p: { id: string }) => p.id)).toContain(laptop.id);
    expect(laptops.items.map((p: { id: string }) => p.id)).not.toContain(phone.id);
  });

});

