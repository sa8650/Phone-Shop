import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { get, setCsrf } from "./api";
import type { SessionData } from "./types";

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
    if (next.site.colors.brand) {
      const root = document.documentElement.style;
      root.setProperty("--brand", next.site.colors.brand);
      root.setProperty("--accent", next.site.colors.accent);
      root.setProperty("--ink", next.site.colors.ink);
      root.setProperty("--canvas", next.site.colors.paper);
      root.setProperty("--radius", `${next.site.colors.radius}px`);
    }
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

/** Shown only for the few milliseconds before /api/session answers, or if it cannot be reached. */
const FALLBACK_SITE: SessionData["site"] = {
  name: "Voltra", tagline: "Phones, laptops and gadgets, new and certified pre-owned", logo: null, favicon: null, appIcon: null,
  colors: { brand: "#1f3cff", accent: "#c9f24d", ink: "#0d1014", paper: "#f7f7f4", radius: 14 },
  headerLayout: "split", footerTone: "dark", showConditionBadges: true,
  navigation: { header: [], footer: [], announcement: { enabled: false, text: "", link: "", tone: "ink" } },
  seo: { defaultTitle: "Voltra", defaultDescription: "", allowIndexing: true },
  general: { maintenanceMode: false, maintenanceMessage: "", signupEnabled: true },
};
const FALLBACK_SHOP: SessionData["shop"] = {
  legalName: "", address: "", phone: "", supportEmail: "", openingHours: "", serviceHours: "",
  currency: { code: "BDT", symbol: "৳", decimals: 0 }, tax: { enabled: false, label: "VAT", percent: 0, included: true },
  payments: { enabled: [], instructions: {} as never, accounts: {} as never, advanceMode: "none", advanceAmount: 0, codFee: 0, verificationNote: "", allowProof: true },
  delivery: { pickup: { enabled: false, location: "", hours: "", instructions: "" }, estimate: { minDays: 1, maxDays: 4 } },
  orders: { allowCustomerCancel: true },
  afterSales: { returnWindowDays: 7, newWarrantyMonths: 12, usedWarrantyDays: 30, replacementWithinDays: 3 },
  policyNotes: {},
};
