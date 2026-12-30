import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv, Ctx } from "../../env";
import { newId } from "../../lib/crypto";
import { AppError, badRequest, conflict, notFound } from "../../lib/errors";
import { assertAssets, deleteUnusedAssets } from "../../lib/media";
import { auditStmt } from "../../lib/notify";
import { requirePermission } from "../../lib/session";
import { clearSettingsCache, getSettings, saveSettings } from "../../lib/settings";
import { minor, readBody, text } from "../../lib/validate";

export const adminMarketing = new Hono<AppEnv>();

const dateOrNull = z.number().int().positive().nullable().optional().default(null);

// -------------------------------------------------------------------- coupons

adminMarketing.get("/coupons", async (c) => {
  requirePermission(c, "coupons.manage");
  const rows = await c.var.db.all<{
    id: string; code: string; description: string; kind: string; percent_off: number | null; amount_off_minor: number | null; min_order_minor: number;
    max_discount_minor: number | null; starts_at: number | null; ends_at: number | null; usage_limit: number | null; per_customer_limit: number | null;
    used_count: number; is_active: number; created_at: number; discount_total: number;
  }>(
    `SELECT c.*, COALESCE((SELECT SUM(discount_minor) FROM coupon_uses WHERE coupon_id = c.id), 0) discount_total FROM coupons c ORDER BY c.created_at DESC`);
  const [categories, products] = await Promise.all([
    c.var.db.all<{ id: string; name: string }>("SELECT id, name FROM categories ORDER BY position"),
    c.var.db.all<{ id: string; name: string }>("SELECT id, name FROM products WHERE status = 'published' ORDER BY name LIMIT 300"),
  ]);
  return c.json({ coupons: rows, categories, products });
});

const couponSchema = z.object({
  code: text("Coupon code", 3, 30).transform((v) => v.toUpperCase().replace(/\s+/g, "")),
  description: z.string().trim().max(200).optional().default(""),
  kind: z.enum(["percent", "fixed"]),
  percentOff: z.number().int().min(1).max(90).nullable().optional().default(null),
  amountOff: z.number().int().min(1).max(20_000_000_00).nullable().optional().default(null),
  minOrder: minor.optional().default(0),
  maxDiscount: z.number().int().min(1).max(20_000_000_00).nullable().optional().default(null),
  startsAt: dateOrNull,
  endsAt: dateOrNull,
  usageLimit: z.number().int().min(1).max(1_000_000).nullable().optional().default(null),
  perCustomerLimit: z.number().int().min(1).max(100).nullable().optional().default(null),
  isActive: z.boolean().optional().default(true),
  categoryIds: z.array(z.string().max(60)).max(5).optional().default([]),
  productIds: z.array(z.string().max(60)).max(200).optional().default([]),
});

adminMarketing.post("/coupons", async (c) => {
  requirePermission(c, "coupons.manage");
  const input = await readBody(c, couponSchema);
  if (input.kind === "percent" && !input.percentOff) throw badRequest("Enter the percentage this coupon takes off.", "PERCENT");
  if (input.kind === "fixed" && !input.amountOff) throw badRequest("Enter the amount this coupon takes off.", "AMOUNT");
  if (input.startsAt && input.endsAt && input.endsAt <= input.startsAt) throw badRequest("The coupon must end after it starts.", "WINDOW");
  if (await c.var.db.one("SELECT 1 FROM coupons WHERE code = ? COLLATE NOCASE", input.code)) throw conflict("A coupon with that code already exists.", "CODE_TAKEN");
  const id = newId("cpn");
  const now = Date.now();
  await c.var.db.batch([
    c.var.db.stmt(
      `INSERT INTO coupons (id, code, description, kind, percent_off, amount_off_minor, min_order_minor, max_discount_minor, starts_at, ends_at, usage_limit, per_customer_limit, is_active, created_by, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id, input.code, input.description, input.kind, input.kind === "percent" ? input.percentOff : null, input.kind === "fixed" ? input.amountOff : null,
      input.minOrder, input.maxDiscount, input.startsAt, input.endsAt, input.usageLimit, input.perCustomerLimit, input.isActive, c.var.user!.id, now, now,
    ),
    ...input.categoryIds.map((categoryId) => c.var.db.stmt("INSERT INTO coupon_categories (coupon_id, category_id) VALUES (?,?)", id, categoryId)),
    ...input.productIds.map((productId) => c.var.db.stmt("INSERT INTO coupon_products (coupon_id, product_id) VALUES (?,?)", id, productId)),
    auditStmt(c, "coupon.create", "coupon", id, `Coupon ${input.code} created`, { kind: input.kind }),
  ]);
  return c.json({ ok: true, id }, 201);
});

adminMarketing.put("/coupons/:id", async (c) => {
  requirePermission(c, "coupons.manage");
  const input = await readBody(c, couponSchema);
  const id = c.req.param("id");
  if (!(await c.var.db.one("SELECT 1 FROM coupons WHERE id = ?", id))) throw notFound("That coupon");
  if (input.kind === "percent" && !input.percentOff) throw badRequest("Enter the percentage this coupon takes off.", "PERCENT");
  if (input.kind === "fixed" && !input.amountOff) throw badRequest("Enter the amount this coupon takes off.", "AMOUNT");
  const now = Date.now();
  await c.var.db.batch([
    c.var.db.stmt(
      `UPDATE coupons SET code = ?, description = ?, kind = ?, percent_off = ?, amount_off_minor = ?, min_order_minor = ?, max_discount_minor = ?,
         starts_at = ?, ends_at = ?, usage_limit = ?, per_customer_limit = ?, is_active = ?, updated_at = ? WHERE id = ?`,
      input.code, input.description, input.kind, input.kind === "percent" ? input.percentOff : null, input.kind === "fixed" ? input.amountOff : null,
      input.minOrder, input.maxDiscount, input.startsAt, input.endsAt, input.usageLimit, input.perCustomerLimit, input.isActive, now, id,
    ),
    c.var.db.stmt("DELETE FROM coupon_categories WHERE coupon_id = ?", id),
    c.var.db.stmt("DELETE FROM coupon_products WHERE coupon_id = ?", id),
    ...input.categoryIds.map((categoryId) => c.var.db.stmt("INSERT INTO coupon_categories (coupon_id, category_id) VALUES (?,?)", id, categoryId)),
    ...input.productIds.map((productId) => c.var.db.stmt("INSERT INTO coupon_products (coupon_id, product_id) VALUES (?,?)", id, productId)),
    auditStmt(c, "coupon.update", "coupon", id, `Coupon ${input.code} updated`, {}),
  ]);
  return c.json({ ok: true });
});

adminMarketing.delete("/coupons/:id", async (c) => {
  requirePermission(c, "coupons.manage");
  const used = await c.var.db.one("SELECT 1 FROM coupon_uses WHERE coupon_id = ? LIMIT 1", c.req.param("id"));
  if (used) {
    // Usage history is part of the money trail, so a used coupon is switched off rather than deleted.
    await c.var.db.run("UPDATE coupons SET is_active = 0, updated_at = ? WHERE id = ?", Date.now(), c.req.param("id"));
    return c.json({ ok: true, deactivated: true });
  }
  await c.var.db.run("DELETE FROM coupons WHERE id = ?", c.req.param("id"));
  return c.json({ ok: true, deactivated: false });
});

// -------------------------------------------------------------------- banners

adminMarketing.get("/banners", async (c) => {
  requirePermission(c, "promotions.manage");
  const rows = await c.var.db.all<{ id: string; placement: string; slot: string; eyebrow: string; title: string; subtitle: string; alt_text: string; link: string; cta_label: string; tone: string; position: number; is_active: number; starts_at: number | null; ends_at: number | null; image_asset_id: string | null; image_key: string | null; image_mobile_asset_id: string | null; image_mobile_key: string | null }>(
    `SELECT b.*, m.object_key image_key, mm.object_key image_mobile_key
     FROM banners b LEFT JOIN media_assets m ON m.id = b.image_asset_id LEFT JOIN media_assets mm ON mm.id = b.image_mobile_asset_id
     ORDER BY b.placement, b.slot, b.position`);
  const { site } = await getSettings(c.var.db);
  return c.json({
    banners: rows.map((b) => ({
      ...b,
      image: b.image_key ? `/media/${b.image_key}` : null,
      imageMobile: b.image_mobile_key ? `/media/${b.image_mobile_key}` : null,
    })),
    announcement: site.navigation.announcement,
  });
});

const bannerSchema = z.object({
  placement: z.enum(["home_hero", "home_strip", "category", "checkout"]),
  eyebrow: z.string().trim().max(60).optional().default(""),
  title: text("Title", 3, 120),
  subtitle: z.string().trim().max(240).optional().default(""),
  imageAssetId: z.string().trim().max(60).optional().default(""),
  imageMobileAssetId: z.string().trim().max(60).optional().default(""),
  alt: z.string().trim().max(160).optional().default(""),
  slot: z.enum(["", "hero_side", "offers"]).optional().default(""),
  link: z.string().trim().max(300).optional().default("").refine((value) => !value || (value.startsWith("/") && !value.startsWith("//")) || /^https?:\/\//i.test(value), "Use a path that starts with / or a full http(s) address."),
  ctaLabel: z.string().trim().max(40).optional().default(""),
  tone: z.enum(["ink", "brand", "accent", "paper"]).optional().default("ink"),
  position: z.number().int().min(0).max(99).optional().default(0),
  isActive: z.boolean().optional().default(true),
  startsAt: dateOrNull,
  endsAt: dateOrNull,
});

adminMarketing.post("/banners", async (c) => {
  requirePermission(c, "promotions.manage");
  const input = await readBody(c, bannerSchema);
  if (input.imageAssetId) await assertAssets(c, [input.imageAssetId], ["banner"]);
  if (input.imageMobileAssetId) await assertAssets(c, [input.imageMobileAssetId], ["banner"]);
  if (input.startsAt && input.endsAt && input.endsAt <= input.startsAt) throw badRequest("The banner must end after it starts.", "WINDOW");
  const slot = input.placement === "home_strip" ? (input.slot || "hero_side") : "";
  if (input.placement === "home_hero" && !input.imageAssetId && !input.title) throw badRequest("Add a title or a desktop image for the slide.", "BANNER_CONTENT");
  const id = newId("bnr");
  const now = Date.now();
  await c.var.db.batch([
    c.var.db.stmt(
      "INSERT INTO banners (id, placement, slot, eyebrow, title, subtitle, alt_text, image_asset_id, image_mobile_asset_id, link, cta_label, tone, position, is_active, starts_at, ends_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      id, input.placement, slot, input.eyebrow, input.title, input.subtitle, input.alt, input.imageAssetId || null, input.imageMobileAssetId || null, input.link, input.ctaLabel, input.tone, input.position, input.isActive, input.startsAt, input.endsAt, now, now,
    ),
    auditStmt(c, "banner.create", "banner", id, `Banner ${input.title} created`, { placement: input.placement }),
  ]);
  return c.json({ ok: true, id }, 201);
});

async function saveAnnouncement(c: Ctx) {
  const user = requirePermission(c, "promotions.manage");
  const input = await readBody(c, z.object({
    enabled: z.boolean().optional().default(false),
    text: z.string().trim().max(160).optional().default(""),
    link: z.string().trim().max(300).optional().default("").refine((value) => !value || (value.startsWith("/") && !value.startsWith("//")) || /^https?:\/\//i.test(value), "Use a path that starts with / or a full http(s) address."),
    tone: z.enum(["ink", "brand", "accent"]).optional().default("ink"),
    position: z.number().int().min(0).max(99).optional().default(0),
  }));
  if (input.enabled && !input.text) {
    throw new AppError(422, "VALIDATION", "Add the announcement text, or switch the bar off.", { fields: { text: "Write the one line shoppers will see." } });
  }
  await saveSettings(c.var.db, "site", { navigation: { announcement: input } }, user.id);
  clearSettingsCache();
  await c.var.db.batch([auditStmt(c, "banners.announcement", "settings", "site", input.enabled ? "Announcement bar updated" : "Announcement bar switched off", { enabled: input.enabled, tone: input.tone })]);
  return c.json({ ok: true, announcement: (await getSettings(c.var.db, true)).site.navigation.announcement });
}

adminMarketing.put("/banners/announcement", saveAnnouncement);
adminMarketing.put("/homepage/announcement", saveAnnouncement);

adminMarketing.put("/banners/:id", async (c) => {
  requirePermission(c, "promotions.manage");
  const input = await readBody(c, bannerSchema);
  if (input.imageAssetId) await assertAssets(c, [input.imageAssetId], ["banner"]);
  if (input.imageMobileAssetId) await assertAssets(c, [input.imageMobileAssetId], ["banner"]);
  if (input.startsAt && input.endsAt && input.endsAt <= input.startsAt) throw badRequest("The banner must end after it starts.", "WINDOW");
  const old = await c.var.db.one<{ image_asset_id: string | null; image_mobile_asset_id: string | null; placement: string }>("SELECT image_asset_id, image_mobile_asset_id, placement FROM banners WHERE id = ?", c.req.param("id"));
  if (!old) throw notFound("That banner");
  const slot = input.placement === "home_strip" ? (input.slot || "hero_side") : "";
  await c.var.db.run(
    "UPDATE banners SET placement = ?, slot = ?, eyebrow = ?, title = ?, subtitle = ?, alt_text = ?, image_asset_id = ?, image_mobile_asset_id = ?, link = ?, cta_label = ?, tone = ?, position = ?, is_active = ?, starts_at = ?, ends_at = ?, updated_at = ? WHERE id = ?",
    input.placement, slot, input.eyebrow, input.title, input.subtitle, input.alt, input.imageAssetId || null, input.imageMobileAssetId || null, input.link, input.ctaLabel, input.tone, input.position, input.isActive, input.startsAt, input.endsAt, Date.now(), c.req.param("id"),
  );
  if (old.image_asset_id && old.image_asset_id !== input.imageAssetId) await deleteUnusedAssets(c, [old.image_asset_id]);
  if (old.image_mobile_asset_id && old.image_mobile_asset_id !== input.imageMobileAssetId) await deleteUnusedAssets(c, [old.image_mobile_asset_id]);
  return c.json({ ok: true });
});

adminMarketing.post("/banners/reorder", async (c) => {
  requirePermission(c, "promotions.manage");
  const input = await readBody(c, z.object({ ids: z.array(z.string().trim().min(3).max(60)).min(1).max(60), placement: z.enum(["home_hero", "home_strip", "category", "checkout"]), slot: z.enum(["", "hero_side", "offers"]).optional().default("") }));
  const now = Date.now();
  await c.var.db.batch([
    ...input.ids.map((id, index) => c.var.db.stmt(
      "UPDATE banners SET position = ?, placement = ?, slot = CASE WHEN ? = 'home_strip' THEN ? ELSE '' END, updated_at = ? WHERE id = ?",
      (index + 1) * 10, input.placement, input.placement, input.slot, now, id)),
    auditStmt(c, "banner.reorder", "banner", input.placement, `Banners reordered for ${input.placement}`, { count: input.ids.length }),
  ]);
  return c.json({ ok: true });
});

adminMarketing.patch("/banners/:id/active", async (c) => {
  requirePermission(c, "promotions.manage");
  const input = await readBody(c, z.object({ isActive: z.boolean() }));
  const existing = await c.var.db.one("SELECT 1 FROM banners WHERE id = ?", c.req.param("id"));
  if (!existing) throw notFound("That banner");
  await c.var.db.batch([
    c.var.db.stmt("UPDATE banners SET is_active = ?, updated_at = ? WHERE id = ?", input.isActive, Date.now(), c.req.param("id")),
    auditStmt(c, "banner.active", "banner", c.req.param("id"), input.isActive ? "Banner activated" : "Banner deactivated", {}),
  ]);
  return c.json({ ok: true });
});

adminMarketing.delete("/banners/:id", async (c) => {
  requirePermission(c, "promotions.manage");
  const old = await c.var.db.one<{ image_asset_id: string | null; image_mobile_asset_id: string | null }>("SELECT image_asset_id, image_mobile_asset_id FROM banners WHERE id = ?", c.req.param("id"));
  await c.var.db.run("DELETE FROM banners WHERE id = ?", c.req.param("id"));
  if (old?.image_asset_id) await deleteUnusedAssets(c, [old.image_asset_id]);
  if (old?.image_mobile_asset_id) await deleteUnusedAssets(c, [old.image_mobile_asset_id]);
  return c.json({ ok: true });
});

// ------------------------------------------------------------------- homepage

adminMarketing.get("/homepage", async (c) => {
  requirePermission(c, "homepage.manage");
  const rows = await c.var.db.all<{ id: string; key: string; label: string; heading: string; subheading: string; config: string; position: number; is_enabled: number }>(
    "SELECT id, key, label, heading, subheading, config, position, is_enabled FROM homepage_sections ORDER BY position");
  return c.json({
    sections: rows.map((r) => {
      let config: Record<string, unknown> = {};
      try { config = JSON.parse(r.config) as Record<string, unknown>; } catch { config = {}; }
      return { ...r, config };
    }),
  });
});

adminMarketing.get("/banners/announcement", async (c) => {
  requirePermission(c, "promotions.manage");
  const { site } = await getSettings(c.var.db, true);
  return c.json({ announcement: site.navigation.announcement });
});

adminMarketing.put("/homepage", async (c) => {
  requirePermission(c, "homepage.manage");
  const input = await readBody(c, z.object({
    sections: z.array(z.object({
      id: z.string().max(60),
      heading: z.string().trim().max(120).optional().default(""),
      subheading: z.string().trim().max(240).optional().default(""),
      isEnabled: z.boolean().optional().default(true),
      position: z.number().int().min(0).max(999),
      limit: z.number().int().min(1).max(24).optional().default(8),
      items: z.array(z.object({ title: text("Benefit title", 2, 60), body: z.string().trim().max(200).optional().default("") })).max(8).optional().default([]),
    })).max(30),
  }));
  const now = Date.now();
  const known = await c.var.db.all<{ id: string; config: string }>("SELECT id, config FROM homepage_sections");
  await c.var.db.batch([
    ...input.sections.filter((s) => known.some((k) => k.id === s.id)).map((s) => {
      let config: Record<string, unknown> = {};
      try { config = JSON.parse(known.find((k) => k.id === s.id)!.config) as Record<string, unknown>; } catch { config = {}; }
      const next = { ...config, limit: s.limit, ...(s.items.length ? { items: s.items } : {}) };
      return c.var.db.stmt("UPDATE homepage_sections SET heading = ?, subheading = ?, config = ?, position = ?, is_enabled = ?, updated_at = ? WHERE id = ?",
        s.heading, s.subheading, JSON.stringify(next), s.position, s.isEnabled, now, s.id);
    }),
    auditStmt(c, "homepage.update", "homepage", "sections", "Homepage sections updated", { count: input.sections.length }),
  ]);
  return c.json({ ok: true });
});

adminMarketing.put("/homepage/announcement", async (c) => {
  const user = requirePermission(c, "promotions.manage");
  const input = await readBody(c, z.object({
    enabled: z.boolean().optional().default(false),
    text: z.string().trim().max(160).optional().default(""),
    link: z.string().trim().max(300).optional().default("").refine((value) => !value || (value.startsWith("/") && !value.startsWith("//")) || /^https?:\/\//i.test(value), "Use a path that starts with / or a full http(s) address."),
    tone: z.enum(["ink", "brand", "accent"]).optional().default("ink"),
    position: z.number().int().min(0).max(99).optional().default(0),
  }));
  if (input.enabled && !input.text) {
    throw new AppError(422, "VALIDATION", "Add the announcement text, or switch the bar off.", { fields: { text: "Write the one line shoppers will see." } });
  }
  await saveSettings(c.var.db, "site", { navigation: { announcement: input } }, user.id);
  clearSettingsCache();
  await c.var.db.batch([auditStmt(c, "banners.announcement", "settings", "site", input.enabled ? "Announcement bar updated" : "Announcement bar switched off", { enabled: input.enabled, tone: input.tone })]);
  return c.json({ ok: true, announcement: (await getSettings(c.var.db, true)).site.navigation.announcement });
});
