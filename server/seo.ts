import { CONDITION_LABEL, MAIN_CATEGORIES, formatMoney, type Condition } from "../shared/domain";
import { DEFAULT_SETTINGS, resolvedSeoTitle, resolvedTitleSuffix, type AllSettings } from "../shared/settings";
import { isProduction, siteOrigin, type Ctx } from "./env";
import { getSettings } from "./lib/settings";
import { publicSiteSettings } from "./services/presentation";

const esc = (v: string): string => v.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
const clip = (v: string, n: number): string => { const t = v.replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };

interface Meta {
  title: string; description: string; path: string; image?: string | null; type?: string;
  index: boolean; status: 200 | 404; jsonLd: Record<string, unknown>[];
}

/** Paths a crawler must never index, whatever the settings say. */
const PRIVATE = /^\/(account|console|cart|checkout|wishlist|track-order|login|register|verify-email|forgot-password|reset-password|setup|orders|search|compare)(\/|$)/;

const INFO_PAGES: Record<string, { page: string; title: string; description: string }> = {
  "/about": { page: "about", title: "About us", description: "One shop selling new and used phones, laptops, gadgets and accessories in Bangladesh." },
  "/contact": { page: "contact", title: "Contact us", description: "Contact the shop about an order, a product, a warranty claim or anything else." },
  "/warranty": { page: "warranty", title: "Warranty policy", description: "What the new and used product warranties cover and how to make a claim." },
  "/returns": { page: "returns", title: "Return and refund policy", description: "How to return an item, the condition it must be in, and how refunds are paid." },
  "/privacy": { page: "privacy", title: "Privacy policy", description: "What we collect, why we collect it, who sees it and the choices you have." },
  "/terms": { page: "terms", title: "Terms and conditions", description: "The rules for buying from this shop: orders, prices, payment, delivery and reviews." },
  "/delivery": { page: "delivery", title: "Delivery policy", description: "Delivery fees, estimated times, tracking and what to do if a delivery fails." },
};

const CATEGORY_PATHS = Object.fromEntries(MAIN_CATEGORIES.map((c) => [c.path, c.slug]));

/** Grades are shown the way the shop says them, not as database slugs. */
const GRADE_LABEL: Record<string, string> = { "a-plus": "A+", a: "A", b: "B", c: "C" };

const crumbs = (origin: string, items: [string, string][]) => ({
  "@context": "https://schema.org", "@type": "BreadcrumbList",
  itemListElement: items.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: origin + path })),
});

async function describe(c: Ctx, path: string, s: AllSettings, origin: string): Promise<Meta> {
  const { db } = c.var;
  const site = s.site;
  const base = { path, index: true, status: 200 as const, jsonLd: [] as Record<string, unknown>[] };
  const missing: Meta = { ...base, title: "Page not found", description: site.seo.defaultDescription, index: false, status: 404 };
  const shopAddress = [s.shop.business.address].filter(Boolean).join(", ");

  if (path === "/") {
    return {
      ...base, title: resolvedSeoTitle(site) || `${site.identity.siteName} · ${site.identity.tagline}`,
      description: site.seo.defaultDescription, image: site.identity.socialImageAssetId ? `/api/media/asset/${site.identity.socialImageAssetId}` : null,
      jsonLd: [
        { "@context": "https://schema.org", "@type": "WebSite", name: site.identity.siteName, url: `${origin}/`, potentialAction: { "@type": "SearchAction", target: { "@type": "EntryPoint", urlTemplate: `${origin}/search?q={search_term_string}` }, "query-input": "required name=search_term_string" } },
        {
          "@context": "https://schema.org", "@type": "Store", name: s.shop.business.legalName || site.identity.siteName, url: `${origin}/`,
          ...(s.shop.business.phone ? { telephone: s.shop.business.phone } : {}), ...(shopAddress ? { address: { "@type": "PostalAddress", streetAddress: shopAddress, addressCountry: "BD" } } : {}),
          ...(s.shop.business.supportEmail ? { email: s.shop.business.supportEmail } : {}),
          ...(s.shop.business.openingHours ? { openingHours: s.shop.business.openingHours } : {}),
        },
      ],
    };
  }

  if (PRIVATE.test(path)) return { ...base, title: site.identity.siteName, description: site.seo.defaultDescription, index: false };

  if (path === "/shop") return { ...base, title: "Shop all products", description: "Every phone, laptop, gadget and accessory in the shop, new or certified pre-owned.", jsonLd: [crumbs(origin, [["Home", "/"], ["Shop", "/shop"]])] };

  if (path === "/search") return { ...base, title: "Search results", description: site.seo.defaultDescription, index: false };

  if (path === "/faq") {
    const faqs = await db.all<{ question: string; answer: string }>("SELECT question, answer FROM faqs WHERE is_published = 1 ORDER BY position");
    return {
      ...base, title: "Frequently asked questions", description: "Answers about ordering, payment, delivery, used device grades, warranty and returns.",
      jsonLd: [{
        "@context": "https://schema.org", "@type": "FAQPage",
        mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.question, acceptedAnswer: { "@type": "Answer", text: f.answer } })),
      }],
    };
  }

  const info = INFO_PAGES[path];
  if (info) {
    const page = await db.one<{ title: string; meta_description: string }>("SELECT title, meta_description FROM content_pages WHERE slug = ? AND is_published = 1", info.page);
    return {
      ...base, title: page?.meta_description ? info.title : info.title,
      description: page?.meta_description?.trim() || info.description,
      jsonLd: [crumbs(origin, [["Home", "/"], [info.title, path]])],
    };
  }

  const categorySlug = CATEGORY_PATHS[path];
  if (categorySlug) {
    const row = await db.one<{ name: string; description: string; seo_title: string; seo_description: string }>(
      "SELECT name, description, seo_title, seo_description FROM categories WHERE slug = ? AND is_active = 1", categorySlug);
    if (!row) return missing;
    return {
      ...base, title: row.seo_title || `${row.name} price in Bangladesh`,
      description: clip(row.seo_description || row.description || `Buy ${row.name.toLowerCase()} from one shop, with clear condition details and delivery across Bangladesh.`, 160),
      jsonLd: [crumbs(origin, [["Home", "/"], ["Shop", "/shop"], [row.name, path]])],
    };
  }

  const [, kind, slug, rest] = path.split("/");
  if (!db || !slug || rest) return missing;

  if (kind === "products") {
    const p = await db.one<{
      name: string; summary: string; description: string; condition: Condition; condition_grade: string; seo_title: string; seo_description: string;
      model: string | null; sku: string | null; price: number | null; high: number | null; stock: number; rating_avg: number; rating_count: number;
      image_key: string | null; brand: string | null; category: string; category_slug: string; updated_at: number; sale: number;
    }>(
      `SELECT p.name, p.summary, p.description, p.condition, p.condition_grade, p.seo_title, p.seo_description, p.updated_at, b.name brand,
              c.name category, c.slug category_slug, m.object_key image_key,
              (SELECT MIN(CASE WHEN v.sale_price_minor IS NOT NULL AND (v.sale_starts_at IS NULL OR v.sale_starts_at <= ?2) AND (v.sale_ends_at IS NULL OR v.sale_ends_at > ?2) THEN v.sale_price_minor ELSE v.price_minor END) FROM product_variants v WHERE v.product_id = p.id AND v.is_active = 1) price,
              (SELECT MAX(CASE WHEN v.sale_price_minor IS NOT NULL THEN v.sale_price_minor ELSE v.price_minor END) FROM product_variants v WHERE v.product_id = p.id AND v.is_active = 1) high,
              (SELECT SUM(v.stock) FROM product_variants v WHERE v.product_id = p.id AND v.is_active = 1) stock,
              (SELECT sku FROM product_variants v WHERE v.product_id = p.id AND v.is_active = 1 ORDER BY v.position LIMIT 1) sku,
              (SELECT CASE WHEN v.sale_price_minor IS NOT NULL AND (v.sale_starts_at IS NULL OR v.sale_starts_at <= ?2) AND (v.sale_ends_at IS NULL OR v.sale_ends_at > ?2) THEN 1 ELSE 0 END FROM product_variants v WHERE v.product_id = p.id AND v.is_active = 1 ORDER BY v.position LIMIT 1) sale
       FROM products p JOIN categories c ON c.id = p.category_id LEFT JOIN brands b ON b.id = p.brand_id LEFT JOIN media_assets m ON m.id = p.primary_image_id
       WHERE p.slug = ?1 AND p.status = 'published'`, slug, Date.now(),
    );
    if (!p) return missing;
    const image = p.image_key ? `/media/${p.image_key}` : null;
    const description = clip(p.seo_description || p.summary || p.description || `${p.name} from ${s.site.identity.siteName}.`, 160);
    const schemaCondition = p.condition === "new" ? "NewCondition" : "UsedCondition";
    const availability = (p.stock ?? 0) > 0 ? "InStock" : "OutOfStock";
    const offer = {
      "@type": p.high && p.price && p.high > p.price ? "AggregateOffer" : "Offer",
      priceCurrency: "BDT",
      ...(p.high && p.price && p.high > p.price ? { lowPrice: p.price / 100, highPrice: p.high / 100, offerCount: 1 } : { price: (p.price ?? 0) / 100 }),
      availability: `https://schema.org/${availability}`,
      itemCondition: `https://schema.org/${schemaCondition}`,
      url: origin + path,
      seller: { "@type": "Organization", name: s.shop.business.legalName || s.site.identity.siteName },
      ...(p.sku ? { sku: p.sku } : {}),
    };
    return {
      ...base, type: "product", image,
      title: p.seo_title || clip(`${p.name}${p.condition === "used" ? ` (grade ${GRADE_LABEL[p.condition_grade] ?? "B"})` : ""}`, 70),
      description: `${formatMoney(p.price ?? 0)} · ${CONDITION_LABEL[p.condition]}${p.brand ? ` · ${p.brand}` : ""}. ${description}`,
      jsonLd: [
        {
          "@context": "https://schema.org", "@type": "Product", name: p.name, description: clip(p.description || p.summary, 500),
          url: origin + path, ...(image ? { image: [origin + image] } : {}), ...(p.sku ? { sku: p.sku } : {}),
          ...(p.brand ? { brand: { "@type": "Brand", name: p.brand } } : {}),
          itemCondition: `https://schema.org/${schemaCondition}`,
          offers: offer,
          ...(p.rating_count ? { aggregateRating: { "@type": "AggregateRating", ratingValue: p.rating_avg, reviewCount: p.rating_count } } : {}),
        },
        crumbs(origin, [["Home", "/"], [p.category, `/${p.category_slug}`], [p.name, path]]),
      ],
    };
  }
  if (kind === "brands") {
    const row = await db.one<{ name: string; description: string }>("SELECT name, description FROM brands WHERE slug = ? AND is_active = 1", slug);
    if (!row) return missing;
    return { ...base, title: `${row.name} products`, description: clip(row.description || `New and used ${row.name} products with delivery across Bangladesh.`, 160) };
  }
  return missing;
}

/**
 * Branding the browser can paint before React (and the session call) exist. It is JSON, not a
 * script, so the content security policy keeps blocking executable inline code.
 */
function boot(m: Meta, s: AllSettings, activeCategorySlugs?: Set<string>): string {
  const payload = {
    site: publicSiteSettings(s.site, activeCategorySlugs),
    currency: {
      code: s.shop.pricing.currencyCode, symbol: s.shop.pricing.currencySymbol, decimals: s.shop.pricing.decimals,
    },
    title: m.path === "/" ? m.title : `${m.title} | ${resolvedTitleSuffix(s.site)}`,
  };
  return `<script type="application/json" id="voltra-brand">${JSON.stringify(payload).replace(/</g, "\u003c")}</script>`;
}

function head(m: Meta, s: AllSettings, origin: string, activeCategorySlugs?: Set<string>): string {
  const site = s.site;
  const title = m.path === "/" ? m.title : `${m.title} | ${resolvedTitleSuffix(site)}`;
  const canonical = origin + m.path;
  const image = m.image ? (m.image.startsWith("/") ? origin + m.image : m.image) : site.identity.socialImageAssetId ? `${origin}/api/media/asset/${site.identity.socialImageAssetId}` : `${origin}/icons/social.png`;
  const favicon = site.identity.faviconAssetId ? `${origin}/api/media/asset/${site.identity.faviconAssetId}` : `${origin}/favicon.ico`;
  const appleIcon = site.identity.appIconAssetId ? `${origin}/api/media/asset/${site.identity.appIconAssetId}` : `${origin}/icons/apple-touch-icon.png`;
  const index = m.index && site.seo.allowIndexing;
  const appearance = site.appearance;
  return [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(m.description)}">`,
    index ? `<link rel="canonical" href="${esc(canonical)}">` : `<meta name="robots" content="noindex, nofollow">`,
    `<link rel="icon" href="${esc(favicon)}" sizes="any">`,
    `<link rel="apple-touch-icon" href="${esc(appleIcon)}">`,
    `<meta name="theme-color" content="${esc(appearance.paperColor)}">`,
    `<meta name="application-name" content="${esc(site.identity.siteName)}">`,
    ...(site.seo.googleVerification ? [`<meta name="google-site-verification" content="${esc(site.seo.googleVerification)}">`] : []),
    ...Object.entries({ "og:site_name": site.identity.siteName, "og:title": title, "og:description": m.description, "og:type": m.type ?? "website", "og:url": canonical, "og:image": image, "og:locale": "en_BD" }).map(([k, v]) => `<meta property="${k}" content="${esc(v)}">`),
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(m.description)}">`,
    `<meta name="twitter:image" content="${esc(image)}">`,
    ...(site.seo.twitterHandle ? [`<meta name="twitter:site" content="${esc(site.seo.twitterHandle)}">`] : []),
    `<style>:root{--site-brand:${esc(appearance.brandColor)};--site-accent:${esc(appearance.accentColor)};--site-ink:${esc(appearance.inkColor)};--site-paper:${esc(appearance.paperColor)};--brand:var(--site-brand);--accent:var(--site-accent);--radius:${Number(appearance.cornerRadius) || 0}px}</style>`,
    boot(m, s, activeCategorySlugs),
    ...m.jsonLd.map((j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, "\\u003c")}</script>`),
  ].join("\n    ");
}

const shellHeaders = (c: Ctx): Record<string, string> => ({
  "content-type": "text/html; charset=utf-8",
  "cache-control": "no-cache",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
  "content-security-policy": `default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'${isProduction(c.env) ? "; frame-ancestors 'self'; upgrade-insecure-requests" : ""}`,
  ...(isProduction(c.env) ? { "strict-transport-security": "max-age=31536000; includeSubDomains" } : {}),
});

/** Serves the application shell with metadata for the requested address, so crawlers need no JavaScript. */
export async function renderPage(c: Ctx): Promise<Response> {
  const url = new URL(c.req.url);
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") : "/";
  if (/\.[a-z0-9]{2,5}$/i.test(path)) return c.env.ASSETS.fetch(c.req.raw);
  const shell = await c.env.ASSETS.fetch(new Request(new URL("/", url), { headers: { accept: "text/html" } }));
  let settings = DEFAULT_SETTINGS;
  let meta: Meta = { title: settings.site.seo.defaultTitle, description: settings.site.seo.defaultDescription, path, index: false, status: 200, jsonLd: [] };
  const origin = siteOrigin(c);
  let activeSlugs: Set<string> | undefined;
  try {
    settings = await getSettings(c.var.db);
    meta = await describe(c, path, settings, origin);
    const catRows = await c.var.db.all<{ slug: string }>("SELECT slug FROM categories WHERE is_active = 1");
    activeSlugs = new Set(catRows.map((r) => r.slug));
  } catch (err) {
    console.error("metadata failed", err instanceof Error ? err.message : "unknown");
  }

  // Maintenance mode hides the shop from everyone except staff, who still reach the console.
  if (settings.site.general.maintenanceMode && !PRIVATE.test(path) && !c.var.user?.permissions?.length) {
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${esc(settings.site.identity.siteName)} · Maintenance</title>
<style>body{margin:0;min-height:100dvh;display:grid;place-content:center;padding:2rem;background:${esc(settings.site.appearance.paperColor)};color:${esc(settings.site.appearance.inkColor)};font:16px/1.6 system-ui,sans-serif}main{max-width:34rem}h1{font-size:1.6rem;margin:0 0 .5rem}small{color:#666}</style></head>
<body><main><h1>${esc(settings.site.identity.siteName)}</h1><p>${esc(settings.site.general.maintenanceMessage)}</p><small>${esc(settings.shop.business.phone || "")}</small></main></body></html>`;
    return new Response(html, { status: 503, headers: { ...shellHeaders(c), "retry-after": "600" } });
  }

  const html = (await shell.text()).replace(/<!--head-->[\s\S]*?<!--\/head-->/, () => head(meta, settings, origin, activeSlugs));
  return new Response(html, { status: meta.status, headers: shellHeaders(c) });
}

export async function robots(c: Ctx): Promise<Response> {
  const { site } = await getSettings(c.var.db);
  const body = site.seo.allowIndexing
    ? `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /account\nDisallow: /console\nDisallow: /cart\nDisallow: /checkout\nDisallow: /orders\nDisallow: /wishlist\nDisallow: /track-order\nDisallow: /search\nDisallow: /compare\nDisallow: /login\nDisallow: /register\nDisallow: /setup\n\nSitemap: ${siteOrigin(c)}/sitemap.xml\n`
    : "User-agent: *\nDisallow: /\n";
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}

const CHUNK = 5000;
export async function sitemap(c: Ctx, part: string | null): Promise<Response> {
  const { db } = c.var;
  const origin = siteOrigin(c);
  const xml = (body: string) => new Response(`<?xml version="1.0" encoding="UTF-8"?>\n${body}`, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
  const day = (ms: number | null) => (ms ? `<lastmod>${new Date(ms).toISOString().slice(0, 10)}</lastmod>` : "");
  if (!part) {
    const { site } = await getSettings(c.var.db);
    if (!site.seo.sitemapEnabled || !site.seo.allowIndexing) return new Response("Not found", { status: 404 });
    const total = (await db.one<{ n: number }>("SELECT COUNT(*) n FROM products WHERE status = 'published'"))?.n ?? 0;
    const parts = ["pages", ...Array.from({ length: Math.ceil(total / CHUNK) }, (_, i) => `products-${i + 1}`)];
    return xml(`<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${parts.map((p) => `<sitemap><loc>${esc(`${origin}/sitemaps/${p}.xml`)}</loc></sitemap>`).join("")}</sitemapindex>`);
  }
  const page = /^products-(\d{1,3})\.xml$/.exec(part);
  let rows: { path: string; at: number | null }[];
  if (page) {
    rows = await db.all<{ path: string; at: number | null }>(
      `SELECT '/products/' || slug path, updated_at at FROM products WHERE status = 'published' ORDER BY published_at DESC LIMIT ${CHUNK} OFFSET ?`,
      (Number(page[1]) - 1) * CHUNK);
  } else if (part === "pages.xml") {
    const categories = await db.all<{ path: string }>("SELECT '/' || slug path FROM categories WHERE is_active = 1 AND slug IN ('smartphones','laptops','gadgets','phone-accessories','laptop-accessories')");
    const pages = await db.all<{ path: string }>("SELECT '/' || case when slug = 'returns' then 'returns' else slug end path FROM content_pages WHERE is_published = 1");
    rows = [
      ...[{ path: "/" }, { path: "/shop" }, { path: "/faq" }].map((r) => ({ ...r, at: null })),
      ...categories.map((r) => ({ ...r, at: null })),
      ...pages.map((r) => ({ ...r, at: null })),
    ];
  } else return new Response("Not found", { status: 404 });
  return xml(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${rows.map((r) => `<url><loc>${esc(origin + r.path)}</loc>${day(r.at)}</url>`).join("")}</urlset>`);
}
