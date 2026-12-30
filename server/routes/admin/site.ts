import { Hono } from "hono";
import { z } from "zod";
import { EMAIL_TEMPLATES, LOCKED_TEMPLATES, type EmailTemplateKey } from "../../../shared/email-templates";
import { PERMISSIONS, USER_STATUS_LABEL, ORDER_STATUS_LABEL, hasPermission } from "../../../shared/domain";
import { SHOP_SETTING_SECTIONS, SITE_SETTING_SECTIONS, type ShopSettings, type SiteSettings } from "../../../shared/settings";
import type { AppEnv } from "../../env";
import { inspectConfig, isProduction } from "../../env";
import { newId } from "../../lib/crypto";
import { likeTerm, readPage, paged } from "../../lib/db";
import { checkEmail, emailGap, sendEmail, templates } from "../../lib/email";
import { AppError, badRequest, notFound } from "../../lib/errors";
import { pendingMigrations } from "../../lib/migrations";
import { auditStmt } from "../../lib/notify";
import { requirePermission, requireStaff } from "../../lib/session";
import { clearSettingsCache, getSettings, saveSettings, type DeepPartial } from "../../lib/settings";
import { email as emailField, optionalPhone, readBody, text } from "../../lib/validate";
import { overview, readRange } from "../../services/stats";

export const adminSite = new Hono<AppEnv>();

// ------------------------------------------------------------------ dashboard

adminSite.get("/dashboard", async (c) => {
  requirePermission(c, "dashboard.view");
  const range = readRange(c.req.query());
  const [data, recent, setup] = await Promise.all([
    overview(c.var.db, range),
    c.var.db.all<{ id: string; order_number: string; customer_name: string; status: string; total_minor: number; created_at: number; payment_status: string }>(
      "SELECT id, order_number, customer_name, status, total_minor, created_at, payment_status FROM orders ORDER BY created_at DESC LIMIT 8"),
    pendingMigrations(c.var.db),
  ]);
  return c.json({ ...data, recentOrders: recent.map((r) => ({ ...r, statusLabel: ORDER_STATUS_LABEL[r.status as keyof typeof ORDER_STATUS_LABEL] ?? r.status })), pendingMigrations: setup });
});

adminSite.get("/analytics", async (c) => {
  requirePermission(c, "dashboard.view");
  return c.json(await overview(c.var.db, readRange(c.req.query())));
});

// ------------------------------------------------------------------ customers

adminSite.get("/customers", async (c) => {
  requirePermission(c, "customers.view");
  const query = c.req.query();
  const page = readPage(query, 20, 60);
  const clauses = ["1 = 1"];
  const params: (string | number)[] = [];
  if (query.q) {
    const term = likeTerm(query.q);
    clauses.push("(u.full_name LIKE ? ESCAPE '\\' OR u.email LIKE ? ESCAPE '\\' OR u.phone LIKE ? ESCAPE '\\')");
    params.push(term, term, term);
  }
  if (query.status) { clauses.push("u.status = ?"); params.push(query.status); }
  const where = clauses.join(" AND ");
  const rows = await c.var.db.all<{ id: string; full_name: string; email: string; phone: string | null; status: string; created_at: number; email_verified_at: number | null; orders: number; spent: number; last_order: number | null }>(
    `SELECT u.id, u.full_name, u.email, u.phone, u.status, u.created_at, u.email_verified_at,
            (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) orders,
            (SELECT COALESCE(SUM(total_minor),0) FROM orders o WHERE o.user_id = u.id AND o.status NOT IN ('cancelled','refunded')) spent,
            (SELECT MAX(created_at) FROM orders o WHERE o.user_id = u.id) last_order
     FROM users u WHERE ${where} ORDER BY u.created_at DESC LIMIT ? OFFSET ?`, ...params, page.pageSize, page.offset);
  const total = (await c.var.db.one<{ n: number }>(`SELECT COUNT(*) n FROM users u WHERE ${where}`, ...params))?.n ?? 0;
  return c.json({ ...paged(rows, total, page), statuses: USER_STATUS_LABEL });
});

adminSite.get("/customers/:id", async (c) => {
  requirePermission(c, "customers.view");
  const id = c.req.param("id");
  const user = await c.var.db.one<{ id: string; full_name: string; email: string; phone: string | null; status: string; status_reason: string; internal_note: string; created_at: number; last_login_at: number | null; marketing_opt_in: number; role: string | null }>(
    `SELECT u.id, u.full_name, u.email, u.phone, u.status, u.status_reason, u.internal_note, u.created_at, u.last_login_at, u.marketing_opt_in, r.name role
     FROM users u LEFT JOIN admin_members m ON m.user_id = u.id LEFT JOIN admin_roles r ON r.id = m.role_id WHERE u.id = ?`, id);
  if (!user) throw notFound("That customer");
  const [orders, addresses, reviews, messages] = await Promise.all([
    c.var.db.all<{ id: string; order_number: string; status: string; total_minor: number; created_at: number; payment_status: string }>(
      "SELECT id, order_number, status, total_minor, created_at, payment_status FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 30", id),
    c.var.db.all("SELECT id, label, district, area, is_default FROM user_addresses WHERE user_id = ?", id),
    c.var.db.all<{ id: string; product: string; rating: number; status: string; created_at: number }>(
      "SELECT r.id, p.name product, r.rating, r.status, r.created_at FROM reviews r JOIN products p ON p.id = r.product_id WHERE r.user_id = ? ORDER BY r.created_at DESC", id),
    c.var.db.all<{ id: string; subject: string; status: string; created_at: number }>("SELECT id, subject, status, created_at FROM contact_messages WHERE user_id = ? ORDER BY created_at DESC LIMIT 20", id),
  ]);
  return c.json({ customer: user, orders, addresses, reviews, messages, statuses: USER_STATUS_LABEL });
});

adminSite.post("/customers/:id/status", async (c) => {
  requirePermission(c, "customers.manage");
  const input = await readBody(c, z.object({ status: z.enum(["active", "suspended", "closed"]), reason: z.string().trim().max(300).optional().default(""), note: z.string().trim().max(300).optional().default("") }));
  const id = c.req.param("id");
  if (id === c.var.user!.id) throw badRequest("You cannot change your own account status.", "SELF");
  const target = await c.var.db.one<{ permissions: string | null }>(
    "SELECT r.permissions FROM admin_members m JOIN admin_roles r ON r.id = m.role_id WHERE m.user_id = ?", id);
  if (target?.permissions?.includes("*")) throw badRequest("A super administrator cannot be suspended here. Remove their role first.", "TARGET_OWNER");
  const now = Date.now();
  await c.var.db.batch([
    c.var.db.stmt("UPDATE users SET status = ?, status_reason = ?, internal_note = ?, updated_at = ? WHERE id = ?", input.status, input.reason, input.note, now, id),
    ...(input.status === "active" ? [] : [c.var.db.stmt("UPDATE user_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL", now, id)]),
    auditStmt(c, "customer.status", "user", id, `Customer marked ${input.status}`, { reason: input.reason }),
  ]);
  return c.json({ ok: true });
});

// -------------------------------------------------------------------- content

adminSite.get("/pages", async (c) => {
  requirePermission(c, "content.manage");
  const rows = await c.var.db.all<{ slug: string; title: string; body: string; meta_title: string; meta_description: string; is_published: number; updated_at: number }>(
    "SELECT slug, title, body, meta_title, meta_description, is_published, updated_at FROM content_pages ORDER BY slug");
  return c.json({ pages: rows });
});

adminSite.put("/pages/:slug", async (c) => {
  requirePermission(c, "content.manage");
  const input = await readBody(c, z.object({
    title: text("Title", 2, 120),
    body: text("Page content", 20, 20000),
    metaTitle: z.string().trim().max(70).optional().default(""),
    metaDescription: z.string().trim().max(170).optional().default(""),
    isPublished: z.boolean().optional().default(true),
  }));
  const slug = c.req.param("slug");
  if (!(await c.var.db.one("SELECT 1 FROM content_pages WHERE slug = ?", slug))) throw notFound("That page");
  await c.var.db.batch([
    c.var.db.stmt("UPDATE content_pages SET title = ?, body = ?, meta_title = ?, meta_description = ?, is_published = ?, updated_by = ?, updated_at = ? WHERE slug = ?",
      input.title, input.body, input.metaTitle, input.metaDescription, input.isPublished, c.var.user!.id, Date.now(), slug),
    auditStmt(c, "page.update", "page", slug, `Page ${slug} updated`, {}),
  ]);
  return c.json({ ok: true });
});

adminSite.get("/faqs", async (c) => {
  requirePermission(c, "content.manage");
  return c.json({ faqs: await c.var.db.all("SELECT id, question, answer, topic, position, is_published FROM faqs ORDER BY position, created_at") });
});

const faqSchema = z.object({
  question: text("Question", 5, 200), answer: text("Answer", 10, 2000),
  topic: z.string().trim().max(40).optional().default("Ordering"),
  position: z.number().int().min(0).max(999).optional().default(0),
  isPublished: z.boolean().optional().default(true),
});

adminSite.post("/faqs", async (c) => {
  requirePermission(c, "content.manage");
  const input = await readBody(c, faqSchema);
  const now = Date.now();
  await c.var.db.run("INSERT INTO faqs (id, question, answer, topic, position, is_published, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)",
    newId("faq"), input.question, input.answer, input.topic, input.position, input.isPublished, now, now);
  return c.json({ ok: true }, 201);
});

adminSite.put("/faqs/:id", async (c) => {
  requirePermission(c, "content.manage");
  const input = await readBody(c, faqSchema);
  await c.var.db.run("UPDATE faqs SET question = ?, answer = ?, topic = ?, position = ?, is_published = ?, updated_at = ? WHERE id = ?",
    input.question, input.answer, input.topic, input.position, input.isPublished, Date.now(), c.req.param("id"));
  return c.json({ ok: true });
});

adminSite.delete("/faqs/:id", async (c) => {
  requirePermission(c, "content.manage");
  await c.var.db.run("DELETE FROM faqs WHERE id = ?", c.req.param("id"));
  return c.json({ ok: true });
});

// ------------------------------------------------------------------- messages

adminSite.get("/messages", async (c) => {
  requirePermission(c, "messages.manage");
  const status = c.req.query("status") ?? "all";
  const rows = await c.var.db.all<{ id: string; name: string; email: string; phone: string; subject: string; message: string; order_number: string; topic: string; status: string; created_at: number; handled_by: string | null }>(
    "SELECT id, name, email, phone, subject, message, order_number, topic, status, created_at, handled_by FROM contact_messages WHERE (? = 'all' OR status = ?) ORDER BY created_at DESC LIMIT 100", status, status);
  return c.json({ messages: rows });
});

adminSite.post("/messages/:id/status", async (c) => {
  requirePermission(c, "messages.manage");
  const input = await readBody(c, z.object({ status: z.enum(["new", "open", "closed"]), note: z.string().trim().max(500).optional().default("") }));
  await c.var.db.run("UPDATE contact_messages SET status = ?, internal_note = ?, handled_by = ?, updated_at = ? WHERE id = ?",
    input.status, input.note, c.var.user!.id, Date.now(), c.req.param("id"));
  return c.json({ ok: true });
});

adminSite.post("/messages/:id/reply", async (c) => {
  requirePermission(c, "messages.manage");
  const input = await readBody(c, z.object({ reply: text("Reply", 10, 3000) }));
  const message = await c.var.db.one<{ id: string; name: string; email: string; subject: string }>("SELECT id, name, email, subject FROM contact_messages WHERE id = ?", c.req.param("id"));
  if (!message) throw notFound("That message");
  const result = await sendEmail(c, { to: message.email, template: templates.contactReply(message.name, message.subject, input.reply), replyTo: { email: (await getSettings(c.var.db)).shop.business.supportEmail || message.email, name: (await getSettings(c.var.db)).shop.business.legalName || "Shop" } });
  if (!result.sent) throw new AppError(503, "EMAIL_FAILED", result.error ?? "The reply could not be emailed.");
  await c.var.db.run("UPDATE contact_messages SET status = 'closed', handled_by = ?, updated_at = ? WHERE id = ?", c.var.user!.id, Date.now(), message.id);
  return c.json({ ok: true });
});

adminSite.get("/newsletter", async (c) => {
  requirePermission(c, "newsletter.manage");
  return c.json({ subscribers: await c.var.db.all("SELECT id, email, status, source, created_at FROM newsletter_subscribers ORDER BY created_at DESC LIMIT 500") });
});

adminSite.delete("/newsletter/:id", async (c) => {
  requirePermission(c, "newsletter.manage");
  await c.var.db.run("DELETE FROM newsletter_subscribers WHERE id = ?", c.req.param("id"));
  return c.json({ ok: true });
});

// ---------------------------------------------------------------------- staff

adminSite.get("/roles", async (c) => {
  requirePermission(c, "staff.manage");
  const [roles, members] = await Promise.all([
    c.var.db.all<{ id: string; name: string; description: string; permissions: string; is_system: number }>("SELECT id, name, description, permissions, is_system FROM admin_roles ORDER BY is_system DESC, name"),
    c.var.db.all<{ user_id: string; full_name: string; email: string; role_id: string; role: string; created_at: number; last_login_at: number | null }>(
      `SELECT m.user_id, u.full_name, u.email, m.role_id, r.name role, m.created_at, u.last_login_at FROM admin_members m JOIN users u ON u.id = m.user_id JOIN admin_roles r ON r.id = m.role_id ORDER BY m.created_at`),
  ]);
  return c.json({
    roles: roles.map((r) => ({ ...r, permissions: JSON.parse(r.permissions) as string[] })),
    members, permissions: PERMISSIONS,
  });
});

adminSite.post("/roles", async (c) => {
  requirePermission(c, "staff.manage");
  const input = await readBody(c, z.object({
    name: text("Role name", 2, 60), description: z.string().trim().max(200).optional().default(""),
    permissions: z.array(z.string().max(40)).max(40),
  }));
  const unknown = input.permissions.filter((p) => !Object.hasOwn(PERMISSIONS, p));
  if (unknown.length) throw badRequest(`Unknown permission: ${unknown[0]}`, "PERMISSION");
  const now = Date.now();
  await c.var.db.run("INSERT INTO admin_roles (id, name, description, permissions, is_system, created_at, updated_at) VALUES (?,?,?,?,0,?,?)",
    newId("rol"), input.name, input.description, JSON.stringify(input.permissions), now, now);
  return c.json({ ok: true }, 201);
});

adminSite.put("/roles/:id", async (c) => {
  requirePermission(c, "staff.manage");
  const input = await readBody(c, z.object({
    name: text("Role name", 2, 60), description: z.string().trim().max(200).optional().default(""),
    permissions: z.array(z.string().max(40)).max(40),
  }));
  const role = await c.var.db.one<{ is_system: number }>("SELECT is_system FROM admin_roles WHERE id = ?", c.req.param("id"));
  if (!role) throw notFound("That role");
  if (role.is_system && c.req.param("id") === "role_owner") throw badRequest("The owner role always keeps every permission.", "OWNER_ROLE");
  const unknown = input.permissions.filter((p) => !Object.hasOwn(PERMISSIONS, p));
  if (unknown.length) throw badRequest(`Unknown permission: ${unknown[0]}`, "PERMISSION");
  await c.var.db.run("UPDATE admin_roles SET name = ?, description = ?, permissions = ?, updated_at = ? WHERE id = ?",
    input.name, input.description, JSON.stringify(input.permissions), Date.now(), c.req.param("id"));
  await c.var.db.batch([auditStmt(c, "role.update", "role", c.req.param("id"), `Role ${input.name} updated`, { permissions: input.permissions })]);
  return c.json({ ok: true });
});

adminSite.post("/staff", async (c) => {
  requirePermission(c, "staff.manage");
  const input = await readBody(c, z.object({ email: emailField, roleId: z.string().trim().max(60), fullName: z.string().trim().max(100).optional().default(""), phone: optionalPhone }));
  const role = await c.var.db.one("SELECT 1 FROM admin_roles WHERE id = ?", input.roleId);
  if (!role) throw notFound("That role");
  let user = await c.var.db.one<{ id: string; full_name: string }>("SELECT id, full_name FROM users WHERE email = ?", input.email);
  if (!user) {
    // The person registers normally. Nothing is created with a password the owner would have to share.
    throw new AppError(404, "NO_ACCOUNT", "That email does not have an account yet. Ask the person to register first, then add the role.");
  }
  await c.var.db.run("INSERT INTO admin_members (user_id, role_id, granted_by, created_at) VALUES (?,?,?,?) ON CONFLICT (user_id) DO UPDATE SET role_id = excluded.role_id",
    user.id, input.roleId, c.var.user!.id, Date.now());
  await c.var.db.batch([auditStmt(c, "staff.grant", "user", user.id, `${input.email} given role ${input.roleId}`, { roleId: input.roleId })]);
  return c.json({ ok: true });
});

adminSite.delete("/staff/:userId", async (c) => {
  requirePermission(c, "staff.manage");
  if (c.req.param("userId") === c.var.user!.id) throw badRequest("You cannot remove your own access.", "SELF");
  const owners = await c.var.db.one<{ n: number }>("SELECT COUNT(*) n FROM admin_members WHERE role_id = 'role_owner'");
  const target = await c.var.db.one<{ role_id: string }>("SELECT role_id FROM admin_members WHERE user_id = ?", c.req.param("userId"));
  if (!target) throw notFound("That staff member");
  if (target.role_id === "role_owner" && (owners?.n ?? 0) <= 1) throw badRequest("Keep at least one owner, or nobody can manage the shop.", "LAST_OWNER");
  await c.var.db.run("DELETE FROM admin_members WHERE user_id = ?", c.req.param("userId"));
  await c.var.db.batch([auditStmt(c, "staff.revoke", "user", c.req.param("userId"), "Staff access removed", {})]);
  return c.json({ ok: true });
});

// ------------------------------------------------------------------- settings

/** Only the sections that belong to this page may be written, and nothing else. */
function pickSections(body: unknown, allowed: readonly string[], otherPage: string): Record<string, unknown> {
  if (!body || typeof body !== "object") throw badRequest("The settings could not be read.");
  const patch: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(body as Record<string, unknown>)) {
    if (!allowed.includes(key)) {
      throw new AppError(422, "SETTINGS_OWNERSHIP", `${key} belongs to ${otherPage}. It cannot be changed from this page.`, { fields: { [key]: `This field is managed in ${otherPage}.` } });
    }
    patch[key] = value;
  }
  return patch;
}

const isHex = (value: string): boolean => /^#[0-9a-f]{6}$/i.test(value);
const checkColors = (site: DeepPartial<SiteSettings>): void => {
  const appearance = site.appearance;
  if (!appearance) return;
  for (const key of ["brandColor", "accentColor", "inkColor", "paperColor"] as const) {
    const value = appearance[key];
    if (value !== undefined && !isHex(value)) throw new AppError(422, "VALIDATION", "Colours use six-digit hex values such as #1f3cff.", { fields: { [`appearance.${key}`]: "Use a hex colour such as #1f3cff." } });
  }
};

adminSite.get("/settings/site", async (c) => {
  requirePermission(c, "settings.site");
  const { site } = await getSettings(c.var.db, true);
  const email = await checkEmail(c);
  return c.json({
    site, email,
    templates: Object.entries(EMAIL_TEMPLATES).map(([key, value]) => ({ key, ...value, locked: LOCKED_TEMPLATES.includes(key as EmailTemplateKey) })),
    brandEmailMissing: !site.email.senderEmail,
  });
});

/** The shop's name is shown everywhere, so a blank one is refused instead of being saved. */
function checkIdentity(identity: DeepPartial<SiteSettings>["identity"]): void {
  if (!identity || identity.siteName === undefined) return;
  const name = typeof identity.siteName === "string" ? identity.siteName.trim() : "";
  if (!name) {
    throw new AppError(422, "VALIDATION", "Enter the shop's name. It appears in the header, the page title and every email.", { fields: { "identity.siteName": "Enter the shop's name." } });
  }
  if (name.length > 80) {
    throw new AppError(422, "VALIDATION", "Keep the shop's name under 80 characters.", { fields: { "identity.siteName": "Keep this under 80 characters." } });
  }
  identity.siteName = name;
}

adminSite.put("/settings/site", async (c) => {
  const user = requirePermission(c, "settings.site");
  const body = await c.req.json().catch(() => null);
  const patch = pickSections(body, SITE_SETTING_SECTIONS, "Shop Settings") as DeepPartial<SiteSettings>;
  checkIdentity(patch.identity);
  checkColors(patch);
  if (patch.email?.senderEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(patch.email.senderEmail)) {
    throw new AppError(422, "VALIDATION", "Enter a valid sender address.", { fields: { "email.senderEmail": "Enter a valid sender address." } });
  }
  if (patch.appearance?.cornerRadius !== undefined && (patch.appearance.cornerRadius < 0 || patch.appearance.cornerRadius > 28)) {
    throw new AppError(422, "VALIDATION", "The corner radius must be between 0 and 28 pixels.", { fields: { "appearance.cornerRadius": "Choose between 0 and 28." } });
  }
  await saveSettings(c.var.db, "site", patch, user.id);
  clearSettingsCache();
  await c.var.db.batch([auditStmt(c, "settings.site", "settings", "site", "Site Settings updated", { sections: Object.keys(patch) })]);
  return c.json({ ok: true, site: (await getSettings(c.var.db, true)).site });
});

adminSite.get("/settings/shop", async (c) => {
  requirePermission(c, "settings.shop");
  const { shop } = await getSettings(c.var.db, true);
  const [zones, pending] = await Promise.all([
    c.var.db.all("SELECT id, name, division, district, fee_minor, free_over_minor, min_days, max_days, instructions, position, is_active FROM delivery_zones ORDER BY position"),
    pendingMigrations(c.var.db),
  ]);
  return c.json({ shop, zones, pendingMigrations: pending });
});

adminSite.put("/settings/shop", async (c) => {
  const user = requirePermission(c, "settings.shop");
  const body = await c.req.json().catch(() => null);
  const patch = pickSections(body, SHOP_SETTING_SECTIONS, "Site Settings") as DeepPartial<ShopSettings>;
  if (patch.pricing?.taxPercent !== undefined && (patch.pricing.taxPercent < 0 || patch.pricing.taxPercent > 50)) {
    throw new AppError(422, "VALIDATION", "The tax percentage must be between 0 and 50.", { fields: { "pricing.taxPercent": "Choose between 0 and 50." } });
  }
  if (patch.payments?.partialAdvanceMinPercent !== undefined && (patch.payments.partialAdvanceMinPercent < 1 || patch.payments.partialAdvanceMinPercent > 100)) {
    throw new AppError(422, "VALIDATION", "The advance share must be between 1 and 100 percent.", { fields: { "payments.partialAdvanceMinPercent": "Choose between 1 and 100." } });
  }
  await saveSettings(c.var.db, "shop", patch, user.id);
  clearSettingsCache();
  await c.var.db.batch([auditStmt(c, "settings.shop", "settings", "shop", "Shop Settings updated", { sections: Object.keys(patch) })]);
  return c.json({ ok: true, shop: (await getSettings(c.var.db, true)).shop });
});

// ------------------------------------------------------------------- delivery

adminSite.get("/zones", async (c) => {
  requirePermission(c, "settings.shop");
  return c.json({ zones: await c.var.db.all("SELECT id, name, division, district, fee_minor, free_over_minor, min_days, max_days, instructions, position, is_active FROM delivery_zones ORDER BY position") });
});

const zoneSchema = z.object({
  name: text("Zone name", 2, 60),
  district: z.string().trim().max(40).optional().default(""),
  fee: z.number().int().min(0).max(1_000_000),
  freeOver: z.number().int().min(0).max(20_000_000_00).nullable().optional().default(null),
  minDays: z.number().int().min(0).max(60).optional().default(1),
  maxDays: z.number().int().min(0).max(90).optional().default(3),
  instructions: z.string().trim().max(300).optional().default(""),
  position: z.number().int().min(0).max(999).optional().default(0),
  isActive: z.boolean().optional().default(true),
});

adminSite.post("/zones", async (c) => {
  requirePermission(c, "settings.shop");
  const input = await readBody(c, zoneSchema);
  if (input.maxDays < input.minDays) throw badRequest("The longest estimate cannot be shorter than the shortest.", "DAYS");
  const now = Date.now();
  await c.var.db.run("INSERT INTO delivery_zones (id, name, district, fee_minor, free_over_minor, min_days, max_days, instructions, position, is_active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    newId("zon"), input.name, input.district, input.fee, input.freeOver, input.minDays, input.maxDays, input.instructions, input.position, input.isActive, now, now);
  return c.json({ ok: true }, 201);
});

adminSite.put("/zones/:id", async (c) => {
  requirePermission(c, "settings.shop");
  const input = await readBody(c, zoneSchema);
  if (input.maxDays < input.minDays) throw badRequest("The longest estimate cannot be shorter than the shortest.", "DAYS");
  await c.var.db.run("UPDATE delivery_zones SET name = ?, district = ?, fee_minor = ?, free_over_minor = ?, min_days = ?, max_days = ?, instructions = ?, position = ?, is_active = ?, updated_at = ? WHERE id = ?",
    input.name, input.district, input.fee, input.freeOver, input.minDays, input.maxDays, input.instructions, input.position, input.isActive, Date.now(), c.req.param("id"));
  return c.json({ ok: true });
});

adminSite.delete("/zones/:id", async (c) => {
  requirePermission(c, "settings.shop");
  await c.var.db.run("DELETE FROM delivery_zones WHERE id = ?", c.req.param("id"));
  return c.json({ ok: true });
});

// ---------------------------------------------------------------------- email

adminSite.get("/settings/email/status", async (c) => {
  requirePermission(c, "settings.site");
  return c.json(await checkEmail(c));
});

adminSite.post("/settings/email/test", async (c) => {
  const user = requirePermission(c, "settings.site");
  const input = await readBody(c, z.object({ to: z.union([z.literal(""), emailField]).optional().default("") }));
  const gap = await emailGap(c);
  if (gap) throw new AppError(503, "EMAIL_NOT_CONFIGURED", gap === "key" ? "BREVO_API_KEY is not set in Cloudflare." : "Set a sender address in Site Settings first.");
  const to = input.to || user.email;
  const result = await sendEmail(c, { to, template: templates.test((await getSettings(c.var.db)).site.email.senderEmail) });
  if (!result.sent) throw new AppError(503, "EMAIL_FAILED", result.error ?? "Brevo refused the test email.");
  return c.json({ ok: true, to });
});

adminSite.get("/email-log", async (c) => {
  requirePermission(c, "settings.site");
  return c.json({ logs: await c.var.db.all("SELECT id, to_email, template, subject, status, error, created_at FROM email_logs ORDER BY created_at DESC LIMIT 100") });
});

// --------------------------------------------------------------------- health

adminSite.get("/health", async (c) => {
  requireStaff(c);
  const checks: { key: string; label: string; state: "ready" | "problem" | "missing"; detail: string }[] = [];
  const { db } = c.var;
  try {
    await db.one("SELECT 1");
    const tables = (await db.one<{ n: number }>("SELECT COUNT(*) n FROM sqlite_master WHERE type = 'table'"))?.n ?? 0;
    checks.push({ key: "d1", label: "D1 database", state: tables > 20 ? "ready" : "problem", detail: `${tables} tables reachable.` });
  } catch (err) {
    checks.push({ key: "d1", label: "D1 database", state: "problem", detail: err instanceof Error ? err.message : "Unreachable." });
  }
  try {
    await c.env.STORAGE.head("branding/health-check");
    checks.push({ key: "r2", label: "R2 storage", state: "ready", detail: "The bucket answers." });
  } catch (err) {
    checks.push({ key: "r2", label: "R2 storage", state: "problem", detail: err instanceof Error ? err.message : "Unreachable." });
  }
  const email = await checkEmail(c);
  checks.push({ key: "brevo", label: "Brevo email", state: email.provider === "ready" && email.sender === "ready" ? "ready" : "problem", detail: email.message });
  const pending = await pendingMigrations(db);
  checks.push({ key: "migrations", label: "Database migrations", state: pending.length ? "problem" : "ready", detail: pending.length ? `Still to run: ${pending.join(", ")}` : "All migrations are applied." });
  const owner = await db.one("SELECT 1 FROM admin_members WHERE role_id = 'role_owner' LIMIT 1");
  checks.push({ key: "admin", label: "Administrator", state: owner ? "ready" : "missing", detail: owner ? "The first administrator exists." : "Open /setup to create the first administrator." });
  return c.json({
    checks,
    config: inspectConfig(c.env, Boolean(owner)),
    pendingMigrations: pending,
    production: isProduction(c.env),
    counts: {
      products: (await db.one<{ n: number }>("SELECT COUNT(*) n FROM products"))?.n ?? 0,
      orders: (await db.one<{ n: number }>("SELECT COUNT(*) n FROM orders"))?.n ?? 0,
      customers: (await db.one<{ n: number }>("SELECT COUNT(*) n FROM users"))?.n ?? 0,
      unreadMessages: (await db.one<{ n: number }>("SELECT COUNT(*) n FROM contact_messages WHERE status = 'new'"))?.n ?? 0,
      pendingReviews: (await db.one<{ n: number }>("SELECT COUNT(*) n FROM reviews WHERE status = 'pending'"))?.n ?? 0,
    },
  });
});

adminSite.get("/audit", async (c) => {
  requirePermission(c, "audit.view");
  const page = readPage(c.req.query(), 40, 100);
  const rows = await c.var.db.all<{ id: string; actor_label: string; action: string; target_type: string; target_id: string; summary: string; created_at: number }>(
    "SELECT id, actor_label, action, target_type, target_id, summary, created_at FROM audit_logs ORDER BY created_at DESC LIMIT ? OFFSET ?", page.pageSize, page.offset);
  const total = (await c.var.db.one<{ n: number }>("SELECT COUNT(*) n FROM audit_logs"))?.n ?? 0;
  return c.json(paged(rows, total, page));
});

/** The staff member's own notifications. Reading another person's is impossible here by construction. */
adminSite.get("/notifications", async (c) => {
  const user = requireStaff(c);
  const rows = await c.var.db.all<{ id: string; kind: string; title: string; body: string; link: string; created_at: number; read_at: number | null }>("SELECT id, kind, title, body, link, created_at, read_at FROM notifications WHERE user_id = ? AND audience = 'staff' ORDER BY created_at DESC LIMIT 50", user.id);
  return c.json({ notifications: rows, unread: rows.filter((r) => !r.read_at).length });
});

adminSite.post("/notifications/read", async (c) => {
  const user = requireStaff(c);
  await c.var.db.run("UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL", Date.now(), user.id);
  return c.json({ ok: true });
});

adminSite.get("/me", async (c) => {
  const user = requireStaff(c);
  return c.json({ user, canManageSite: hasPermission(user.permissions, "settings.site"), canManageShop: hasPermission(user.permissions, "settings.shop") });
});

