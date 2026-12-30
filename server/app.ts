import { Hono } from "hono";
import { hasPermission } from "../shared/domain";
import { inspectConfig, type AppEnv, type Ctx } from "./env";
import { keyedHash } from "./lib/crypto";
import { Db } from "./lib/db";
import { AppError } from "./lib/errors";
import { servePublicMedia } from "./lib/media";
import { csrfGuard, loadUser, requireStaff } from "./lib/session";
import { getSettings } from "./lib/settings";
import { DEFAULT_SETTINGS, resolvedSiteName } from "../shared/settings";
import { account, reviews, wishlist } from "./routes/account";
import { accountAuth, auth, sessionPayload, setupStatus } from "./routes/auth";
import { cart, checkout } from "./routes/checkout";
import { interaction } from "./routes/interaction";
import { uploads } from "./routes/uploads";
import { storefront } from "./routes/storefront";
import { adminCatalog } from "./routes/admin/catalog";
import { adminMarketing } from "./routes/admin/marketing";
import { adminOrders } from "./routes/admin/orders";
import { adminSite } from "./routes/admin/site";
import { adminPayments } from "./routes/admin/payments";
import { adminChats, chat } from "./routes/chat";
import { scheduleMaintenance } from "./services/maintenance";
import { renderPage, robots, sitemap } from "./seo";

const hasSecret = (c: Ctx) => (c.env.SESSION_SECRET?.trim().length ?? 0) >= 32;

/** Prepares per-request context. Browsing keeps working while sign-in secrets are still missing. */
async function prepare(c: Ctx): Promise<void> {
  if (!c.env.DB) throw new AppError(503, "NOT_CONFIGURED", "The database is not connected yet.");
  c.set("db", new Db(c.env.DB));
  c.set("ipHash", hasSecret(c) ? (await keyedHash(c.env, "ip", c.req.header("cf-connecting-ip") ?? "local")).slice(0, 32) : "unconfigured");
  c.set("user", hasSecret(c) ? await loadUser(c) : null);
}

function fail(c: Ctx, err: unknown): Response {
  if (err instanceof AppError) {
    if (err.status === 429 && err.details?.retryAfterSeconds) c.header("retry-after", String(err.details.retryAfterSeconds));
    return c.json({ error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) } }, err.status);
  }
  const message = err instanceof Error ? err.message : "unknown";
  if (/no such table|no such column/i.test(message)) return c.json({ error: { code: "NOT_MIGRATED", message: "The database is not ready. Apply the migrations and try again." } }, 503);
  // Only the route and message are logged; bodies may hold personal data.
  console.error("request failed", c.req.method, c.req.routePath, message);
  return c.json({ error: { code: "INTERNAL", message: "Something went wrong on our side. Try again in a moment." } }, 500);
}

const api = new Hono<AppEnv>().basePath("/api");
api.use("*", async (c, next) => {
  c.header("cache-control", "private, no-store");
  c.header("x-content-type-options", "nosniff");
  const upload = c.req.path === "/api/uploads";
  if (Number(c.req.header("content-length") ?? 0) > (upload ? 9 : 0.5) * 1_048_576) throw new AppError(413, "TOO_LARGE", "The request is too large.");
  // The setup check must answer even when nothing else works.
  if (c.req.path !== "/api/setup-status") await prepare(c);
  await next();
});
api.use("*", csrfGuard);

/** Readable by anyone until the first administrator exists. It reports presence, never values. */
api.get("/setup-status", async (c) => {
  try { await prepare(c); } catch { /* reported as not configured below */ }
  if (!c.env.DB) {
    return c.json({ complete: false, pendingMigrations: [], config: inspectConfig(c.env, false), emailSender: false, production: true, signedIn: false });
  }
  return setupStatus(c);
});

api.route("/auth", auth);
api.route("/account", accountAuth);
api.route("/", account);
api.route("/", wishlist);
api.route("/", reviews);
api.route("/", cart);
api.route("/", checkout);
api.route("/", interaction);
api.route("/", storefront);
api.route("/", chat);
api.route("/", uploads);

// One console, one guard. Each route inside still checks the exact permission it needs.
api.use("/admin/*", async (c, next) => {
  requireStaff(c);
  await next();
});
for (const router of [adminSite, adminCatalog, adminOrders, adminMarketing, adminPayments, adminChats]) api.route("/admin", router);

api.get("/session", async (c) => c.json(await sessionPayload(c)));

api.all("*", () => { throw new AppError(404, "NOT_FOUND", "This address does not exist."); });
api.onError((err, c) => fail(c, err));

export const app = new Hono<AppEnv>();
app.route("/", api);
app.get("/media/*", (c) => servePublicMedia(c.env, c.req.raw, c.req.path.slice("/media/".length)));
/**
 * The installed-app name and colours follow Site Settings. The static manifest is only a fallback
 * for the case where the database cannot be read at all.
 */
app.get("/manifest.webmanifest", async (c) => {
  let settings = DEFAULT_SETTINGS;
  try { await prepare(c); settings = await getSettings(c.var.db); } catch { /* fall back to the shipped defaults */ }
  const site = settings.site;
  const siteName = resolvedSiteName(site);
  const appIcon = site.identity.appIconAssetId ? `/api/media/asset/${site.identity.appIconAssetId}` : "";
  const manifest = {
    id: "/",
    name: siteName,
    short_name: siteName.slice(0, 12),
    description: site.seo.defaultDescription,
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: site.appearance.paperColor,
    theme_color: site.appearance.inkColor,
    lang: "en",
    categories: ["shopping"],
    icons: appIcon
      ? [{ src: appIcon, sizes: "any", type: "image/png" }]
      : [
        { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
        { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    shortcuts: [{ name: "Track an order", url: "/track-order" }, { name: "Cart", url: "/cart" }],
  };
  return new Response(JSON.stringify(manifest), { headers: { "content-type": "application/manifest+json; charset=utf-8", "cache-control": "public, max-age=300" } });
});

app.get("/robots.txt", async (c) => { await prepare(c); return robots(c); });
app.get("/sitemap.xml", async (c) => { await prepare(c); return sitemap(c, null); });
app.get("/sitemaps/:part", async (c) => { await prepare(c); return sitemap(c, c.req.param("part")); });
app.get("*", async (c) => {
  try {
    await prepare(c);
    scheduleMaintenance(c);
  } catch (err) {
    if (!(err instanceof AppError)) console.error("page context failed", err instanceof Error ? err.message : "unknown");
  }
  return renderPage(c);
});
app.onError((err, c) => fail(c, err));

/** Exported so tests and the health check can prove the two settings pages stay separate. */
export const consolePermission = (c: Ctx) => hasPermission(c.var.user?.permissions, "dashboard.view") || Boolean(c.var.user?.permissions?.length);
export { getSettings };
