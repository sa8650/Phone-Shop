// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";

/**
 * A rendering smoke test. It does not try to be a browser test suite: it proves that the shell, the
 * providers and the top-level screens mount and paint without throwing, using payloads captured
 * from the real API (see tests/fixtures). Server behaviour itself is covered by the other suites.
 */

const fixture = (name: string): unknown => JSON.parse(readFileSync(`${process.cwd()}/tests/fixtures/${name}.json`, "utf8")) as unknown;

const siteSettings = fixture("site-settings");
const shopSettings = fixture("shop-settings");
const products = fixture("products");
const productDetail = fixture("product-detail");
const home = fixture("home");

const sessionPayload = {
  user: { id: "usr_test", email: "owner@shop.test", fullName: "Shop Owner", phone: null, permissions: ["*"], roleName: "Owner (super administrator)", preferredDistrict: "Dhaka" },
  csrfToken: "test-csrf-token",
  site: {
    name: "Voltra", tagline: "Phones, laptops and gadgets", logo: null, favicon: null, appIcon: null,
    colors: { brand: "#1f3cff", accent: "#c9f24d", ink: "#0d1014", paper: "#f7f7f4", radius: 14 },
    headerLayout: "split", footerTone: "dark", showConditionBadges: true,
    navigation: { header: [{ label: "Shop", href: "/shop" }], footer: [], announcement: { enabled: true, text: "Free delivery in Dhaka", link: "/delivery", tone: "brand", position: 0 } },
    seo: { defaultTitle: "Voltra", defaultDescription: "Phones and laptops, new and used.", allowIndexing: true, titleSuffix: "Voltra" },
    general: { maintenanceMode: false, maintenanceMessage: "", signupEnabled: true },
  },
  shop: {
    legalName: "Voltra Electronics", address: "Dhanmondi, Dhaka", phone: "01712345678", supportEmail: "help@shop.test",
    openingHours: "10am to 8pm", serviceHours: "10am to 8pm",
    currency: { code: "BDT", symbol: "৳", decimals: 0 },
    tax: { enabled: false, label: "VAT", percent: 0, included: true },
    payments: { enabled: [{ id: "cod", label: "Cash on delivery" }], instructions: {}, accounts: {}, advanceMode: "none", advanceAmount: 0, codFee: 0, verificationNote: "", allowProof: true },
    delivery: { pickup: { enabled: false, location: "", hours: "", instructions: "" }, estimate: { minDays: 1, maxDays: 4 } },
    orders: { allowCustomerCancel: true },
    afterSales: { returnWindowDays: 7, newWarrantyMonths: 12, usedWarrantyDays: 30, replacementWithinDays: 3 },
    policyNotes: {},
  },
  counts: { cart: 1, wishlist: 2, notifications: 0, orders: 1 },
};

const dashboard = {
  range: { key: "7d", from: Date.now() - 6 * 86400000, to: Date.now(), label: "Last 7 days", days: 7 },
  totals: { revenue: 9500000, orders: 2, pending: 1, completed: 1, customers: 3, newCustomers: 1, averageOrder: 4750000, returns: 0, cancelled: 0, refunded: 0 },
  series: [{ day: "2026-12-28", orders: 1, revenue: 4500000 }, { day: "2026-12-29", orders: 1, revenue: 5000000 }],
  bestProducts: [{ id: "prd_1", name: "iPhone 14 Pro", slug: "iphone-14-pro", units: 1, revenue: 9000000 }],
  categories: [{ name: "Smartphones", slug: "smartphones", units: 1, revenue: 9000000 }],
  lowStock: [{ id: "var_1", name: "iPhone 14 Pro", variant: "256 GB", sku: "IP14P", stock: 2, threshold: 3 }],
  outOfStock: [],
  paymentMethods: [{ method: "cod", label: "Cash on delivery", orders: 2, amount: 9500000 }],
  counts: { products: 1, drafts: 0, reviewsPending: 0, messagesNew: 0, paymentsToVerify: 0, returnsOpen: 0 },
  recentOrders: [{ id: "ord_1", order_number: "VL-1", customer_name: "Nusrat Jahan", status: "delivered", statusLabel: "Delivered", total_minor: 9000000, created_at: Date.now(), payment_status: "cod_due" }],
  pendingMigrations: [],
};

const routes: [string, unknown][] = [
  ["/api/session", sessionPayload],
  ["/api/home", home],
  ["/api/admin/dashboard", dashboard],
  ["/api/admin/notifications", { notifications: [], unread: 0 }],
  ["/api/admin/settings/site", siteSettings],
  ["/api/admin/settings/shop", shopSettings],
  ["/api/products/iphone-14-pro-256-gb-used", productDetail],
  ["/api/products", products],
  ["/api/wishlist", { items: [], guest: false }],
];

let failures: string[] = [];

function body(): string { return document.body.textContent ?? ""; }

let root: Root | null = null;
let host: HTMLDivElement;

beforeAll(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = ((query: string) => ({
    matches: false, media: query, onchange: null,
    addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  window.scrollTo = () => undefined;
  Element.prototype.scrollIntoView = () => undefined;
});

beforeEach(() => {
  failures = [];
  const onError = (event: ErrorEvent) => { failures.push(String(event.message)); };
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", (event) => { failures.push(String((event as PromiseRejectionEvent).reason)); });
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.pathname : input.url;
    const path = raw.replace(/^https?:\/\/[^/]+/, "").split("?")[0]!;
    const match = routes.find(([route]) => route === path);
    if (match) return new Response(JSON.stringify(match[1]), { status: 200, headers: { "content-type": "application/json" } });
    return new Response(JSON.stringify({ error: { code: "NOT_IN_SMOKE_TEST", message: "This endpoint is not part of the smoke test." } }), { status: 404, headers: { "content-type": "application/json" } });
  }));
  document.body.innerHTML = '<div id="root"></div>';
  host = document.getElementById("root") as HTMLDivElement;
});

afterEach(() => {
  act(() => { root?.unmount(); });
  root = null;
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

async function render(path: string): Promise<string> {
  window.history.pushState({}, "", path);
  await act(async () => {
    root = createRoot(host);
    root.render(<App />);
  });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 80)); });
  return body();
}

describe("the app mounts", () => {
  it("renders the storefront home page from live homepage content", async () => {
    const text = await render("/");
    expect(text).toContain("Voltra");
    expect(text).toContain("Free delivery in Dhaka");
    expect(text.length).toBeGreaterThan(500);
    expect(failures).toEqual([]);
  });

  it("renders the catalogue with the real facet payload", async () => {
    const text = await render("/shop");
    expect(text).toContain("iPhone 14 Pro 256 GB (used)");
    expect(text).toContain("Smartphones");
    expect(failures).toEqual([]);
  });

  it("renders a product page with variants and specs", async () => {
    const text = await render("/products/iphone-14-pro-256-gb-used");
    expect(text).toContain("iPhone 14 Pro 256 GB (used)");
    expect(text).toContain("Specifications");
    expect(failures).toEqual([]);
  });

  it("renders the console dashboard for staff", async () => {
    const text = await render("/console");
    expect(text).toContain("Dashboard");
    expect(text).toContain("Revenue");
    expect(text).toContain("VL-1");
    expect(failures).toEqual([]);
  });

  it("renders the console settings screens", async () => {
    const text = await render("/console/settings");
    expect(text).toContain("Settings");
    expect(text).toContain("Identity");
    expect(text).toContain("Voltra");
    expect(failures).toEqual([]);
  });

  it("renders the account pages for a signed-in customer", async () => {
    const text = await render("/account");
    expect(text).toContain("Shop Owner");
    expect(text).toContain("Overview");
    expect(failures).toEqual([]);
  });
});

describe("layout and controls", () => {
  it("uses compact, contained product images in a two-column phone grid", async () => {
    await render("/shop");
    const card = document.querySelector("main article")!;
    const grid = card.parentElement!;
    expect(grid.className).toContain("grid-cols-2");
    const image = card.querySelector("img, .size-full")!;
    expect(image.className).toContain("object-contain");
    const frame = image.parentElement!;
    expect(frame.className).toContain("h-28");
    expect(frame.className).toContain("sm:h-36");
  });

  it("offers the theme in the desktop header and in the mobile menu", async () => {
    await render("/");
    const header = document.querySelector("header")!;
    expect(header.querySelector('button[aria-haspopup="menu"]')).toBeTruthy();
    const open = header.querySelector<HTMLButtonElement>('button[aria-label="Open menu"]')!;
    await act(async () => { open.click(); });
    const group = document.querySelector('[role="radiogroup"][aria-label="Colour theme"]');
    expect(group, "the mobile drawer has its own theme control").toBeTruthy();
    expect(group!.querySelectorAll('[role="radio"]')).toHaveLength(3);
  });

  it("scrolls the console sidebar and the content independently", async () => {
    await render("/console");
    const aside = document.querySelector("aside")!;
    expect(aside.className).toContain("overflow-y-auto");
    expect(aside.className).toContain("lg:h-dvh");
    const main = document.querySelector("main")!;
    expect(main.className).toContain("lg:overflow-y-auto");
    const pane = main.parentElement!;
    expect(pane.className).toContain("lg:h-dvh");
    expect(pane.className).toContain("lg:overflow-hidden");
  });
});

describe("every screen survives a failing endpoint", () => {
  const consoleRoutes = [
    "/console", "/console/orders", "/console/payments", "/console/returns", "/console/products", "/console/inventory",
    "/console/categories", "/console/brands", "/console/reviews", "/console/coupons", "/console/banners",
    "/console/homepage", "/console/analytics", "/console/customers", "/console/messages", "/console/newsletter",
    "/console/staff", "/console/pages", "/console/faqs", "/console/settings", "/console/health", "/console/audit",
  ];
  for (const path of consoleRoutes) {
    it(`mounts ${path}`, async () => {
      const text = await render(path);
      expect(text.length).toBeGreaterThan(40);
      expect(failures).toEqual([]);
    });
  }

  it("mounts every customer account tab", async () => {
    for (const tab of ["overview", "orders", "addresses", "reviews", "notifications", "security"]) {
      const text = await render(`/account/${tab}`);
      expect(text.length).toBeGreaterThan(40);
      expect(failures).toEqual([]);
      act(() => { root?.unmount(); });
      root = null;
    }
  });

  it("mounts the cart, checkout, wishlist, compare and info pages", async () => {
    for (const path of ["/cart", "/checkout", "/wishlist", "/compare", "/faq", "/warranty", "/track-order", "/login"]) {
      const text = await render(path);
      expect(text.length).toBeGreaterThan(40);
      expect(failures).toEqual([]);
      act(() => { root?.unmount(); });
      root = null;
    }
  });
});
