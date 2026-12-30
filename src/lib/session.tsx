import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { get, setCsrf } from "./api";
import type { SessionData } from "./types";
import { applyBrandToDocument, overlay, readBootBrand, readCachedBrand, rememberBrand, withSiteName } from "./branding";

interface SessionContextValue {
  session: SessionData | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<SessionData | null>;
  signOut: () => Promise<void>;
}
const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const apply = useCallback((next: SessionData) => {
    setCsrf(next.csrfToken);
    setSession(next);
    setError(null);
    // The theme owns the neutral colours, so branding only supplies its own accents and radius.
    // That is what lets a dark theme stay dark while the shop keeps its brand colour.
    const root = document.documentElement.style;
    if (next.site.colors.brand) root.setProperty("--site-brand", next.site.colors.brand);
    if (next.site.colors.accent) root.setProperty("--site-accent", next.site.colors.accent);
    if (next.site.colors.ink) root.setProperty("--site-ink", next.site.colors.ink);
    if (next.site.colors.paper) root.setProperty("--site-paper", next.site.colors.paper);
    root.setProperty("--radius", `${next.site.colors.radius || 14}px`);
    rememberBrand(next.site, next.shop.currency);
    applyBrandToDocument(next.site);
    return next;
  }, []);

  const refresh = useCallback(async () => {
    try { return apply(await get<SessionData>("/session")); }
    catch (err) { setError(err instanceof Error ? err.message : "The shop could not be reached."); return null; }
    finally { setLoading(false); }
  }, [apply]);

  useEffect(() => { void refresh(); }, [refresh]);

  const signOut = useCallback(async () => {
    const { post } = await import("./api");
    await post("/auth/logout").catch(() => undefined);
    await refresh();
  }, [refresh]);

  const value = useMemo<SessionContextValue>(
    () => ({ session, loading, error, refresh, signOut }),
    [session, loading, error, refresh, signOut],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue & { site: SessionData["site"]; shop: SessionData["shop"]; user: SessionData["user"]; counts: SessionData["counts"] } {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession must be used inside SessionProvider");
  return {
    ...value,
    site: value.session?.site ?? FALLBACK_SITE,
    shop: value.session?.shop ?? FALLBACK_SHOP,
    user: value.session?.user ?? null,
    counts: value.session?.counts ?? { cart: 0, wishlist: 0, notifications: 0, orders: 0 },
  };
}

/**
 * What React paints before /api/session answers. It is built from the branding the server embedded
 * in the HTML (and a local cache), so a saved name or logo is never replaced by the built-in
 * defaults, even for one frame.
 */
const BOOT = (() => {
  const boot = readBootBrand();
  const cached = readCachedBrand();
  return {
    site: boot.site ?? cached.site,
    currency: boot.currency ?? cached.currency,
    title: boot.title || cached.title,
  };
})();

/** The shipped defaults. They are used only when the administrator has configured nothing. */
const FALLBACK_SITE: SessionData["site"] = withSiteName(overlay({
  name: "Voltra", tagline: "Phones, laptops and gadgets, new and certified pre-owned", logo: null, favicon: null, appIcon: null,
  colors: { brand: "#1f3cff", accent: "#c9f24d", ink: "#0d1014", paper: "#f7f7f4", radius: 14 },
  headerLayout: "split", footerTone: "dark", showConditionBadges: true,
  navigation: { header: [], footer: [], announcement: { enabled: false, text: "", link: "", tone: "ink", position: 0 } },
  seo: { defaultTitle: "", defaultDescription: "", allowIndexing: true, titleSuffix: "" },
  general: { maintenanceMode: false, maintenanceMessage: "", signupEnabled: true, emailVerificationRequired: true },
} as SessionData["site"], BOOT.site));

const FALLBACK_SHOP: SessionData["shop"] = {
  legalName: "", address: "", phone: "", supportEmail: "", openingHours: "", serviceHours: "",
  currency: { code: "BDT", symbol: "৳", decimals: 0 }, tax: { enabled: false, label: "VAT", percent: 0, included: true },
  paymentMethods: [],
  payments: { enabled: [], instructions: {}, accounts: {}, advanceMode: "none", advanceAmount: 0, codFee: 0, codEnabled: true, verificationNote: "", allowProof: true },
  delivery: { pickup: { enabled: false, location: "", hours: "", instructions: "" }, estimate: { minDays: 1, maxDays: 4 } },
  orders: { allowCustomerCancel: true },
  afterSales: { returnWindowDays: 7, newWarrantyMonths: 12, usedWarrantyDays: 30, replacementWithinDays: 3 },
  policyNotes: {},
} as SessionData["shop"];
FALLBACK_SHOP.currency = BOOT.currency ?? FALLBACK_SHOP.currency;

/** Pages can ask for the same title the server put in the HTML. */
export const bootTitle = BOOT.title;
