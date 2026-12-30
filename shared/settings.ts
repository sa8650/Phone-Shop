/**
 * Two separate settings pages, each with its own authoritative fields.
 *
 *   Site Settings  → the website's identity, look, navigation, SEO, sender and availability.
 *   Shop Settings  → the retail business: legal details, money, payments, delivery, stock,
 *                    ordering rules, warranty and return periods.
 *
 * No field appears in both. Branding (logo, favicon) lives only in Site Settings; the legal
 * business identity used on invoices lives only in Shop Settings.
 */

export interface NavLink {
  label: string;
  href: string;
}
export interface EmailTemplateOverride {
  subject: string;
  heading: string;
  footer: string;
}

export interface SiteSettings {
  identity: {
    siteName: string;
    tagline: string;
    /** Media asset ids from the library (R2). Empty means the built-in mark is used. */
    logoAssetId: string;
    faviconAssetId: string;
    appIconAssetId: string;
    socialImageAssetId: string;
  };
  appearance: {
    brandColor: string;
    accentColor: string;
    inkColor: string;
    paperColor: string;
    cornerRadius: number;
    headerLayout: "split" | "centered";
    footerTone: "dark" | "light";
    showConditionBadges: boolean;
  };
  navigation: {
    header: NavLink[];
    footer: NavLink[];
    announcement: { enabled: boolean; text: string; link: string; tone: "ink" | "brand" | "accent"; position: number };
  };
  seo: {
    defaultTitle: string;
    defaultDescription: string;
    titleSuffix: string;
    allowIndexing: boolean;
    sitemapEnabled: boolean;
    twitterHandle: string;
    googleVerification: string;
    organizationName: string;
  };
  email: {
    senderName: string;
    senderEmail: string;
    /** Optional per-template wording. Locked templates (sign-in, passwords) are never edited. */
    templates: Record<string, EmailTemplateOverride>;
  };
  general: {
    maintenanceMode: boolean;
    maintenanceMessage: string;
    signupEnabled: boolean;
    emailVerificationRequired: boolean;
  };
}

export interface PaymentMethodSettings {
  enabled: boolean;
  instructions: string;
}
export interface MobilePaymentSettings extends PaymentMethodSettings {
  accountNumber: string;
  accountType: "Personal" | "Agent" | "Merchant";
}
export interface ShopSettings {
  business: {
    /** The registered or trading name shown on invoices. */
    legalName: string;
    address: string;
    phone: string;
    supportEmail: string;
    openingHours: string;
    serviceHours: string;
    tradeLicense: string;
    binVat: string;
  };
  pricing: {
    currencyCode: string;
    currencySymbol: string;
    decimals: 0 | 2;
    taxEnabled: boolean;
    taxLabel: string;
    taxPercent: number;
    taxIncluded: boolean;
  };
  payments: {
    cod: PaymentMethodSettings & { advanceMode: "none" | "delivery_charge" | "full" | "custom"; advanceAmount: number; codFee: number };
    bkash: MobilePaymentSettings;
    nagad: MobilePaymentSettings;
    rocket: MobilePaymentSettings;
    bank: PaymentMethodSettings & { bankName: string; accountName: string; accountNumber: string; branch: string; routingNumber: string };
    /** Part payments: the smallest share of an order that may be paid in advance. */
    partialAdvanceMinPercent: number;
    verificationNote: string;
    allowCustomerPaymentProof: boolean;
  };
  delivery: {
    pickupEnabled: boolean;
    pickupLocation: string;
    pickupHours: string;
    pickupInstructions: string;
    estimateMinDays: number;
    estimateMaxDays: number;
    courierInstructions: string;
  };
  inventory: {
    lowStockThreshold: number;
    reserveOnOrder: boolean;
    outOfStockBehavior: "show" | "hide";
    allowBackorder: boolean;
  };
  orders: {
    orderPrefix: string;
    invoicePrefix: string;
    nextInvoiceNumber: number;
    invoiceNote: string;
    packingSlipNote: string;
    autoCancelUnpaidHours: number;
    allowCustomerCancel: boolean;
    confirmCodAutomatically: boolean;
  };
  afterSales: {
    newWarrantyMonths: number;
    usedWarrantyDays: number;
    accessoryWarrantyDays: number;
    returnWindowDays: number;
    allowChangeOfMind: boolean;
    replacementWithinDays: number;
    refundMethod: string;
    warrantyClaimInstructions: string;
  };
  /** Short summaries shown at checkout and on product pages. Full policies are pages in Content. */
  policyNotes: {
    delivery: string;
    payment: string;
    warranty: string;
    returns: string;
    service: string;
  };
}

export interface AllSettings {
  site: SiteSettings;
  shop: ShopSettings;
}

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  identity: {
    siteName: "Voltra",
    tagline: "Phones, laptops and gadgets, new and certified pre-owned",
    logoAssetId: "",
    faviconAssetId: "",
    appIconAssetId: "",
    socialImageAssetId: "",
  },
  appearance: {
    brandColor: "#1f3cff",
    accentColor: "#c9f24d",
    inkColor: "#0d1014",
    paperColor: "#f7f7f4",
    cornerRadius: 14,
    headerLayout: "split",
    footerTone: "dark",
    showConditionBadges: true,
  },
  navigation: {
    header: [
      { label: "Smartphones", href: "/smartphones" },
      { label: "Laptops", href: "/laptops" },
      { label: "Gadgets", href: "/gadgets" },
      { label: "Phone accessories", href: "/phone-accessories" },
      { label: "Laptop accessories", href: "/laptop-accessories" },
    ],
    footer: [
      { label: "All products", href: "/shop" },
      { label: "Track an order", href: "/track-order" },
      { label: "About us", href: "/about" },
      { label: "Contact us", href: "/contact" },
      { label: "FAQs", href: "/faq" },
      { label: "Warranty policy", href: "/warranty" },
      { label: "Return and refund policy", href: "/returns" },
      { label: "Privacy policy", href: "/privacy" },
      { label: "Terms and conditions", href: "/terms" },
    ],
    announcement: { enabled: false, text: "", link: "", tone: "ink", position: 0 },
  },
  seo: {
    defaultTitle: "Voltra · Phones, laptops and gadgets in Bangladesh",
    defaultDescription:
      "Buy new and certified pre-owned smartphones, laptops and gadgets, plus phone and laptop accessories. Cash on delivery and bKash, Nagad, Rocket or bank transfer, delivered across Bangladesh.",
    titleSuffix: "Voltra",
    allowIndexing: true,
    sitemapEnabled: true,
    twitterHandle: "",
    googleVerification: "",
    organizationName: "Voltra",
  },
  email: { senderName: "", senderEmail: "", templates: {} },
  general: {
    maintenanceMode: false,
    maintenanceMessage: "We are updating the shop. Please check back shortly.",
    signupEnabled: true,
    emailVerificationRequired: true,
  },
};

const mobile = (): MobilePaymentSettings => ({ enabled: false, instructions: "", accountNumber: "", accountType: "Personal" });

export const DEFAULT_SHOP_SETTINGS: ShopSettings = {
  business: { legalName: "", address: "", phone: "", supportEmail: "", openingHours: "", serviceHours: "", tradeLicense: "", binVat: "" },
  pricing: { currencyCode: "BDT", currencySymbol: "৳", decimals: 0, taxEnabled: false, taxLabel: "VAT", taxPercent: 0, taxIncluded: true },
  payments: {
    cod: { enabled: true, instructions: "", advanceMode: "none", advanceAmount: 0, codFee: 0 },
    bkash: mobile(),
    nagad: mobile(),
    rocket: mobile(),
    bank: { enabled: false, instructions: "", bankName: "", accountName: "", accountNumber: "", branch: "", routingNumber: "" },
    partialAdvanceMinPercent: 20,
    verificationNote: "Send the money, then enter the transaction ID. We check it before the order moves on.",
    allowCustomerPaymentProof: true,
  },
  delivery: {
    pickupEnabled: true,
    pickupLocation: "",
    pickupHours: "",
    pickupInstructions: "",
    estimateMinDays: 1,
    estimateMaxDays: 4,
    courierInstructions: "",
  },
  inventory: { lowStockThreshold: 3, reserveOnOrder: true, outOfStockBehavior: "show", allowBackorder: false },
  orders: {
    orderPrefix: "VL",
    invoicePrefix: "INV",
    nextInvoiceNumber: 1001,
    invoiceNote: "Thank you for shopping with us.",
    packingSlipNote: "",
    autoCancelUnpaidHours: 0,
    allowCustomerCancel: true,
    confirmCodAutomatically: false,
  },
  afterSales: {
    newWarrantyMonths: 12,
    usedWarrantyDays: 30,
    accessoryWarrantyDays: 30,
    returnWindowDays: 7,
    allowChangeOfMind: true,
    replacementWithinDays: 3,
    refundMethod: "bKash, Nagad, Rocket or bank transfer, or cash for a store pickup order.",
    warrantyClaimInstructions: "Contact us with the order number and a description of the fault. Bring or send the item to the shop for inspection.",
  },
  policyNotes: {
    delivery: "Delivered by courier across Bangladesh. The fee and the estimate for your district are shown at checkout.",
    payment: "Cash on delivery, or pay in advance with bKash, Nagad, Rocket or bank transfer. Advance payments are checked by our team.",
    warranty: "Every new product carries its manufacturer warranty. Used devices carry the shop warranty written on the product page.",
    returns: "Tell us within the return period from the day the parcel arrives, with the item unused and in its packaging.",
    service: "Our team answers messages from the shop, the order page and the contact form.",
  },
};

/** The name shipped with the product. It is only a default, never an instruction to keep showing it. */
export const BUILT_IN_SITE_NAME = "Voltra";

/** The name a visitor sees. A stored blank never replaces the built-in name. */
export function resolvedSiteName(site: SiteSettings): string {
  return site.identity.siteName.trim() || BUILT_IN_SITE_NAME;
}

/**
 * The title a visitor sees. The shipped defaults are recognised so that renaming the shop renames
 * the browser title too, while a title the administrator typed is always kept as typed.
 */
export function resolvedSeoTitle(site: SiteSettings): string {
  const name = resolvedSiteName(site);
  const title = site.seo.defaultTitle.trim();
  const shipped = DEFAULT_SITE_SETTINGS.seo.defaultTitle;
  return !title || title === shipped ? name : title;
}

/** The suffix used after page names, e.g. "Warranty policy | <shop name>". */
export function resolvedTitleSuffix(site: SiteSettings): string {
  const suffix = site.seo.titleSuffix.trim();
  return !suffix || suffix === BUILT_IN_SITE_NAME ? resolvedSiteName(site) : suffix;
}

export const DEFAULT_SETTINGS: AllSettings = { site: DEFAULT_SITE_SETTINGS, shop: DEFAULT_SHOP_SETTINGS };

/** Keys that belong to one page only. Used to reject a field sent to the other page. */
export const SITE_SETTING_SECTIONS = ["identity", "appearance", "navigation", "seo", "email", "general"] as const;
export const SHOP_SETTING_SECTIONS = ["business", "pricing", "payments", "delivery", "inventory", "orders", "afterSales", "policyNotes"] as const;

export const RESERVED_PAGE_SLUGS = ["shop", "cart", "checkout", "account", "console", "search", "products", "wishlist", "compare", "track-order", "login", "register"];
