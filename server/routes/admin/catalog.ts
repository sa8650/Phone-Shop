import { Hono } from "hono";
import { z } from "zod";
import { CONDITION_GRADES, CONDITIONS, PERMISSIONS, slugify, type Condition } from "../../../shared/domain";
import type { AppEnv, Ctx } from "../../env";
import { newId } from "../../lib/crypto";
import { likeTerm, readPage, paged } from "../../lib/db";
import { AppError, badRequest, conflict, notFound } from "../../lib/errors";
import { assertAssets, deleteUnusedAssets } from "../../lib/media";
import { auditStmt } from "../../lib/notify";
import { requirePermission } from "../../lib/session";
import { getSettings } from "../../lib/settings";
import { minor, readBody, text } from "../../lib/validate";
import { recomputeProductsForVariants } from "../../services/orders";
import { resolveSpecs, resolveSpecsForAdmin, type SpecOverride } from "../../../shared/specs";

export const adminCatalog = new Hono<AppEnv>();

const sid = z.string().trim().min(3).max(60);
const optionalId = z.union([z.literal(""), sid]).optional().default("");
const dateOrNull = z.number().int().positive().nullable().optional().default(null);

const variantSchema = z.object({
  id: optionalId,
  name: z.string().trim().max(80).optional().default("Default"),
  sku: text("SKU", 2, 60).transform((v) => v.toUpperCase()),
  barcode: z.string().trim().max(60).optional().default(""),
  price: minor,
  compareAt: z.number().int().min(0).max(20_000_000_00).nullable().optional().default(null),
  salePrice: z.number().int().min(0).max(20_000_000_00).nullable().optional().default(null),
  saleStartsAt: dateOrNull,
  saleEndsAt: dateOrNull,
  stock: z.number().int().min(0).max(100000),
  lowStockThreshold: z.number().int().min(0).max(10000).nullable().optional().default(null),
  options: z.record(z.string().max(40), z.string().max(60)).optional().default({}),
  isActive: z.boolean().optional().default(true),
});

const productSchema = z.object({
  name: text("Product name", 3, 160),
  slug: z.string().trim().max(90).optional().default(""),
  categoryId: sid,
  brandId: optionalId,
  summary: z.string().trim().max(300).optional().default(""),
  description: text("Description", 20, 8000),
  condition: z.enum(["new", "used"]),
  conditionGrade: z.union([z.literal(""), z.enum(["a-plus", "a", "b", "c"])]).optional().default(""),
  conditionNotes: z.string().trim().max(2000).optional().default(""),
  repairHistory: z.string().trim().max(1000).optional().default(""),
  accessoriesIncluded: z.string().trim().max(500).optional().default(""),
  warrantyText: z.string().trim().max(300).optional().default(""),
  batteryHealth: z.number().int().min(1).max(100).nullable().optional().default(null),
  hasOriginalBox: z.boolean().optional().default(false),
  isFeatured: z.boolean().optional().default(false),
  isNewArrival: z.boolean().optional().default(false),
  isBestSeller: z.boolean().optional().default(false),
  badge: z.string().trim().max(30).optional().default(""),
  seoTitle: z.string().trim().max(70).optional().default(""),
  seoDescription: z.string().trim().max(170).optional().default(""),
  status: z.enum(["draft", "published", "archived"]).optional().default("draft"),
  images: z.array(z.object({ assetId: sid, alt: z.string().trim().max(140).optional().default("") })).max(10).optional().default([]),
  variants: z.array(variantSchema).min(1, "Add at least one variant with a price and a SKU.").max(40),
  specs: z.record(z.string().max(60), z.string().max(300)).optional().default({}),
});

type ProductInput = z.output<typeof productSchema>;

/** Shared validation for create and update. Commercial rules live here, not in the form. */
async function prepare(c: Ctx, input: ProductInput, isNew = false) {
  const category = await c.var.db.one<{ id: string; slug: string; is_active: number }>("SELECT id, slug, is_active FROM categories WHERE id = ?", input.categoryId);
  if (!category) throw badRequest("Choose a category.", "CATEGORY");
  // Inactive categories stay usable on their existing products but cannot receive a new one.
  if (isNew && !category.is_active) throw badRequest("Choose a category that is visible in the shop.", "CATEGORY_INACTIVE", { fields: { categoryId: "That category is hidden. Choose an active one." } });
  if (input.brandId) {
    const brand = await c.var.db.one("SELECT 1 FROM brands WHERE id = ?", input.brandId);
    if (!brand) throw badRequest("Choose a brand from the list.", "BRAND");
  }
  if (input.condition === "used" && !input.conditionGrade) {
    throw new AppError(422, "VALIDATION", "Choose a condition grade for a used device.", { fields: { conditionGrade: "Choose a condition grade for a used device." } });
  }
  const skus = input.variants.map((v) => v.sku);
  if (new Set(skus).size !== skus.length) throw badRequest("Two variants cannot share a SKU.", "SKU_DUPLICATE");
  for (const v of input.variants) {
    if (v.salePrice !== null && v.salePrice !== undefined && v.salePrice >= v.price) throw badRequest(`${v.sku}: the sale price must be lower than the normal price.`, "SALE_PRICE");
    if (v.compareAt !== null && v.compareAt !== undefined && v.compareAt < v.price) throw badRequest(`${v.sku}: the compare-at price must be at least the price.`, "COMPARE_AT");
    if (v.saleStartsAt && v.saleEndsAt && v.saleEndsAt <= v.saleStartsAt) throw badRequest(`${v.sku}: the sale must end after it starts.`, "SALE_WINDOW");
    const taken = await c.var.db.one<{ id: string }>("SELECT id FROM product_variants WHERE sku = ?", v.sku);
    if (taken && taken.id !== v.id) throw conflict(`SKU ${v.sku} is already used by another variant.`, "SKU_TAKEN");
  }
  if (input.images.length) await assertAssets(c, input.images.map((i) => i.assetId), ["product"]);
  const specs = Object.entries(input.specs).filter(([, value]) => value.trim() !== "");
  if (input.condition === "used" && input.batteryHealth === null && ["smartphones", "laptops", "gadgets"].includes(category.slug)) {
    // A used device with a battery must state its health, so the shop never implies a better condition.
    throw new AppError(422, "VALIDATION", "Enter the battery health of this used device.", { fields: { batteryHealth: "Enter the battery health of this used device." } });
  }
  return { category, specs };
}

const uniqueSlug = async (c: Ctx, wanted: string, exceptId = ""): Promise<string> => {
  const base = slugify(wanted) || `product-${Date.now()}`;
  let slug = base;
  for (let i = 2; i < 60; i += 1) {
    const taken = await c.var.db.one<{ id: string }>("SELECT id FROM products WHERE slug = ?", slug);
    if (!taken || taken.id === exceptId) return slug;
    slug = `${base}-${i}`;
  }
  return `${base}-${Date.now().toString(36)}`;
};

adminCatalog.get("/products", async (c) => {
  requirePermission(c, "products.view");
  const query = c.req.query();
  const page = readPage(query, 20, 60);
  const clauses = ["1 = 1"];
  const params: (string | number)[] = [];
  if (query.status && ["draft", "published", "archived"].includes(query.status)) { clauses.push("p.status = ?"); params.push(query.status); }
  if (query.category) { clauses.push("p.category_id = ?"); params.push(query.category); }
  if (query.condition) { clauses.push("p.condition = ?"); params.push(query.condition); }
  if (query.stock === "low") clauses.push("p.total_stock > 0 AND p.total_stock <= 5");
  if (query.stock === "out") clauses.push("p.total_stock = 0");
  if (query.q) { const term = likeTerm(query.q); clauses.push("(p.name LIKE ? ESCAPE '\\' OR EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND (v.sku LIKE ? ESCAPE '\\' OR v.name LIKE ? ESCAPE '\\')))"); params.push(term, term, term); }
  const where = clauses.join(" AND ");
  const rows = await c.var.db.all<{ id: string; name: string; slug: string; status: string; condition: string; total_stock: number; min_price_minor: number; category: string; brand: string | null; image_key: string | null; variants: number; updated_at: number }>(
    `SELECT p.id, p.name, p.slug, p.status, p.condition, p.total_stock, p.min_price_minor, p.updated_at, c.name category, b.name brand, m.object_key image_key,
            (SELECT COUNT(*) FROM product_variants v WHERE v.product_id = p.id) variants
     FROM products p JOIN categories c ON c.id = p.category_id LEFT JOIN brands b ON b.id = p.brand_id
     LEFT JOIN media_assets m ON m.id = p.primary_image_id
     WHERE ${where} ORDER BY p.updated_at DESC LIMIT ? OFFSET ?`, ...params, page.pageSize, page.offset);
  const total = (await c.var.db.one<{ n: number }>(`SELECT COUNT(*) n FROM products p WHERE ${where}`, ...params))?.n ?? 0;
  const categories = await c.var.db.all<{ id: string; name: string; slug: string }>("SELECT id, name, slug FROM categories WHERE is_active = 1 ORDER BY position");
  return c.json({ ...paged(rows.map((r) => ({ ...r, image: r.image_key ? `/media/${r.image_key}` : null })), total, page), categories });
});

adminCatalog.get("/products/:id", async (c) => {
  requirePermission(c, "products.view");
  const { db } = c.var;
  const id = c.req.param("id");
  const product = await db.one<Record<string, unknown> & { id: string; category_id: string; brand_id: string | null }>("SELECT * FROM products WHERE id = ?", id);
  if (!product) throw notFound("That product");
  const [variants, images, specs, categories, brands, specRows] = await Promise.all([
    db.all("SELECT * FROM product_variants WHERE product_id = ? ORDER BY position, created_at", id),
    db.all<{ id: string; asset_id: string; alt: string; position: number; url: string }>(
      "SELECT pi.id, pi.asset_id, pi.alt, pi.position, m.object_key url FROM product_images pi JOIN media_assets m ON m.id = pi.asset_id WHERE pi.product_id = ? ORDER BY pi.position", id),
    db.all<{ key: string; value: string }>("SELECT key, value FROM product_specs WHERE product_id = ?", id),
    // An inactive category is hidden from new products but stays visible while editing its own product.
    db.all("SELECT id, name, slug FROM categories WHERE is_active = 1 OR id = ? ORDER BY position", product.category_id),
    db.all("SELECT id, name, slug FROM brands ORDER BY name"),
    db.all<SpecOverride & { options_json: string }>(
      "SELECT key, label, type, unit, options options_json, group_name AS \"group\", position, is_enabled, is_filterable, is_used_only, is_custom, help FROM category_specs WHERE category_id = ?", product.category_id),
  ]);
  const category = categories.find((cat) => (cat as { id: string }).id === product.category_id) as { slug?: string } | undefined;
  const stored = specRows.map((r) => ({ ...r, options: safeList(r.options_json) }));
  return c.json({
    product: { ...product, images: images.map((i) => ({ ...i, url: `/media/${i.url}` })), variants, specs: Object.fromEntries(specs.map((s) => [s.key, s.value])) },
    specFields: resolveSpecs(category?.slug ?? "", stored),
    categories, brands,
    movements: await db.all("SELECT m.id, m.delta, m.reason, m.balance_after, m.created_at, m.note, v.sku FROM inventory_movements m JOIN product_variants v ON v.id = m.variant_id WHERE v.product_id = ? ORDER BY m.created_at DESC LIMIT 30", id),
  });
});

const safeList = (value: string): string[] => { try { return JSON.parse(value) as string[]; } catch { return []; } };

async function writeProduct(c: Ctx, id: string | null, input: ProductInput, createdBy: string) {
  const { category, specs } = await prepare(c, input, !id);
  const { db } = c.var;
  const now = Date.now();
  const productId = id ?? newId("prd");
  const slug = await uniqueSlug(c, input.slug || input.name, productId);
  const statements: D1PreparedStatement[] = [];

  if (!id) {
    statements.push(db.stmt(
      `INSERT INTO products (id, slug, name, category_id, brand_id, summary, description, condition, condition_grade, condition_notes, repair_history,
        accessories_included, warranty_text, battery_health, has_original_box, status, is_featured, is_new_arrival, is_best_seller, badge,
        seo_title, seo_description, created_by, published_at, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      productId, slug, input.name, category.id, input.brandId || null, input.summary, input.description, input.condition, input.conditionGrade,
      input.conditionNotes, input.repairHistory, input.accessoriesIncluded, input.warrantyText, input.batteryHealth, input.hasOriginalBox,
      input.status, input.isFeatured, input.isNewArrival, input.isBestSeller, input.badge, input.seoTitle, input.seoDescription, createdBy,
      input.status === "published" ? now : null, now, now,
    ));
  } else {
    statements.push(db.stmt(
      `UPDATE products SET slug = ?, name = ?, category_id = ?, brand_id = ?, summary = ?, description = ?, condition = ?, condition_grade = ?,
        condition_notes = ?, repair_history = ?, accessories_included = ?, warranty_text = ?, battery_health = ?, has_original_box = ?,
        status = ?, is_featured = ?, is_new_arrival = ?, is_best_seller = ?, badge = ?, seo_title = ?, seo_description = ?,
        published_at = CASE WHEN ? = 'published' AND published_at IS NULL THEN ? ELSE published_at END, updated_at = ?
       WHERE id = ?`,
      slug, input.name, category.id, input.brandId || null, input.summary, input.description, input.condition, input.conditionGrade,
      input.conditionNotes, input.repairHistory, input.accessoriesIncluded, input.warrantyText, input.batteryHealth, input.hasOriginalBox,
      input.status, input.isFeatured, input.isNewArrival, input.isBestSeller, input.badge, input.seoTitle, input.seoDescription,
      input.status, now, now, productId,
    ));
  }

  // Images are replaced as a set, so their order is exactly what was saved.
  statements.push(db.stmt("DELETE FROM product_images WHERE product_id = ?", productId));
  input.images.forEach((image, index) => {
    statements.push(db.stmt("INSERT INTO product_images (id, product_id, asset_id, alt, position, created_at) VALUES (?,?,?,?,?,?)",
      newId("pim"), productId, image.assetId, image.alt || input.name, index, now));
  });
  statements.push(db.stmt("UPDATE products SET primary_image_id = (SELECT asset_id FROM product_images WHERE product_id = ? ORDER BY position LIMIT 1) WHERE id = ?", productId, productId));

  // Variants that disappeared are kept only if an order still points at them; otherwise they go.
  const keptIds = input.variants.map((v) => v.id).filter(Boolean);
  statements.push(db.stmt(
    `DELETE FROM product_variants WHERE product_id = ? AND id NOT IN (${keptIds.length ? keptIds.map(() => "?").join(",") : "''"})
       AND NOT EXISTS (SELECT 1 FROM order_items WHERE order_items.variant_id = product_variants.id)`,
    productId, ...keptIds,
  ));
  input.variants.forEach((variant, index) => {
    if (variant.id) {
      statements.push(db.stmt(
        `UPDATE product_variants SET name = ?, sku = ?, barcode = ?, price_minor = ?, compare_at_minor = ?, sale_price_minor = ?, sale_starts_at = ?, sale_ends_at = ?,
           stock = ?, low_stock_threshold = ?, options = ?, is_active = ?, position = ?, updated_at = ? WHERE id = ? AND product_id = ?`,
        variant.name || "Default", variant.sku, variant.barcode, variant.price, variant.compareAt, variant.salePrice, variant.saleStartsAt,
        variant.saleEndsAt, variant.stock, variant.lowStockThreshold, JSON.stringify(variant.options), variant.isActive, index, now, variant.id, productId,
      ));
    } else {
      statements.push(db.stmt(
        `INSERT INTO product_variants (id, product_id, name, sku, barcode, price_minor, compare_at_minor, sale_price_minor, sale_starts_at, sale_ends_at, stock, low_stock_threshold, options, is_active, position, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        newId("var"), productId, variant.name || "Default", variant.sku, variant.barcode, variant.price, variant.compareAt, variant.salePrice,
        variant.saleStartsAt, variant.saleEndsAt, variant.stock, variant.lowStockThreshold, JSON.stringify(variant.options), variant.isActive, index, now, now,
      ));
    }
  });

  statements.push(db.stmt("DELETE FROM product_specs WHERE product_id = ?", productId));
  for (const [key, value] of specs) statements.push(db.stmt("INSERT INTO product_specs (product_id, key, value) VALUES (?,?,?)", productId, key, value));

  // The list prices and stock are derived, never typed by hand.
  statements.push(db.stmt(
    `UPDATE products SET
       min_price_minor = COALESCE((SELECT MIN(CASE WHEN v.sale_price_minor IS NOT NULL AND (v.sale_starts_at IS NULL OR v.sale_starts_at <= ?2) AND (v.sale_ends_at IS NULL OR v.sale_ends_at > ?2) THEN v.sale_price_minor ELSE v.price_minor END) FROM product_variants v WHERE v.product_id = products.id AND v.is_active = 1), 0),
       max_price_minor = COALESCE((SELECT MAX(CASE WHEN v.sale_price_minor IS NOT NULL AND (v.sale_starts_at IS NULL OR v.sale_starts_at <= ?2) AND (v.sale_ends_at IS NULL OR v.sale_ends_at > ?2) THEN v.sale_price_minor ELSE v.price_minor END) FROM product_variants v WHERE v.product_id = products.id AND v.is_active = 1), 0),
       total_stock = COALESCE((SELECT SUM(v.stock) FROM product_variants v WHERE v.product_id = products.id AND v.is_active = 1), 0),
       updated_at = ?2
     WHERE id = ?1`, productId, now,
  ));
  statements.push(auditStmt(c, id ? "product.update" : "product.create", "product", productId, `${id ? "Updated" : "Created"} ${input.name}`, { status: input.status }));
  await db.batch(statements);
  return { id: productId, slug };
}

adminCatalog.post("/products", async (c) => {
  const user = requirePermission(c, "products.manage");
  const input = await readBody(c, productSchema);
  if (input.status === "published" && !user.permissions?.some((p) => p === "*" || p === "products.publish")) {
    throw new AppError(403, "ADMIN_FORBIDDEN", "Your role cannot publish products. Save it as a draft.");
  }
  const created = await writeProduct(c, null, input, user.id);
  return c.json({ ok: true, ...created }, 201);
});

adminCatalog.put("/products/:id", async (c) => {
  const user = requirePermission(c, "products.manage");
  const input = await readBody(c, productSchema);
  const existing = await c.var.db.one<{ id: string; status: string; primary_image_id: string | null }>("SELECT id, status, primary_image_id FROM products WHERE id = ?", c.req.param("id"));
  if (!existing) throw notFound("That product");
  if (input.status !== existing.status && !user.permissions?.some((p) => p === "*" || p === "products.publish")) {
    throw new AppError(403, "ADMIN_FORBIDDEN", "Your role cannot change whether a product is published.");
  }
  const result = await writeProduct(c, existing.id, input, user.id);
  const oldImages = await c.var.db.all<{ asset_id: string }>("SELECT asset_id FROM product_images WHERE product_id = ?", existing.id);
  await deleteUnusedAssets(c, oldImages.map((i) => i.asset_id));
  return c.json({ ok: true, ...result });
});

adminCatalog.post("/products/:id/status", async (c) => {
  requirePermission(c, "products.publish");
  const input = await readBody(c, z.object({ status: z.enum(["draft", "published", "archived"]) }));
  const now = Date.now();
  const changes = await c.var.db.run("UPDATE products SET status = ?, published_at = CASE WHEN ? = 'published' AND published_at IS NULL THEN ? ELSE published_at END, updated_at = ? WHERE id = ?",
    input.status, input.status, now, now, c.req.param("id"));
  if (!changes) throw notFound("That product");
  await c.var.db.batch([auditStmt(c, "product.status", "product", c.req.param("id"), `Product is now ${input.status}`, { status: input.status })]);
  return c.json({ ok: true });
});

adminCatalog.delete("/products/:id", async (c) => {
  requirePermission(c, "products.manage");
  const id = c.req.param("id");
  const ordered = await c.var.db.one("SELECT 1 FROM order_items WHERE product_id = ? LIMIT 1", id);
  const images = await c.var.db.all<{ asset_id: string }>("SELECT asset_id FROM product_images WHERE product_id = ?", id);
  if (ordered) {
    await c.var.db.batch([
      c.var.db.stmt("UPDATE products SET status = 'archived', is_featured = 0, is_new_arrival = 0, updated_at = ? WHERE id = ?", Date.now(), id),
      auditStmt(c, "product.archive", "product", id, "Product archived because it appears on past orders", {}),
    ]);
    return c.json({ ok: true, archived: true, message: "This product is on past orders, so it was archived instead of deleted." });
  }
  await c.var.db.run("DELETE FROM products WHERE id = ?", id);
  await deleteUnusedAssets(c, images.map((i) => i.asset_id));
  await c.var.db.run("INSERT INTO audit_logs (id, actor_id, actor_label, action, target_type, target_id, summary, metadata, ip_hash, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
    newId("aud"), c.var.user!.id, c.var.user!.email, "product.delete", "product", id, "Product deleted", "{}", c.var.ipHash, Date.now());
  return c.json({ ok: true, archived: false });
});

adminCatalog.post("/variants/:id/stock", async (c) => {
  const user = requirePermission(c, "inventory.manage");
  const input = await readBody(c, z.object({ mode: z.enum(["set", "add"]), value: z.number().int().min(-100000).max(100000), reason: z.string().trim().min(2, "Say why the stock changed.").max(120) }));
  const variant = await c.var.db.one<{ id: string; stock: number; product_id: string }>("SELECT id, stock, product_id FROM product_variants WHERE id = ?", c.req.param("id"));
  if (!variant) throw notFound("That variant");
  const next = input.mode === "set" ? input.value : variant.stock + input.value;
  if (next < 0) throw badRequest("Stock cannot become negative.", "STOCK_NEGATIVE");
  const now = Date.now();
  await c.var.db.batch([
    c.var.db.stmt("UPDATE product_variants SET stock = ?, updated_at = ? WHERE id = ?", next, now, variant.id),
    c.var.db.stmt("INSERT INTO inventory_movements (id, variant_id, order_id, delta, reason, balance_after, actor_id, note, created_at) VALUES (?,?,NULL,?,?,?,?,?,?)",
      newId("mov"), variant.id, next - variant.stock, "adjustment", next, user.id, input.reason, now),
    recomputeProductsForVariants(c.var.db, [variant.id], now),
    auditStmt(c, "stock.adjust", "variant", variant.id, `Stock ${variant.stock} → ${next}: ${input.reason}`, { mode: input.mode, value: input.value }),
  ]);
  return c.json({ ok: true, stock: next });
});

adminCatalog.get("/inventory", async (c) => {
  requirePermission(c, "products.view");
  const { shop } = await getSettings(c.var.db);
  const rows = await c.var.db.all<{ id: string; product_id: string; product: string; slug: string; variant: string; sku: string; stock: number; threshold: number; price_minor: number; status: string; image_key: string | null }>(
    `SELECT v.id, v.product_id, p.name product, p.slug, v.name variant, v.sku, v.stock, COALESCE(v.low_stock_threshold, ?) threshold, v.price_minor, p.status, m.object_key image_key
     FROM product_variants v JOIN products p ON p.id = v.product_id LEFT JOIN media_assets m ON m.id = p.primary_image_id
     WHERE v.is_active = 1 ORDER BY (v.stock - COALESCE(v.low_stock_threshold, ?)) ASC, p.name LIMIT 300`,
    shop.inventory.lowStockThreshold, shop.inventory.lowStockThreshold);
  return c.json({
    items: rows.map((r) => ({ ...r, image: r.image_key ? `/media/${r.image_key}` : null, state: r.stock === 0 ? "out" : r.stock <= r.threshold ? "low" : "ok" })),
    counts: { out: rows.filter((r) => r.stock === 0).length, low: rows.filter((r) => r.stock > 0 && r.stock <= r.threshold).length },
  });
});

// ------------------------------------------------------------------ categories

adminCatalog.get("/categories", async (c) => {
  requirePermission(c, "catalog.manage");
  const [categories, specs] = await Promise.all([
    c.var.db.all<{ id: string; slug: string; name: string; blurb: string; description: string; seo_title: string; seo_description: string; position: number; is_active: number; products: number }>(
      `SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id) products FROM categories c ORDER BY c.position`),
    c.var.db.all<{ category_id: string; key: string; label: string; type: string; unit: string; options_json: string; group: string; position: number; is_enabled: number; is_filterable: number; is_used_only: number; is_custom: number; help: string }>(
      "SELECT category_id, key, label, type, unit, options options_json, group_name AS \"group\", position, is_enabled, is_filterable, is_used_only, is_custom, help FROM category_specs ORDER BY position"),
  ]);
  return c.json({
    // Defaults from the spec catalogue are merged in, so a fresh install already has fields to edit.
    categories: categories.map((cat) => ({
      ...cat,
      specs: resolveSpecsForAdmin(cat.slug, specs.filter((s) => s.category_id === cat.id).map((s) => ({
        key: s.key, label: s.label, type: s.type as SpecOverride["type"], unit: s.unit, options: safeList(s.options_json), group: s.group,
        position: s.position, isEnabled: Boolean(s.is_enabled), isFilterable: Boolean(s.is_filterable), isUsedOnly: Boolean(s.is_used_only),
        isCustom: Boolean(s.is_custom), help: s.help,
      }))),
    })),
    limits: { approved: 5, slugs: ["smartphones", "laptops", "gadgets", "phone-accessories", "laptop-accessories"] },
  });
});

const categorySchema = z.object({
  name: text("Category name", 2, 60),
  blurb: z.string().trim().max(120).optional().default(""),
  description: z.string().trim().max(1500).optional().default(""),
  seoTitle: z.string().trim().max(70).optional().default(""),
  seoDescription: z.string().trim().max(170).optional().default(""),
  position: z.number().int().min(0).max(999).optional().default(0),
  isActive: z.boolean().optional().default(true),
});

/** Names and slugs are the two things a shopper can see or link to, so both stay unique. */
async function assertUniqueCategory(c: Ctx, name: string, slug: string, ignoreId = ""): Promise<void> {
  const byName = await c.var.db.one<{ id: string }>("SELECT id FROM categories WHERE lower(name) = lower(?) AND id <> ?", name, ignoreId);
  if (byName) throw conflict("A category with that name already exists.", "CATEGORY_NAME_TAKEN", { fields: { name: "That name is already in use." } });
  const bySlug = await c.var.db.one<{ id: string }>("SELECT id FROM categories WHERE slug = ? AND id <> ?", slug, ignoreId);
  if (bySlug) throw conflict("A category with that web address already exists.", "CATEGORY_SLUG_TAKEN", { fields: { name: "That name produces a web address that is already used." } });
}

adminCatalog.post("/categories", async (c) => {
  requirePermission(c, "catalog.manage");
  const input = await readBody(c, categorySchema);
  const slug = slugify(input.name);
  if (!slug) throw badRequest("Give the category a name with letters or numbers.", "CATEGORY_NAME", { fields: { name: "Add a name a link can be built from." } });
  await assertUniqueCategory(c, input.name, slug);
  const id = newId("cat");
  const now = Date.now();
  await c.var.db.batch([
    c.var.db.stmt("INSERT INTO categories (id, slug, name, blurb, description, seo_title, seo_description, position, is_active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
      id, slug, input.name, input.blurb, input.description, input.seoTitle, input.seoDescription, input.position, input.isActive, now, now),
    auditStmt(c, "category.create", "category", id, `Created category ${input.name}`, {}),
  ]);
  return c.json({ ok: true, category: { id, slug, name: input.name } }, 201);
});

adminCatalog.patch("/categories/:id/status", async (c) => {
  requirePermission(c, "catalog.manage");
  const input = await readBody(c, z.object({ isActive: z.boolean() }));
  const existing = await c.var.db.one<{ name: string }>("SELECT name FROM categories WHERE id = ?", c.req.param("id"));
  if (!existing) throw notFound("That category no longer exists.");
  await c.var.db.batch([
    c.var.db.stmt("UPDATE categories SET is_active = ?, updated_at = ? WHERE id = ?", input.isActive, Date.now(), c.req.param("id")),
    auditStmt(c, "category.status", "category", c.req.param("id"), `${existing.name} ${input.isActive ? "activated" : "deactivated"}`, {}),
  ]);
  return c.json({ ok: true });
});

adminCatalog.delete("/categories/:id", async (c) => {
  requirePermission(c, "catalog.manage");
  const id = c.req.param("id");
  const category = await c.var.db.one<{ id: string; name: string }>("SELECT id, name FROM categories WHERE id = ?", id);
  if (!category) throw notFound("That category no longer exists.");
  const { total } = (await c.var.db.one<{ total: number }>("SELECT COUNT(*) AS total FROM products WHERE category_id = ?", id)) ?? { total: 0 };
  const target = c.req.query("reassignTo") ?? "";
  if (total > 0) {
    if (!target) {
      throw conflict(`This category still has ${total} product${total === 1 ? "" : "s"}. Move them to another category or deactivate it instead.`, "CATEGORY_HAS_PRODUCTS", { products: total });
    }
    if (target === id) throw badRequest("Choose a different category to move the products to.", "CATEGORY_REASSIGN_SELF");
    const to = await c.var.db.one<{ id: string }>("SELECT id FROM categories WHERE id = ?", target);
    if (!to) throw badRequest("Choose an existing category to move the products to.", "CATEGORY_TARGET");
  }
  const now = Date.now();
  const statements = total > 0
    ? [
        c.var.db.stmt("UPDATE products SET category_id = ?, updated_at = ? WHERE category_id = ?", target, now, id),
        c.var.db.stmt("UPDATE category_specs SET category_id = ? WHERE category_id = ? AND key NOT IN (SELECT key FROM category_specs WHERE category_id = ?)", target, id, target),
        c.var.db.stmt("DELETE FROM category_specs WHERE category_id = ?", id),
      ]
    : [c.var.db.stmt("DELETE FROM category_specs WHERE category_id = ?", id)];
  await c.var.db.batch([
    ...statements,
    c.var.db.stmt("DELETE FROM coupon_categories WHERE category_id = ?", id),
    c.var.db.stmt("DELETE FROM categories WHERE id = ?", id),
    auditStmt(c, "category.delete", "category", id, `Deleted category ${category.name}`, { movedProducts: total, reassignedTo: target }),
  ]);
  return c.json({ ok: true, movedProducts: total });
});

adminCatalog.put("/categories/:id", async (c) => {
  requirePermission(c, "catalog.manage");
  const input = await readBody(c, z.object({
    name: text("Category name", 2, 60),
    blurb: z.string().trim().max(120).optional().default(""),
    description: z.string().trim().max(1500).optional().default(""),
    seoTitle: z.string().trim().max(70).optional().default(""),
    seoDescription: z.string().trim().max(170).optional().default(""),
    position: z.number().int().min(0).max(999).optional().default(0),
    isActive: z.boolean().optional().default(true),
    specs: z.array(z.object({
      key: z.string().trim().min(2).max(40).regex(/^[a-z0-9_]+$/, "Use lower-case letters, numbers and underscores."),
      label: text("Field label", 2, 60),
      type: z.enum(["text", "number", "select", "boolean"]),
      unit: z.string().trim().max(20).optional().default(""),
      options: z.array(z.string().trim().max(40)).max(40).optional().default([]),
      group: z.string().trim().max(40).optional().default(""),
      help: z.string().trim().max(160).optional().default(""),
      position: z.number().int().min(0).max(9999).optional().default(0),
      isEnabled: z.boolean().optional().default(true),
      isFilterable: z.boolean().optional().default(false),
      isUsedOnly: z.boolean().optional().default(false),
      isCustom: z.boolean().optional().default(false),
    })).max(60).optional().default([]),
  }));
  const id = c.req.param("id");
  const existing = await c.var.db.one<{ id: string; slug: string }>("SELECT id, slug FROM categories WHERE id = ?", id);
  if (!existing) throw notFound("That category");
  await assertUniqueCategory(c, input.name, existing.slug, id);
  const now = Date.now();
  await c.var.db.batch([
    c.var.db.stmt("UPDATE categories SET name = ?, blurb = ?, description = ?, seo_title = ?, seo_description = ?, position = ?, is_active = ?, updated_at = ? WHERE id = ?",
      input.name, input.blurb, input.description, input.seoTitle, input.seoDescription, input.position, input.isActive, now, id),
    c.var.db.stmt("DELETE FROM category_specs WHERE category_id = ?", id),
    ...input.specs.map((s) => c.var.db.stmt(
      "INSERT INTO category_specs (id, category_id, key, label, type, unit, options, group_name, help, position, is_enabled, is_filterable, is_used_only, is_custom, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      newId("csf"), id, s.key, s.label, s.type, s.unit, JSON.stringify(s.options), s.group, s.help, s.position, s.isEnabled, s.isFilterable, s.isUsedOnly, s.isCustom, now,
    )),
    auditStmt(c, "category.update", "category", id, `Updated category ${input.name}`, { specs: input.specs.length }),
  ]);
  return c.json({ ok: true });
});

// ---------------------------------------------------------------------- brands

adminCatalog.get("/brands", async (c) => {
  requirePermission(c, "catalog.manage");
  const rows = await c.var.db.all<{ id: string; name: string; slug: string; description: string; position: number; is_active: number; products: number; logo_key: string | null }>(
    `SELECT b.id, b.name, b.slug, b.description, b.position, b.is_active, m.object_key logo_key,
            (SELECT COUNT(*) FROM products p WHERE p.brand_id = b.id) products
     FROM brands b LEFT JOIN media_assets m ON m.id = b.logo_asset_id ORDER BY b.position, b.name`);
  return c.json({ brands: rows.map((b) => ({ ...b, logo: b.logo_key ? `/media/${b.logo_key}` : null })) });
});

adminCatalog.post("/brands", async (c) => {
  requirePermission(c, "catalog.manage");
  const input = await readBody(c, z.object({
    name: text("Brand name", 1, 60), description: z.string().trim().max(500).optional().default(""),
    position: z.number().int().min(0).max(999).optional().default(0), isActive: z.boolean().optional().default(true),
    logoAssetId: z.string().trim().max(60).optional().default(""),
  }));
  const slug = slugify(input.name);
  if (await c.var.db.one("SELECT 1 FROM brands WHERE slug = ?", slug)) throw conflict("A brand with that name already exists.", "BRAND_EXISTS");
  if (input.logoAssetId) await assertAssets(c, [input.logoAssetId], ["brand", "branding"]);
  await c.var.db.run("INSERT INTO brands (id, name, slug, description, logo_asset_id, position, is_active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
    newId("brd"), input.name, slug, input.description, input.logoAssetId || null, input.position, input.isActive, Date.now(), Date.now());
  return c.json({ ok: true, slug }, 201);
});

adminCatalog.put("/brands/:id", async (c) => {
  requirePermission(c, "catalog.manage");
  const input = await readBody(c, z.object({
    name: text("Brand name", 1, 60), description: z.string().trim().max(500).optional().default(""),
    position: z.number().int().min(0).max(999).optional().default(0), isActive: z.boolean().optional().default(true),
    logoAssetId: z.string().trim().max(60).optional().default(""),
  }));
  if (input.logoAssetId) await assertAssets(c, [input.logoAssetId], ["brand", "branding"]);
  await c.var.db.run("UPDATE brands SET name = ?, description = ?, logo_asset_id = ?, position = ?, is_active = ?, updated_at = ? WHERE id = ?",
    input.name, input.description, input.logoAssetId || null, input.position, input.isActive, Date.now(), c.req.param("id"));
  return c.json({ ok: true });
});

adminCatalog.delete("/brands/:id", async (c) => {
  requirePermission(c, "catalog.manage");
  const used = await c.var.db.one("SELECT 1 FROM products WHERE brand_id = ? LIMIT 1", c.req.param("id"));
  if (used) throw conflict("Products still use this brand. Move them to another brand first.", "BRAND_IN_USE");
  await c.var.db.run("DELETE FROM brands WHERE id = ?", c.req.param("id"));
  return c.json({ ok: true });
});

// --------------------------------------------------------------------- reviews

adminCatalog.get("/reviews", async (c) => {
  requirePermission(c, "reviews.moderate");
  const status = c.req.query("status") ?? "pending";
  const rows = await c.var.db.all<{ id: string; rating: number; title: string; body: string; status: string; created_at: number; author: string; email: string; product: string; slug: string; order_number: string; images: string | null }>(
    `SELECT r.id, r.rating, r.title, r.body, r.status, r.created_at, u.full_name author, u.email, p.name product, p.slug, o.order_number,
            (SELECT group_concat(m.object_key, ',') FROM review_images ri JOIN media_assets m ON m.id = ri.asset_id WHERE ri.review_id = r.id) images
     FROM reviews r JOIN users u ON u.id = r.user_id JOIN products p ON p.id = r.product_id JOIN orders o ON o.id = r.order_id
     WHERE (? = 'all' OR r.status = ?) ORDER BY r.created_at DESC LIMIT 100`, status, status);
  return c.json({ reviews: rows.map((r) => ({ ...r, images: (r.images ?? "").split(",").filter(Boolean).map((k) => `/api/admin/media/${k}`) })) });
});

adminCatalog.post("/reviews/:id/decision", async (c) => {
  const user = requirePermission(c, "reviews.moderate");
  const input = await readBody(c, z.object({ status: z.enum(["approved", "rejected"]), note: z.string().trim().max(300).optional().default("") }));
  const review = await c.var.db.one<{ id: string; product_id: string }>("SELECT id, product_id FROM reviews WHERE id = ?", c.req.param("id"));
  if (!review) throw notFound("That review");
  const now = Date.now();
  await c.var.db.batch([
    c.var.db.stmt("UPDATE reviews SET status = ?, moderator_note = ?, moderated_by = ?, published_at = CASE WHEN ? = 'approved' THEN ? ELSE published_at END, updated_at = ? WHERE id = ?",
      input.status, input.note, user.id, input.status, now, now, review.id),
    // The average only counts reviews that are actually published.
    c.var.db.stmt(
      `UPDATE products SET rating_avg = COALESCE((SELECT ROUND(AVG(rating), 2) FROM reviews WHERE product_id = ? AND status = 'approved'), 0),
         rating_count = (SELECT COUNT(*) FROM reviews WHERE product_id = ? AND status = 'approved'), updated_at = ? WHERE id = ?`,
      review.product_id, review.product_id, now, review.product_id),
    auditStmt(c, "review.moderate", "review", review.id, `Review ${input.status}`, { note: input.note }),
  ]);
  return c.json({ ok: true });
});

export const CATALOG_PERMISSIONS = PERMISSIONS;
export const conditions = CONDITIONS;
export const gradeNames = CONDITION_GRADES;
export type { Condition };
