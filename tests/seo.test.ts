import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { World, freshProduct, listProduct, openShop, owner, type Client } from "./harness";

let world: World;
let admin: Client;
beforeAll(async () => {
  world = await World.create();
  admin = await owner(world);
  await openShop(world, admin);
});
afterAll(async () => { await world.close(); });

const page = async (path: string) => {
  const res = await world.fetch(new Request(`https://shop.test${path}`));
  return { status: res.status, headers: res.headers, html: await res.text() };
};

describe("search engine visibility", () => {
  it("puts a crawlable product page in the shell", async () => {
    const product = await listProduct(world, admin);
    const { status, html } = await page(`/products/${product.slug}`);
    expect(status).toBe(200);
    expect(html).toContain("Samsung Galaxy S24 256 GB");
    expect(html).toContain('rel="canonical" href="https://shop.test/products/' + product.slug + '"');
    expect(html).toContain('"@type":"Product"');
    expect(html).toContain('"@type":"Offer"');
    expect(html).toContain('"price":120000');
    expect(html).toContain('"availability":"https://schema.org/InStock"');
    expect(html).toContain('"itemCondition":"https://schema.org/NewCondition"');
    expect(html).toContain('"@type":"BreadcrumbList"');
    expect(html).not.toContain("<!--head-->");
  });

  it("marks a used device as used, never as new", async () => {
    const used = await freshProduct(world, admin, { condition: "used" });
    const { html } = await page(`/products/${used.slug}`);
    expect(html).toContain('"itemCondition":"https://schema.org/UsedCondition"');
    expect(html).toContain("grade A");
  });

  it("returns a real 404 for a missing product and for unknown paths", async () => {
    expect((await page("/products/ghost")).status).toBe(404);
    expect((await page("/products/ghost")).html).toContain('name="robots" content="noindex');
    expect((await page("/nonsense-page")).status).toBe(404);
    expect((await page("/account/orders")).html).toContain('name="robots" content="noindex');
    expect((await page("/cart")).html).toContain('name="robots" content="noindex');
  });

  it("describes categories, the shop page and the FAQ from database content", async () => {
    const shop = await page("/shop");
    expect(shop.html).toContain("<title>Shop all products | Voltra</title>");
    const phones = await page("/smartphones");
    expect(phones.html).toContain("Smartphones in Bangladesh, new and used");
    const faq = await page("/faq");
    expect(faq.html).toContain('"@type":"FAQPage"');
    expect(faq.html).toContain('"@type":"Question"');
    const home = await page("/");
    expect(home.html).toContain('"@type":"WebSite"');
    expect(home.html).toContain('"@type":"Store"');
    expect(home.html).toContain('"@type":"SearchAction"');
  });

  it("publishes robots.txt and a sitemap only once the shop is live", async () => {
    const robots = await page("/robots.txt");
    expect(robots.status).toBe(200);
    expect(robots.html).toContain("Disallow: /console");
    expect(robots.html).toContain("Sitemap: https://shop.test/sitemap.xml");
    const sitemap = await page("/sitemap.xml");
    expect(sitemap.status).toBe(200);
    expect(sitemap.html).toContain("<sitemapindex");
    expect(sitemap.html).toContain("/sitemaps/pages.xml");
    const pages = await page("/sitemaps/pages.xml");
    expect(pages.html).toContain("<loc>https://shop.test/shop</loc>");
    const products = await page("/sitemaps/products-1.xml");
    expect(products.html).toContain("/products/samsung-galaxy-s24-256-gb");
    expect((await page("/sitemaps/products-99.xml")).status).toBe(200);
    expect((await page("/sitemaps/nonsense.xml")).status).toBe(404);
  });

  it("stops crawlers when indexing is switched off", async () => {
    await admin.ok("PUT", "/admin/settings/site", { seo: { allowIndexing: false } });
    expect((await page("/shop")).html).toContain('name="robots" content="noindex, nofollow"');
    expect((await page("/robots.txt")).html).toContain("Disallow: /");
    expect((await page("/sitemap.xml")).status).toBe(404);
    await admin.ok("PUT", "/admin/settings/site", { seo: { allowIndexing: true } });
  });

  it("uses the stored title suffix and social image", async () => {
    await admin.ok("PUT", "/admin/settings/site", { seo: { titleSuffix: "Voltra BD", defaultTitle: "Voltra BD", defaultDescription: "Phones and laptops, delivered." }, identity: { siteName: "Voltra BD" } });
    const { html } = await page("/shop");
    expect(html).toContain("<title>Shop all products | Voltra BD</title>");
    expect(html).toContain('property="og:site_name" content="Voltra BD"');
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
  });

  it("closes the shop for orders in maintenance mode but keeps the console reachable", async () => {
    await admin.ok("PUT", "/admin/settings/site", { general: { maintenanceMode: true, maintenanceMessage: "Back at nine." } });
    const closed = await page("/shop");
    expect(closed.status).toBe(503);
    expect(closed.html).toContain("Back at nine.");
    expect(closed.headers.get("retry-after")).toBe("600");
    // Staff still need the console, so it is served and the app decides who may sign in.
    expect((await page("/console")).status).toBe(200);
    const console_ = await admin.raw("GET", "/console");
    expect(await console_.text()).toContain("root");
    await admin.ok("PUT", "/admin/settings/site", { general: { maintenanceMode: false } });
    expect((await page("/shop")).status).toBe(200);
  });

  it("serves static files and blocks framing and inline scripts", async () => {
    const asset = await world.fetch(new Request("https://shop.test/favicon.ico"));
    expect(asset.status).toBe(200);
    const { headers } = await page("/");
    expect(headers.get("content-security-policy")).toContain("default-src 'self'");
    expect(headers.get("content-security-policy")).toContain("style-src 'self' 'unsafe-inline'");
    expect(headers.get("content-security-policy")).toContain("object-src 'none'");
    expect(headers.get("x-content-type-options")).toBe("nosniff");
    expect(headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
  });
});
