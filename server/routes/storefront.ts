import { Hono } from "hono";
import { MAIN_CATEGORIES } from "../../shared/domain";
import type { AppEnv } from "../env";
import { likeTerm, readPage } from "../lib/db";
import { AppError, notFound } from "../lib/errors";
import { limit } from "../lib/ratelimit";
import { getSettings } from "../lib/settings";
import { resolvedSiteName } from "../../shared/settings";
import { firstBanner } from "../services/presentation";
import { facets, homepageCards, latestReviews, listProducts, productDetail, productReviews, specValues, toCard, cardSql, cardFrom, type CardRow, type ProductFilters, type SortKey } from "../services/catalog";
import { deliveryQuote } from "../services/pricing";
import { resolveSpecs, type SpecOverride } from "../../shared/specs";

export const storefront = new Hono<AppEnv>();

interface SectionRow { id: string; key: string; label: string; heading: string; subheading: string; config: string; position: number; is_enabled: number }
interface BannerRow { id: string; placement: string; slot: string; eyebrow: string; title: string; subtitle: string; alt_text: string; link: string; cta_label: string; tone: string; image_key: string | null; image_mobile_key: string | null }

const safeJson = <T,>(value: string, fallback: T): T => {
  try { return JSON.parse(value) as T; } catch { return fallback; }
};

/** Every section of the homepage, in the order an administrator chose, with only its own data. */
storefront.get("/home", async (c) => {
  const { db } = c.var;
  const now = Date.now();
  const { site } = await getSettings(db);
  const [sections, banners, categories, brands, reviews] = await Promise.all([
    db.all<SectionRow>("SELECT id, key, label, heading, subheading, config, position, is_enabled FROM homepage_sections ORDER BY position"),
    db.all<BannerRow>(
      `SELECT b.id, b.placement, b.slot, b.eyebrow, b.title, b.subtitle, b.alt_text, b.link, b.cta_label, b.tone, m.object_key image_key, mm.object_key image_mobile_key
       FROM banners b LEFT JOIN media_assets m ON m.id = b.image_asset_id LEFT JOIN media_assets mm ON mm.id = b.image_mobile_asset_id
       WHERE b.is_active = 1 AND b.placement IN ('home_hero', 'home_strip') AND (b.starts_at IS NULL OR b.starts_at <= ?) AND (b.ends_at IS NULL OR b.ends_at > ?)
       ORDER BY b.position, b.created_at`, now, now),
    db.all<{ id: string; slug: string; name: string; blurb: string; products: number }>(
      `SELECT c.id, c.slug, c.name, c.blurb, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.status = 'published') products
       FROM categories c WHERE c.is_active = 1 ORDER BY c.position`),
    db.all<{ id: string; name: string; slug: string; products: number }>(
      `SELECT b.id, b.name, b.slug, COUNT(p.id) products FROM brands b LEFT JOIN products p ON p.brand_id = b.id AND p.status = 'published'
       WHERE b.is_active = 1 GROUP BY b.id HAVING products > 0 ORDER BY b.position LIMIT 12`),
    latestReviews(db, 6),
  ]);

  const banner = (placement: string, slot?: string) => banners.filter((b) => b.placement === placement && (slot === undefined || b.slot === slot)).map((b) => ({
    id: b.id, eyebrow: b.eyebrow, title: b.title, subtitle: b.subtitle, alt: b.alt_text || b.title, link: b.link, cta: b.cta_label, tone: b.tone,
    image: b.image_key ? `/media/${b.image_key}` : null,
    imageMobile: b.image_mobile_key ? `/media/${b.image_mobile_key}` : null,
  }));

  const content = await Promise.all(sections.filter((s) => s.is_enabled === 1).map(async (s) => {
    const config = safeJson<{ limit?: number; items?: { title: string; body: string }[] }>(s.config, {});
    const base = { key: s.key, label: s.label, heading: s.heading, subheading: s.subheading, config };
    switch (s.key) {
      case "hero": return { ...base, banners: banner("home_hero"), sideBanners: banner("home_strip", "hero_side") };
      case "categories": return { ...base, categories };
      case "featured": return { ...base, products: await homepageCards(db, "featured", config.limit ?? 8, now) };
      case "new_arrivals": return { ...base, products: await homepageCards(db, "new", config.limit ?? 8, now) };
      case "used_devices": return { ...base, products: await homepageCards(db, "used", config.limit ?? 6, now) };
      case "best_sellers": return { ...base, products: await homepageCards(db, "best", config.limit ?? 8, now) };
      case "offers": return { ...base, products: await homepageCards(db, "offers", config.limit ?? 4, now), banners: banner("home_strip", "offers") };
      case "recommended": {
        const ids = c.req.query("seen")?.split(",").filter(Boolean).slice(0, 6) ?? [];
        const products = ids.length
          ? (await db.all<CardRow>(`SELECT ${cardSql(now)} ${cardFrom} WHERE p.status = 'published' AND p.category_id IN (SELECT category_id FROM products WHERE id IN (${ids.map(() => "?").join(",")})) AND p.id NOT IN (${ids.map(() => "?").join(",")}) ORDER BY p.rating_avg DESC, p.sold_count DESC LIMIT ?`, ...ids, ...ids, config.limit ?? 8)).map(toCard)
          : await homepageCards(db, "best", config.limit ?? 8, now);
        return { ...base, products };
      }
      case "brands": return { ...base, brands };
      case "benefits": return { ...base, items: config.items ?? [] };
      case "reviews": return { ...base, reviews };
      case "newsletter": return { ...base };
      default: return base;
    }
  }));
  return c.json({ sections: content, siteName: resolvedSiteName(site), tagline: site.identity.tagline, announcement: site.navigation.announcement });
});

/** Query strings are read once, here, and turned into the filter object the catalogue understands. */
function filtersFrom(query: Record<string, string>): ProductFilters {
  const specs: Record<string, string> = {};
  for (const [key, value] of Object.entries(query)) if (key.startsWith("spec_") && value) specs[key.slice(5)] = value;
  const minPrice = Number(query.minPrice);
  const maxPrice = Number(query.maxPrice);
  return {
    q: query.q?.trim() || undefined,
    categorySlug: query.category || undefined,
    condition: query.condition === "new" || query.condition === "used" ? query.condition : undefined,
    brands: query.brand ? query.brand.split(",").filter(Boolean) : undefined,
    minPrice: Number.isFinite(minPrice) && minPrice > 0 ? Math.round(minPrice) : undefined,
    maxPrice: Number.isFinite(maxPrice) && maxPrice > 0 ? Math.round(maxPrice) : undefined,
    inStock: query.inStock === "1",
    onSale: query.onSale === "1",
    featured: query.featured === "1",
    sort: (["newest", "price_asc", "price_desc", "popular", "best_selling", "rating", "name"] as SortKey[]).includes(query.sort as SortKey) ? (query.sort as SortKey) : "newest",
    specs,
    page: readPage(query, 24, 48),
  };
}

storefront.get("/products", async (c) => {
  const { db } = c.var;
  const query = c.req.query();
  const filters = filtersFrom(query);
  const [listed, counts] = await Promise.all([listProducts(db, filters), facets(db, filters)]);
  const categoryRow = filters.categorySlug
    ? await db.one<{ id: string; slug: string; name: string; description: string; blurb: string; seo_title: string; seo_description: string }>(
      "SELECT id, slug, name, description, blurb, seo_title, seo_description FROM categories WHERE slug = ? AND is_active = 1", filters.categorySlug)
    : null;
  const specFilters = categoryRow ? await specFilterList(db, categoryRow.id, categoryRow.slug, filters.specs ?? {}) : [];
  const categoryBanner = categoryRow ? await firstBanner(db, "category") : null;
  return c.json({ ...listed, filters: { ...filters, page: undefined }, facets: counts, category: categoryRow, specFilters, categoryBanner });
});

async function specFilterList(db: AppEnv["Variables"]["db"], categoryId: string, categorySlug: string, selected: Record<string, string>) {
  const rows = await db.all<SpecOverride & { options_json: string }>(
    "SELECT key, label, type, unit, options options_json, group_name AS \"group\", position, is_enabled, is_filterable, is_used_only, is_custom, help FROM category_specs WHERE category_id = ?", categoryId);
  const stored = rows.map((r) => ({ ...r, options: safeJson<string[]>(r.options_json, []) }));
  const fields = resolveSpecs(categorySlug, stored).filter((f) => f.isFilterable && (f.options.length > 0 || f.type === "boolean" || f.type === "select"));
  return Promise.all(fields.map(async (f) => {
    const values = f.options.length
      ? (await specValues(db, { key: f.key, label: f.label, type: f.type, options: f.options }, categorySlug)).map((v) => ({ value: v.value, count: v.n }))
      : (await specValues(db, { key: f.key, label: f.label, type: f.type }, categorySlug)).map((v) => ({ value: v.value, count: v.n }));
    return { key: f.key, label: f.label, values, selected: selected[f.key] ?? "" };
  }));
}

storefront.get("/products/:slug", async (c) => {
  const { db } = c.var;
  const product = await productDetail(db, c.req.param("slug"));
  if (!product) throw notFound("That product");
  const [reviews, categorySpecs] = await Promise.all([productReviews(db, product.id), specFilterList(db, product.category.id, product.category.slug, {})]);
  // A view is a fact worth counting, but it must never slow the page down.
  c.executionCtx?.waitUntil?.(db.run("UPDATE products SET view_count = view_count + 1 WHERE id = ?", product.id).catch(() => undefined));
  return c.json({ product, reviews: reviews.map((r) => ({ ...r, images: (r.images ?? "").split(",").filter(Boolean).map((k) => `/media/${k}`) })), specFilters: categorySpecs });
});

storefront.get("/search/suggest", async (c) => {
  const q = (c.req.query("q") ?? "").trim().slice(0, 60);
  if (q.length < 2) return c.json({ products: [], brands: [], categories: [] });
  await limit(c, "search");
  const term = likeTerm(q);
  const { db } = c.var;
  const now = Date.now();
  const [products, brands, categories] = await Promise.all([
    db.all<CardRow>(`SELECT ${cardSql(now)} ${cardFrom} WHERE p.status = 'published' AND (p.name LIKE ? ESCAPE '\\' OR b.name LIKE ? ESCAPE '\\' OR EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.sku LIKE ? ESCAPE '\\')) ORDER BY p.rating_count DESC LIMIT 6`, term, term, term),
    db.all<{ name: string; slug: string }>("SELECT name, slug FROM brands WHERE is_active = 1 AND name LIKE ? ESCAPE '\\' ORDER BY name LIMIT 3", term),
    db.all<{ name: string; slug: string }>("SELECT name, slug FROM categories WHERE is_active = 1 AND name LIKE ? ESCAPE '\\' ORDER BY position LIMIT 3", term),
  ]);
  return c.json({ products: products.map(toCard), brands, categories });
});

storefront.get("/categories", async (c) => {
  const rows = await c.var.db.all<{ slug: string; name: string; blurb: string; description: string; products: number }>(
    `SELECT c.slug, c.name, c.blurb, c.description, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.status = 'published') products
     FROM categories c WHERE c.is_active = 1 ORDER BY c.position`);
  return c.json({ categories: rows, approved: MAIN_CATEGORIES });
});

storefront.get("/brands", async (c) => {
  const rows = await c.var.db.all(`SELECT b.name, b.slug, b.description, (SELECT COUNT(*) FROM products p WHERE p.brand_id = b.id AND p.status = 'published') products
    FROM brands b WHERE b.is_active = 1 ORDER BY b.position, b.name`);
  return c.json({ brands: rows });
});

/** Side-by-side comparison of up to four products. Only the specification keys the two share are shown. */
storefront.get("/compare", async (c) => {
  const slugs = (c.req.query("slugs") ?? "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 4);
  if (!slugs.length) return c.json({ products: [], specs: [] });
  const details = await Promise.all(slugs.map((slug) => productDetail(c.var.db, slug)));
  const found = details.filter((d): d is NonNullable<typeof d> => Boolean(d));
  const keys: { key: string; label: string; unit: string }[] = [];
  for (const p of found) for (const s of p.specs) if (!keys.some((k) => k.key === s.key)) keys.push({ key: s.key, label: s.label, unit: s.unit });
  return c.json({
    products: found.map((p) => ({
      id: p.id, slug: p.slug, name: p.name, image: p.images[0]?.url ?? null, price: p.price, condition: p.condition,
      category: p.category, brand: p.brand, rating: p.rating, stock: p.stock,
      values: Object.fromEntries(p.specs.map((s) => [s.key, s.value])),
    })),
    specs: keys,
  });
});

storefront.get("/pages/:slug", async (c) => {
  const page = await c.var.db.one<{ slug: string; title: string; body: string; meta_title: string; meta_description: string; updated_at: number }>(
    "SELECT slug, title, body, meta_title, meta_description, updated_at FROM content_pages WHERE slug = ? AND is_published = 1", c.req.param("slug"));
  if (!page) throw notFound("That page");
  return c.json({ page });
});

storefront.get("/faqs", async (c) => {
  const rows = await c.var.db.all<{ id: string; question: string; answer: string; topic: string }>(
    "SELECT id, question, answer, topic FROM faqs WHERE is_published = 1 ORDER BY position, created_at");
  const topics = [...new Set(rows.map((r) => r.topic))];
  // The newest edit, so the page can say when the answers were last changed instead of "today".
  const latest = await c.var.db.one<{ updated_at: number | null }>("SELECT MAX(updated_at) updated_at FROM faqs WHERE is_published = 1");
  return c.json({ faqs: rows, topics, updatedAt: latest?.updated_at ?? null });
});

/** The delivery fee and estimate for a district, so the cart can show the real number before checkout. */
storefront.get("/shipping", async (c) => {
  const { db } = c.var;
  const { shop } = await getSettings(db);
  const district = (c.req.query("district") ?? "").trim();
  const subtotal = Math.max(0, Number(c.req.query("subtotal")) || 0);
  if (!district) {
    const zones = await db.all<{ name: string; district: string; fee_minor: number; free_over_minor: number | null; min_days: number; max_days: number }>(
      "SELECT name, district, fee_minor, free_over_minor, min_days, max_days FROM delivery_zones WHERE is_active = 1 ORDER BY position, fee_minor");
    return c.json({ zones, pickup: shop.delivery.pickupEnabled, estimate: { min: shop.delivery.estimateMinDays, max: shop.delivery.estimateMaxDays } });
  }
  const quote = await deliveryQuote(db, shop, district, subtotal);
  if (!quote.options.length) throw new AppError(404, "ZONE_UNAVAILABLE", "We do not deliver to that district yet.");
  return c.json({ options: quote.options, pickup: quote.pickup });
});
