import type { Db } from "../lib/db";
import { likeTerm, paged, type Page } from "../lib/db";
import { effectivePrice } from "./pricing";
import type { SpecField } from "../../shared/domain";

/** The columns every product card needs, with the price of the cheapest active variant. */
export const cardSql = (now: number): string => `
  p.id, p.slug, p.name, p.summary, p.condition, p.condition_grade, p.badge, p.is_featured, p.is_new_arrival, p.is_best_seller,
  p.status, p.rating_avg, p.rating_count, p.published_at, p.created_at, p.updated_at, p.battery_health,
  c.slug category_slug, c.name category_name, b.name brand, b.slug brand_slug, m.object_key image_key,
  (SELECT MIN(${effectivePrice("v", now)}) FROM product_variants v WHERE v.product_id = p.id AND v.is_active = 1) price,
  (SELECT MAX(${effectivePrice("v", now)}) FROM product_variants v WHERE v.product_id = p.id AND v.is_active = 1) high_price,
  (SELECT MIN(v.compare_at_minor) FROM product_variants v WHERE v.product_id = p.id AND v.is_active = 1) compare_at,
  (SELECT COALESCE(SUM(v.stock), 0) FROM product_variants v WHERE v.product_id = p.id AND v.is_active = 1) stock`;

/** Every card query reads the same tables, so the list and its count cannot drift. */
export const cardFrom = `FROM products p
  JOIN categories c ON c.id = p.category_id
  LEFT JOIN brands b ON b.id = p.brand_id
  LEFT JOIN media_assets m ON m.id = p.primary_image_id`;

export interface CardRow {
  id: string; slug: string; name: string; summary: string; condition: "new" | "used"; condition_grade: string; badge: string;
  is_featured: number; is_new_arrival: number; is_best_seller: number; status: string; rating_avg: number; rating_count: number;
  published_at: number | null; created_at: number; updated_at: number; battery_health: number | null;
  category_slug: string; category_name: string; brand: string | null; brand_slug: string | null; image_key: string | null;
  price: number | null; high_price: number | null; compare_at: number | null; stock: number;
}

export interface ProductCard {
  id: string; slug: string; name: string; summary: string; condition: "new" | "used"; grade: string; badge: string;
  price: number; highPrice: number; compareAt: number | null; image: string | null; stock: number;
  category: { slug: string; name: string }; brand: string | null; brandSlug: string | null;
  rating: { average: number; count: number }; flags: { featured: boolean; newArrival: boolean; bestSeller: boolean };
  batteryHealth: number | null; publishedAt: number | null;
}

export const toCard = (r: CardRow): ProductCard => ({
  id: r.id, slug: r.slug, name: r.name, summary: r.summary, condition: r.condition, grade: r.condition_grade, badge: r.badge,
  price: r.price ?? 0, highPrice: r.high_price ?? r.price ?? 0, compareAt: r.compare_at && r.compare_at > (r.price ?? 0) ? r.compare_at : null,
  image: r.image_key ? `/media/${r.image_key}` : null, stock: r.stock,
  category: { slug: r.category_slug, name: r.category_name }, brand: r.brand, brandSlug: r.brand_slug,
  rating: { average: r.rating_avg, count: r.rating_count },
  flags: { featured: r.is_featured === 1, newArrival: r.is_new_arrival === 1, bestSeller: r.is_best_seller === 1 },
  batteryHealth: r.battery_health, publishedAt: r.published_at,
});

export type SortKey = "newest" | "price_asc" | "price_desc" | "popular" | "best_selling" | "rating" | "name";

export interface ProductFilters {
  q?: string; categorySlug?: string; condition?: "new" | "used"; brands?: string[]; minPrice?: number; maxPrice?: number;
  inStock?: boolean; onSale?: boolean; featured?: boolean; sort?: SortKey; specs?: Record<string, string>; page?: Page;
}

export interface Listed { items: ProductCard[]; total: number; page: number; pageSize: number; pages: number }

/** Builds the WHERE clause once so the list and its count always agree. */
function whereFor(f: ProductFilters, now: number): { sql: string; params: (string | number)[] } {
  const clauses: string[] = ["p.status = 'published'", "c.is_active = 1"];
  const params: (string | number)[] = [];
  if (f.categorySlug) { clauses.push("c.slug = ?"); params.push(f.categorySlug); }
  if (f.condition) { clauses.push("p.condition = ?"); params.push(f.condition); }
  if (f.brands?.length) { clauses.push(`b.slug IN (${f.brands.map(() => "?").join(",")})`); params.push(...f.brands); }
  if (f.q) {
    const term = likeTerm(f.q);
    clauses.push("(p.name LIKE ? ESCAPE '\\' OR p.summary LIKE ? ESCAPE '\\' OR p.description LIKE ? ESCAPE '\\' OR b.name LIKE ? ESCAPE '\\' OR EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND (v.sku LIKE ? ESCAPE '\\' OR v.barcode LIKE ? ESCAPE '\\')))");
    params.push(term, term, term, term, term, term);
  }
  if (f.minPrice !== undefined) { clauses.push(`(SELECT MIN(${effectivePrice("v", now)}) FROM product_variants v WHERE v.product_id = p.id AND v.is_active = 1) >= ?`); params.push(f.minPrice); }
  if (f.maxPrice !== undefined) { clauses.push(`(SELECT MIN(${effectivePrice("v", now)}) FROM product_variants v WHERE v.product_id = p.id AND v.is_active = 1) <= ?`); params.push(f.maxPrice); }
  if (f.inStock) clauses.push("EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.is_active = 1 AND v.stock > 0)");
  if (f.onSale) clauses.push(`EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.is_active = 1 AND ${effectivePrice("v", now)} < COALESCE(v.compare_at_minor, 0))`);
  if (f.featured) clauses.push("p.is_featured = 1");
  for (const [key, value] of Object.entries(f.specs ?? {})) {
    clauses.push("EXISTS (SELECT 1 FROM product_specs ps WHERE ps.product_id = p.id AND ps.key = ? AND ps.value = ?)");
    params.push(key, value);
  }
  return { sql: clauses.join(" AND "), params };
}

const ORDER: Record<SortKey, string> = {
  newest: "p.published_at DESC, p.created_at DESC",
  price_asc: "price ASC, p.name",
  price_desc: "price DESC, p.name",
  popular: "p.view_count DESC, p.rating_count DESC",
  best_selling: "p.sold_count DESC, p.rating_count DESC",
  rating: "p.rating_avg DESC, p.rating_count DESC",
  name: "p.name COLLATE NOCASE ASC",
};

export async function listProducts(db: Db, f: ProductFilters, now = Date.now()): Promise<Listed> {
  const page = f.page ?? { page: 1, pageSize: 24, offset: 0 };
  const where = whereFor(f, now);
  const rows = await db.all<CardRow>(
    `SELECT ${cardSql(now)} ${cardFrom} WHERE ${where.sql} ORDER BY ${ORDER[f.sort ?? "newest"]} LIMIT ? OFFSET ?`,
    ...where.params, page.pageSize, page.offset,
  );
  const total = (await db.one<{ n: number }>(`SELECT COUNT(*) n ${cardFrom} WHERE ${where.sql}`, ...where.params))?.n ?? 0;
  return paged(rows.map(toCard), total, page);
}

/** Counts for the sidebar: only values that exist in the filtered set, so no filter leads nowhere. */
export async function facets(db: Db, f: ProductFilters, now = Date.now()) {
  const where = whereFor({ ...f, brands: undefined, minPrice: undefined, maxPrice: undefined }, now);
  const brandRows = await db.all<{ slug: string; name: string; n: number }>(
    `SELECT b.slug, b.name, COUNT(*) n ${cardFrom} WHERE ${where.sql} AND b.id IS NOT NULL GROUP BY b.slug, b.name ORDER BY n DESC, b.name`, ...where.params);
  const range = await db.one<{ lo: number | null; hi: number | null }>(
    `SELECT MIN(price) lo, MAX(price) hi FROM (SELECT (SELECT MIN(${effectivePrice("v", now)}) FROM product_variants v WHERE v.product_id = p.id AND v.is_active = 1) price ${cardFrom} WHERE ${where.sql})`,
    ...where.params,
  );
  const conditions = await db.all<{ condition: string; n: number }>(
    `SELECT p.condition, COUNT(*) n ${cardFrom} WHERE ${where.sql} GROUP BY p.condition`, ...where.params);
  const categoryRows = await db.all<{ slug: string; name: string; n: number }>(
    `SELECT c.slug, c.name, COUNT(*) n ${cardFrom} WHERE ${where.sql} GROUP BY c.slug, c.name ORDER BY c.position`, ...where.params);
  return {
    brands: brandRows,
    price: { min: range?.lo ?? 0, max: range?.hi ?? 0 },
    conditions: Object.fromEntries(conditions.map((c) => [c.condition, c.n])) as Record<string, number>,
    categories: categoryRows,
  };
}

/** Values that can be used for one specification filter, with how many products carry each. */
export async function specValues(db: Db, field: SpecField, categorySlug: string | undefined, now = Date.now()): Promise<{ value: string; n: number }[]> {
  const base = whereFor({ categorySlug }, now);
  return db.all<{ value: string; n: number }>(
    `SELECT ps.value, COUNT(*) n ${cardFrom} JOIN product_specs ps ON ps.product_id = p.id AND ps.key = ?
     WHERE ${base.sql} AND ps.value <> '' GROUP BY ps.value ORDER BY n DESC, ps.value LIMIT 24`,
    field.key, ...base.params,
  );
}

export interface VariantView {
  id: string; name: string; sku: string; price: number; compareAt: number | null; stock: number; options: Record<string, string>;
  image: string | null; onSale: boolean; saleEndsAt: number | null;
}
export interface ProductImage { id: string; url: string; alt: string }

export interface ProductDetail {
  id: string; slug: string; name: string; summary: string; description: string; condition: "new" | "used"; grade: string; badge: string;
  conditionNotes: string; repairHistory: string; accessoriesIncluded: string; warrantyText: string; batteryHealth: number | null; hasOriginalBox: boolean;
  status: string; seoTitle: string; seoDescription: string; rating: { average: number; count: number; distribution: Record<number, number> };
  soldCount: number; viewCount: number; createdAt: number; publishedAt: number | null;
  category: { id: string; slug: string; name: string }; brand: { id: string; name: string; slug: string } | null;
  images: ProductImage[]; variants: VariantView[]; specs: { key: string; label: string; value: string; unit: string; group: string }[];
  price: number; highPrice: number; stock: number; compareAt: number | null;
  related: ProductCard[]; alsoViewed: ProductCard[];
}

interface DetailRow extends CardRow {
  description: string; condition_notes: string; repair_history: string; accessories_included: string; warranty_text: string;
  has_original_box: number; seo_title: string; seo_description: string; sold_count: number; view_count: number;
  category_id: string; brand_id: string | null;
}

export async function productDetail(db: Db, slug: string, now = Date.now()): Promise<ProductDetail | null> {
  const p = await db.one<DetailRow>(
    `SELECT ${cardSql(now).replace("p.id,", "p.description, p.condition_notes, p.repair_history, p.accessories_included, p.warranty_text, p.has_original_box, p.seo_title, p.seo_description, p.sold_count, p.view_count, p.category_id, p.brand_id, p.id,")}
     ${cardFrom} WHERE p.slug = ? AND p.status = 'published'`, slug,
  );
  if (!p) return null;
  const [variantRows, imageRows, specRows, ratingRows, relatedRows] = await Promise.all([
    db.all<{ id: string; name: string; sku: string; price: number; compare_at: number | null; stock: number; options: string; image_key: string | null; sale: number; sale_ends_at: number | null }>(
      `SELECT v.id, v.name, v.sku, ${effectivePrice("v", now)} price, v.compare_at_minor compare_at, v.stock, v.options,
              m.object_key image_key,
              CASE WHEN v.sale_price_minor IS NOT NULL AND (v.sale_starts_at IS NULL OR v.sale_starts_at <= ${now}) AND (v.sale_ends_at IS NULL OR v.sale_ends_at > ${now}) THEN 1 ELSE 0 END sale,
              CASE WHEN v.sale_price_minor IS NOT NULL AND (v.sale_starts_at IS NULL OR v.sale_starts_at <= ${now}) AND (v.sale_ends_at IS NULL OR v.sale_ends_at > ${now}) THEN v.sale_ends_at ELSE NULL END sale_ends_at
       FROM product_variants v LEFT JOIN media_assets m ON m.id = v.image_asset_id
       WHERE v.product_id = ? AND v.is_active = 1 ORDER BY v.position, v.price_minor`, p.id),
    db.all<{ id: string; alt: string; object_key: string }>(
      "SELECT pi.id, pi.alt, m.object_key FROM product_images pi JOIN media_assets m ON m.id = pi.asset_id WHERE pi.product_id = ? ORDER BY pi.position", p.id),
    db.all<{ key: string; value: string }>("SELECT key, value FROM product_specs WHERE product_id = ? AND value <> ''", p.id),
    db.all<{ rating: number; n: number }>("SELECT rating, COUNT(*) n FROM reviews WHERE product_id = ? AND status = 'approved' GROUP BY rating", p.id),
    db.all<CardRow>(`SELECT ${cardSql(now)} ${cardFrom} WHERE p.category_id = ? AND p.id <> ? AND p.status = 'published' ORDER BY p.sold_count DESC, p.published_at DESC LIMIT 8`, p.category_id, p.id),
  ]);
  const labels = await specLabels(db, p.category_id);
  const specs = specRows
    .map((s) => ({ key: s.key, label: labels[s.key]?.label ?? s.key.replace(/_/g, " "), unit: labels[s.key]?.unit ?? "", group: labels[s.key]?.group ?? "Details", value: s.value }))
    .sort((a, b) => (labels[a.key]?.position ?? 999) - (labels[b.key]?.position ?? 999));
  const distribution = Object.fromEntries(ratingRows.map((r) => [r.rating, r.n]));
  return {
    id: p.id, slug: p.slug, name: p.name, summary: p.summary, description: p.description, condition: p.condition,
    grade: p.condition_grade, badge: p.badge, conditionNotes: p.condition_notes, repairHistory: p.repair_history,
    accessoriesIncluded: p.accessories_included, warrantyText: p.warranty_text, batteryHealth: p.battery_health,
    hasOriginalBox: p.has_original_box === 1, status: p.status, seoTitle: p.seo_title, seoDescription: p.seo_description,
    rating: { average: p.rating_avg, count: p.rating_count, distribution }, soldCount: p.sold_count, viewCount: p.view_count,
    createdAt: p.created_at, publishedAt: p.published_at,
    category: { id: p.category_id, slug: p.category_slug, name: p.category_name },
    brand: p.brand_id ? { id: p.brand_id, name: p.brand ?? "", slug: p.brand_slug ?? "" } : null,
    images: imageRows.map((i) => ({ id: i.id, url: `/media/${i.object_key}`, alt: i.alt || p.name })),
    variants: variantRows.map((v) => ({
      id: v.id, name: v.name, sku: v.sku, price: v.price, compareAt: v.compare_at && v.compare_at > v.price ? v.compare_at : null,
      stock: v.stock, options: safeJson(v.options), image: v.image_key ? `/media/${v.image_key}` : null,
      onSale: v.sale === 1, saleEndsAt: v.sale_ends_at,
    })),
    specs, price: p.price ?? 0, highPrice: p.high_price ?? 0, stock: p.stock, compareAt: p.compare_at,
    related: relatedRows.map(toCard), alsoViewed: [],
  };
}

const safeJson = (value: string): Record<string, string> => {
  try { return JSON.parse(value) as Record<string, string>; } catch { return {}; }
};

/** Labels come from the category's effective specification list, so a renamed field shows its new name. */
async function specLabels(db: Db, categoryId: string): Promise<Record<string, { label: string; unit: string; group: string; position: number }>> {
  const rows = await db.all<{ key: string; label: string; unit: string; group_name: string; position: number }>(
    "SELECT key, label, unit, group_name, position FROM category_specs WHERE category_id = ?", categoryId);
  return Object.fromEntries(rows.map((r) => [r.key, { label: r.label, unit: r.unit, group: r.group_name, position: r.position }]));
}

/** Approved reviews with their photos. Only delivered orders can produce one. */
export const productReviews = (db: Db, productId: string, limit = 12) =>
  db.all<{ id: string; rating: number; title: string; body: string; created_at: number; author: string; images: string | null }>(
    `SELECT r.id, r.rating, r.title, r.body, r.created_at, u.full_name author,
            (SELECT group_concat(m.object_key, ',') FROM review_images ri JOIN media_assets m ON m.id = ri.asset_id WHERE ri.review_id = r.id ORDER BY ri.position) images
     FROM reviews r JOIN users u ON u.id = r.user_id WHERE r.product_id = ? AND r.status = 'approved'
     ORDER BY r.created_at DESC LIMIT ?`, productId, limit,
  );

/** Recently approved reviews for the homepage. */
export const latestReviews = (db: Db, limit = 6) =>
  db.all<{ id: string; rating: number; body: string; author: string; product: string; slug: string; created_at: number }>(
    `SELECT r.id, r.rating, r.body, u.full_name author, p.name product, p.slug, r.created_at
     FROM reviews r JOIN users u ON u.id = r.user_id JOIN products p ON p.id = r.product_id
     WHERE r.status = 'approved' AND p.status = 'published' ORDER BY r.created_at DESC LIMIT ?`, limit,
  );

export const homepageCards = async (db: Db, key: "featured" | "new" | "best" | "used" | "offers", limit: number, now = Date.now()): Promise<ProductCard[]> => {
  const where: Record<typeof key, string> = {
    featured: "p.is_featured = 1",
    new: "(p.is_new_arrival = 1 OR p.published_at > " + (now - 30 * 86_400_000) + ")",
    best: "(p.is_best_seller = 1 OR p.sold_count > 0)",
    used: "p.condition = 'used'",
    offers: "EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.is_active = 1 AND v.compare_at_minor > " + effectivePrice("v", now) + ")",
  };
  const order: Record<typeof key, string> = { featured: "p.published_at DESC", new: "p.published_at DESC", best: "p.sold_count DESC", used: "p.published_at DESC", offers: "p.published_at DESC" };
  const rows = await db.all<CardRow>(`SELECT ${cardSql(now)} ${cardFrom} WHERE p.status = 'published' AND ${where[key]} AND EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.is_active = 1) ORDER BY ${order[key]} LIMIT ?`, limit);
  return rows.map(toCard);
};
