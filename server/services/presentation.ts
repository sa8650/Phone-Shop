import { listPaymentMethods, toPublicMethod } from "./payments";
import type { Ctx } from "../env";
import { getSettings } from "../lib/settings";
import { resolvedSeoTitle, type SiteSettings } from "../../shared/settings";
import { findCart } from "./cart";

/**
 * What the browser is allowed to know about the two settings pages. Secrets never appear here,
 * and Shop Settings only contributes the business details a customer may see.
 */
export async function publicSettings(c: Ctx) {
  const { site, shop } = await getSettings(c.var.db);
  const [methods, activeCategories] = await Promise.all([
    listPaymentMethods(c.var.db).then((rows) => rows.map((row) => toPublicMethod(row, shop.payments.allowCustomerPaymentProof))),
    c.var.db.all<{ slug: string }>("SELECT slug FROM categories WHERE is_active = 1"),
  ]);
  const activeSlugs = new Set(activeCategories.map((r) => r.slug));
  return {
    site: publicSiteSettings(site, activeSlugs),
    shop: {
      legalName: shop.business.legalName,
      address: shop.business.address,
      phone: shop.business.phone,
      supportEmail: shop.business.supportEmail,
      openingHours: shop.business.openingHours,
      serviceHours: shop.business.serviceHours,
      currency: { code: shop.pricing.currencyCode, symbol: shop.pricing.currencySymbol, decimals: shop.pricing.decimals },
      tax: { enabled: shop.pricing.taxEnabled, label: shop.pricing.taxLabel, percent: shop.pricing.taxPercent, included: shop.pricing.taxIncluded },
      paymentMethods: methods,
      payments: {
        // Kept for older clients and for the COD switch; the manual methods come from payment_methods.
        enabled: methods.map((method) => ({ id: method.id, label: method.label })),
        instructions: Object.fromEntries(methods.map((method) => [method.id, method.instructions])),
        accounts: Object.fromEntries(methods.map((method) => [method.id, { number: method.accountNumber, type: method.kind, bank: method.bankName, holder: method.accountName, branch: "", network: method.network }])),
        advanceMode: shop.payments.cod.advanceMode,
        advanceAmount: shop.payments.cod.advanceAmount,
        codFee: shop.payments.cod.codFee,
        codEnabled: shop.payments.cod.enabled,
        verificationNote: shop.payments.verificationNote,
        allowProof: shop.payments.allowCustomerPaymentProof,
      },
      delivery: {
        pickup: { enabled: shop.delivery.pickupEnabled, location: shop.delivery.pickupLocation, hours: shop.delivery.pickupHours, instructions: shop.delivery.pickupInstructions },
        estimate: { minDays: shop.delivery.estimateMinDays, maxDays: shop.delivery.estimateMaxDays },
      },
      orders: { allowCustomerCancel: shop.orders.allowCustomerCancel },
      afterSales: {
        returnWindowDays: shop.afterSales.returnWindowDays, newWarrantyMonths: shop.afterSales.newWarrantyMonths,
        usedWarrantyDays: shop.afterSales.usedWarrantyDays, replacementWithinDays: shop.afterSales.replacementWithinDays,
      },
      policyNotes: shop.policyNotes,
    },
  };
}

/**
 * The branding a browser may see before it has called the API. The HTML shell embeds this same
 * object, so the first paint already carries the shop's own name and logo.
 */
export function publicSiteSettings(site: SiteSettings, activeCategorySlugs?: Set<string>) {
  const media = (id: string): string | null => (id ? `/api/media/asset/${id}` : null);
  // Filter navigation links that point to inactive categories
  const filterNav = (links: { label: string; href: string }[]): { label: string; href: string }[] => {
    if (!activeCategorySlugs) return links;
    return links.filter((link) => {
      // Check if the link href matches a category path
      const href = link.href.replace(/^\//, "").replace(/\/$/, "");
      // If the href matches a known category slug, only show if active
      if (activeCategorySlugs.size > 0) {
        // This is a category path only if it matches common category slugs
        const knownSlugs = ["smartphones", "laptops", "gadgets", "phone-accessories", "laptop-accessories"];
        if (knownSlugs.includes(href)) {
          return activeCategorySlugs.has(href);
        }
      }
      return true;
    });
  };
  return {
    name: site.identity.siteName,
    tagline: site.identity.tagline,
    logo: media(site.identity.logoAssetId),
    favicon: media(site.identity.faviconAssetId),
    appIcon: media(site.identity.appIconAssetId),
    colors: { brand: site.appearance.brandColor, accent: site.appearance.accentColor, ink: site.appearance.inkColor, paper: site.appearance.paperColor, radius: site.appearance.cornerRadius },
    headerLayout: site.appearance.headerLayout,
    footerTone: site.appearance.footerTone,
    showConditionBadges: site.appearance.showConditionBadges,
    navigation: {
      header: filterNav(site.navigation.header),
      footer: filterNav(site.navigation.footer),
      announcement: site.navigation.announcement,
    },
    seo: { defaultTitle: resolvedSeoTitle(site), defaultDescription: site.seo.defaultDescription, allowIndexing: site.seo.allowIndexing },
    general: { maintenanceMode: site.general.maintenanceMode, maintenanceMessage: site.general.maintenanceMessage, signupEnabled: site.general.signupEnabled, emailVerificationRequired: site.general.emailVerificationRequired },
  };
}

export async function sessionCounts(c: Ctx): Promise<{ cart: number; wishlist: number; notifications: number }> {
  const cart = await findCart(c);
  const [cartCount, wishlist, notifications] = await Promise.all([
    cart ? c.var.db.one<{ n: number }>("SELECT COALESCE(SUM(quantity), 0) n FROM cart_items WHERE cart_id = ?", cart.id) : Promise.resolve(null),
    c.var.user ? c.var.db.one<{ n: number }>("SELECT COUNT(*) n FROM wishlists WHERE user_id = ?", c.var.user.id) : Promise.resolve(null),
    c.var.user ? c.var.db.one<{ n: number }>("SELECT COUNT(*) n FROM notifications WHERE user_id = ? AND read_at IS NULL", c.var.user.id) : Promise.resolve(null),
  ]);
  return { cart: cartCount?.n ?? 0, wishlist: wishlist?.n ?? 0, notifications: notifications?.n ?? 0 };
}
export interface PublicBanner {
  id: string; eyebrow: string; title: string; subtitle: string; alt: string; link: string; cta: string; tone: string;
  image: string | null; imageMobile: string | null;
  visibleDesktop: boolean; visibleMobile: boolean;
}

/** The first active banner for a placement, used by the category and checkout strips. */
export async function firstBanner(db: Ctx["var"]["db"], placement: string, now = Date.now()): Promise<PublicBanner | null> {
  const row = await db.one<{
    id: string; eyebrow: string; title: string; subtitle: string; alt_text: string; link: string; cta_label: string; tone: string;
    image_key: string | null; image_mobile_key: string | null; visible_desktop: number; visible_mobile: number;
  }>(
    `SELECT b.id, b.eyebrow, b.title, b.subtitle, b.alt_text, b.link, b.cta_label, b.tone, b.visible_desktop, b.visible_mobile,
            m.object_key image_key, mm.object_key image_mobile_key
     FROM banners b LEFT JOIN media_assets m ON m.id = b.image_asset_id LEFT JOIN media_assets mm ON mm.id = b.image_mobile_asset_id
     WHERE b.is_active = 1 AND b.placement = ? AND (b.starts_at IS NULL OR b.starts_at <= ?) AND (b.ends_at IS NULL OR b.ends_at > ?)
     ORDER BY b.position, b.created_at LIMIT 1`, placement, now, now);
  if (!row) return null;
  return {
    id: row.id, eyebrow: row.eyebrow, title: row.title, subtitle: row.subtitle, alt: row.alt_text || row.title,
    link: row.link, cta: row.cta_label, tone: row.tone,
    image: row.image_key ? `/media/${row.image_key}` : null,
    imageMobile: row.image_mobile_key ? `/media/${row.image_mobile_key}` : null,
    visibleDesktop: Boolean(row.visible_desktop),
    visibleMobile: Boolean(row.visible_mobile),
  };
}
