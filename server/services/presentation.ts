import { PAYMENT_METHODS, PAYMENT_METHOD_LABEL, type PaymentMethod } from "../../shared/domain";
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
  const enabledMethods = PAYMENT_METHODS.filter((m) => shop.payments[m].enabled).map((m) => ({ id: m, label: PAYMENT_METHOD_LABEL[m] }));
  return {
    site: publicSiteSettings(site),
    shop: {
      legalName: shop.business.legalName,
      address: shop.business.address,
      phone: shop.business.phone,
      supportEmail: shop.business.supportEmail,
      openingHours: shop.business.openingHours,
      serviceHours: shop.business.serviceHours,
      currency: { code: shop.pricing.currencyCode, symbol: shop.pricing.currencySymbol, decimals: shop.pricing.decimals },
      tax: { enabled: shop.pricing.taxEnabled, label: shop.pricing.taxLabel, percent: shop.pricing.taxPercent, included: shop.pricing.taxIncluded },
      payments: {
        enabled: enabledMethods,
        instructions: Object.fromEntries(PAYMENT_METHODS.map((m) => [m, shop.payments[m as PaymentMethod]?.instructions ?? ""])),
        accounts: Object.fromEntries(PAYMENT_METHODS.map((m) => {
          const entry = shop.payments[m as PaymentMethod] as { accountNumber?: string; accountType?: string; bankName?: string; accountName?: string; branch?: string } | undefined;
          return [m, { number: entry?.accountNumber ?? "", type: entry?.accountType ?? "", bank: entry?.bankName ?? "", holder: entry?.accountName ?? "", branch: entry?.branch ?? "" }];
        })),
        advanceMode: shop.payments.cod.advanceMode,
        advanceAmount: shop.payments.cod.advanceAmount,
        codFee: shop.payments.cod.codFee,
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
export function publicSiteSettings(site: SiteSettings) {
  const media = (id: string): string | null => (id ? `/api/media/asset/${id}` : null);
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
    navigation: site.navigation,
    seo: { defaultTitle: resolvedSeoTitle(site), defaultDescription: site.seo.defaultDescription, allowIndexing: site.seo.allowIndexing },
    general: { maintenanceMode: site.general.maintenanceMode, maintenanceMessage: site.general.maintenanceMessage, signupEnabled: site.general.signupEnabled },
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
