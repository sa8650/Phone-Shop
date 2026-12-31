import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { ArrowUpRight, Heart, Menu, Search, ShoppingBag, User, X } from "lucide-react";
import { ThemeChoices, ThemeMenu } from "./ThemeToggle";
import { useSession } from "../lib/session";
import { useScrollLock, useDebounced } from "../lib/hooks";
import { get } from "../lib/api";
import { initials, money } from "../lib/format";
import type { ProductCardData, SessionData } from "../lib/types";
import { cx } from "./ui";
import { ChatWidget } from "./ChatWidget";

export function Mark({ logo, name }: { logo?: string | null; name: string }) {
  if (logo) return (
    <span className="inline-flex items-center gap-2">
      <img src={logo} alt={name} className="h-7 w-auto max-w-[9.5rem] object-contain sm:h-8 sm:max-w-[12rem]" />
      <span className="display hidden max-w-[9rem] truncate text-lg tracking-tight sm:max-w-none sm:text-xl lg:inline">{name}</span>
    </span>
  );
  return (
    <span className="inline-flex items-center gap-2">
      <svg width="26" height="26" viewBox="0 0 64 64" aria-hidden className="shrink-0">
        <rect width="64" height="64" rx="14" fill="currentColor" />
        <path d="M14 20h9l9 24 9-24h9L36 50h-8z" fill="var(--accent)" />
        <circle cx="49" cy="17" r="5" fill="var(--brand)" />
      </svg>
      <span className="display max-w-[9rem] truncate text-lg tracking-tight sm:max-w-none sm:text-xl">{name}</span>
    </span>
  );
}

function SearchPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const debounced = useDebounced(query, 250);
  const [result, setResult] = useState<{ products: ProductCardData[]; brands: { name: string; slug: string }[]; categories: { name: string; slug: string }[] } | null>(null);
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState(false);
  const navigate = useNavigate();
  useScrollLock(open);
  useEffect(() => {
    if (!open) { setQuery(""); setResult(null); setFetchError(false); return; }
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  useEffect(() => {
    if (!open || debounced.trim().length < 2) { setResult(null); setFetching(false); setFetchError(false); return; }
    const controller = new AbortController();
    setFetching(true); setFetchError(false);
    get<typeof result>(`/search/suggest?q=${encodeURIComponent(debounced.trim())}`, controller.signal)
      .then((data) => { setResult(data); setFetching(false); })
      .catch(() => { setFetching(false); setFetchError(true); });
    return () => controller.abort();
  }, [debounced, open]);
  if (!open) return null;
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!query.trim()) return;
    onClose();
    navigate(`/search?q=${encodeURIComponent(query.trim())}`);
  };
  const hasQuery = debounced.trim().length >= 2;
  const hasProducts = Boolean(result?.products?.length);
  return createPortal(
    <div className="fixed inset-0 z-[9100] flex items-start justify-center bg-[color-mix(in_srgb,var(--ink)_50%,transparent)] p-3 pt-[10vh] backdrop-blur-sm sm:p-6 sm:pt-[12vh]" onClick={onClose} role="presentation">
      <div className="w-full max-w-lg rounded-[var(--radius)] bg-[var(--canvas)] shadow-2xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Search the shop">
        <form onSubmit={submit} className="flex items-center gap-2 border-b border-[var(--line)] px-4 py-3">
          <Search size={18} className="shrink-0 text-[var(--muted)]" aria-hidden />
          <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search phones, laptops, SKUs…" className="w-full bg-transparent text-base outline-none placeholder:text-[var(--muted)]" aria-label="Search products" />
          {query ? <button type="button" onClick={() => setQuery("")} aria-label="Clear" className="shrink-0 rounded p-0.5 text-[var(--muted)] hover:text-[var(--ink)]"><X size={16} /></button> : null}
          <button type="button" onClick={onClose} aria-label="Close search" className="shrink-0 rounded p-0.5 text-[var(--muted)] hover:text-[var(--ink)]"><X size={16} /></button>
        </form>
        <div className="max-h-[60vh] overflow-y-auto px-4 py-3">
          {fetching ? (
            <div className="grid gap-2 py-2">
              {[1, 2, 3].map((i) => <div key={i} className="flex items-center gap-3 rounded-lg p-2"><div className="skeleton size-10 rounded-lg" /><div className="flex-1 space-y-1.5"><div className="skeleton h-3.5 w-3/4 rounded" /><div className="skeleton h-3 w-1/2 rounded" /></div></div>)}
            </div>
          ) : fetchError ? (
            <p className="py-6 text-center text-sm text-[var(--muted)]">Could not reach the shop. Check your connection and try again.</p>
          ) : hasProducts ? (
            <ul className="grid gap-0.5">
              {result!.products.map((p) => (
                <li key={p.id}>
                  <Link to={`/products/${p.slug}`} onClick={onClose} className="flex items-center gap-3 rounded-lg p-2 hover:bg-[var(--soft)]">
                    {p.image ? <img src={p.image} alt="" className="size-10 shrink-0 rounded-lg object-cover" /> : <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[var(--card)] text-xs text-[var(--muted)]">—</span>}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{p.name}</span>
                      <span className="block text-xs text-[var(--muted)]">{p.brand ?? p.category.name} · {p.condition === "used" ? "Pre-owned" : "New"}</span>
                    </span>
                    <span className="shrink-0 text-sm font-semibold tabular-nums">{money(p.price)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : hasQuery ? (
            <p className="py-6 text-center text-sm text-[var(--muted)]">Nothing matched “{debounced.trim()}”</p>
          ) : (
            <div className="space-y-3 py-2">
              <p className="text-xs font-semibold text-[var(--muted)]">Popular searches</p>
              <div className="flex flex-wrap gap-2">
                {["iPhone", "Samsung", "MacBook", "Power bank", "Smartwatch"].map((term) => (
                  <button key={term} type="button" className="chip" onClick={() => setQuery(term)}>{term}</button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function MobileMenu({ open, onClose, site, signedIn }: { open: boolean; onClose: () => void; site: SessionData["site"]; signedIn: boolean }) {
  useScrollLock(open);
  if (!open) return null;
  return createPortal(
    <>
      <div className="fixed inset-0 z-[9000] bg-black/50 backdrop-blur-sm lg:hidden" onClick={onClose} aria-hidden="true" />
      <div className="fixed inset-y-0 left-0 z-[9001] w-full max-w-sm overflow-y-auto overscroll-contain bg-[var(--canvas)] shadow-2xl lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
        <div className="flex min-h-dvh flex-col p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          <div className="flex items-center justify-between gap-3">
            <Mark logo={site.logo} name={site.name} />
            <button onClick={onClose} aria-label="Close menu" className="grid size-9 shrink-0 place-items-center rounded-full border border-[var(--line)] hover:bg-[var(--soft)]"><X size={20} /></button>
          </div>
          <nav className="mt-8 grid gap-1">
            <Link to="/shop" onClick={onClose} className="display border-b border-[var(--line)] py-3 text-xl">All products</Link>
            {site.navigation.header.map((link) => (
              <Link key={link.href} to={link.href} onClick={onClose} className="display border-b border-[var(--line)] py-3 text-xl">{link.label}</Link>
            ))}
          </nav>
          <div className="mt-6 grid gap-2 text-sm">
            <Link to={signedIn ? "/account" : "/login"} onClick={onClose} className="link-quiet">{signedIn ? "Your account" : "Sign in"}</Link>
            <Link to="/track-order" onClick={onClose} className="link-quiet">Track an order</Link>
            <Link to="/wishlist" onClick={onClose} className="link-quiet">Wishlist</Link>
            <Link to="/faq" onClick={onClose} className="link-quiet">FAQs</Link>
            <Link to="/contact" onClick={onClose} className="link-quiet">Contact us</Link>
          </div>
          <div className="mt-auto pt-8">
            <p className="mono mb-2 text-[var(--muted)]">Theme</p>
            <ThemeChoices className="w-full" />
          </div>
        </div>
      </div>
    </>,
    document.body,
  );
}

export function Header() {
  const { site, user, counts } = useSession();
  const [search, setSearch] = useState(false);
  const [menu, setMenu] = useState(false);
  const location = useLocation();
  useEffect(() => { setMenu(false); setSearch(false); }, [location.pathname]);
  const announcement = site.navigation.announcement;
  return (
    <header className="no-print sticky top-0 z-40 border-b border-[var(--line)] bg-[color-mix(in_srgb,var(--canvas)_92%,transparent)] backdrop-blur-md">
      {announcement.enabled && announcement.text ? (
        <Link to={announcement.link || "/shop"} className="block text-center text-[0.78rem] font-semibold tracking-wide"
          style={{ background: announcement.tone === "brand" ? "var(--brand)" : announcement.tone === "accent" ? "var(--accent)" : "var(--ink)", color: announcement.tone === "accent" ? "var(--ink)" : "var(--canvas)" }}>
          <span className="wrap block py-2">{announcement.text}</span>
        </Link>
      ) : null}
      <div className="wrap">
        <div className={cx("flex items-center gap-2 py-3 sm:gap-3 sm:py-3.5", site.headerLayout === "centered" ? "md:justify-center" : "justify-between")}>
          <div className="flex min-w-0 items-center gap-2">
            <button onClick={() => setMenu(true)} aria-label="Open menu" className="rounded p-1.5 lg:hidden"><Menu size={22} /></button>
            <Link to="/" aria-label={`${site.name} home`} className="min-w-0"><Mark logo={site.logo} name={site.name} /></Link>
          </div>
          {site.headerLayout === "centered" ? (
            <nav className="hidden flex-1 items-center justify-center gap-6 lg:flex" aria-label="Categories">
              {site.navigation.header.map((link) => (
                <NavLink key={link.href} to={link.href} className={({ isActive }) => cx("text-sm font-semibold hover:text-[var(--brand)]", isActive && "text-[var(--brand)]")}>{link.label}</NavLink>
              ))}
            </nav>
          ) : null}
          <div className="flex shrink-0 items-center gap-0.5 sm:gap-2">
            <button onClick={() => setSearch(true)} className="inline-flex size-9 items-center justify-center gap-1.5 rounded-full border border-[var(--line-strong)] text-xs font-semibold text-[var(--muted)] hover:border-[var(--ink)] hover:text-[var(--ink)] md:w-auto md:px-3 md:py-1.5" aria-label="Search">
              <Search size={15} /><span className="hidden md:inline">Search</span>
            </button>
            <div className="hidden sm:block"><ThemeMenu /></div>
            <Link to={user ? "/account" : "/login"} className="grid size-9 place-items-center rounded-full hover:bg-[var(--soft)]" aria-label={user ? "Your account" : "Sign in"}>
              {user ? <span className="grid size-7 place-items-center rounded-full bg-[var(--inverse-bg)] text-[0.65rem] font-bold text-[var(--inverse-fg)]">{initials(user.fullName)}</span> : <User size={18} />}
            </Link>
            <Link to="/wishlist" className="relative hidden size-9 place-items-center rounded-full hover:bg-[var(--soft)] sm:grid" aria-label="Wishlist">
              <Heart size={18} />
              {counts.wishlist ? <span className="absolute -right-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-[var(--accent)] px-1 text-[0.6rem] font-bold text-[var(--ink)]">{counts.wishlist}</span> : null}
            </Link>
            <Link to="/cart" className="relative inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--ink)] px-2.5 text-xs font-bold text-[var(--canvas)] sm:px-3.5" aria-label={`Cart, ${counts.cart} items`}>
              <ShoppingBag size={15} /><span className="tabular-nums">{counts.cart}</span>
            </Link>
          </div>
        </div>
        {site.headerLayout !== "centered" ? (
          <nav className="scroll-x no-scrollbar hidden items-center gap-7 border-t border-[var(--line)] py-2.5 lg:flex" aria-label="Categories">
            <NavLink to="/shop" className={({ isActive }) => cx("shrink-0 text-[0.82rem] font-semibold", isActive ? "text-[var(--brand)]" : "hover:text-[var(--brand)]")}>All products</NavLink>
            {site.navigation.header.map((link) => (
              <NavLink key={link.href} to={link.href} className={({ isActive }) => cx("shrink-0 text-[0.82rem] font-semibold", isActive ? "text-[var(--brand)]" : "hover:text-[var(--brand)]")}>{link.label}</NavLink>
            ))}
            <span className="ml-auto flex shrink-0 items-center gap-4 text-[0.72rem] text-[var(--muted)]">
              <Link to="/shop?condition=used" className="hover:text-[var(--ink)]">Pre-owned, honestly graded</Link>
              <Link to="/track-order" className="hover:text-[var(--ink)]">Track an order</Link>
            </span>
          </nav>
        ) : null}
      </div>
      <SearchPanel open={search} onClose={() => setSearch(false)} />
      <MobileMenu open={menu} onClose={() => setMenu(false)} site={site} signedIn={Boolean(user)} />
    </header>
  );
}

export function Footer() {
  const { site, shop } = useSession();
  const tone = site.footerTone;
  const dark = tone === "dark";
  return (
    <footer className={cx("no-print mt-20", dark ? "bg-[var(--inverse-bg)] text-[var(--inverse-fg)]" : "border-t border-[var(--line)] bg-[var(--canvas)]")}>
      <div className="wrap grid gap-8 py-12 pb-[calc(5rem+env(safe-area-inset-bottom))] sm:grid-cols-2 sm:gap-10 lg:grid-cols-[1.4fr_1fr_1fr_1.2fr] lg:pb-14">
        <div>
          <div className={dark ? "text-[var(--inverse-fg)]" : ""}><Mark logo={site.logo} name={site.name} /></div>
          <p className={cx("mt-4 max-w-xs text-sm", dark ? "text-[color-mix(in_srgb,var(--inverse-fg)_70%,transparent)]" : "text-[var(--muted)]")}>{site.tagline}</p>
          <p className={cx("mono mt-6", dark ? "text-[color-mix(in_srgb,var(--inverse-fg)_55%,transparent)]" : "text-[var(--muted)]")}>One shop, one accountable seller</p>
        </div>
        <nav aria-label="Shop">
          <p className={cx("mono", dark ? "text-[color-mix(in_srgb,var(--inverse-fg)_55%,transparent)]" : "text-[var(--muted)]")}>Shop</p>
          <ul className="mt-3 space-y-2 text-sm">
            {site.navigation.header.map((link) => <li key={link.href}><Link to={link.href} className="hover:underline">{link.label}</Link></li>)}
            <li><Link to="/shop" className="hover:underline">All products</Link></li>
          </ul>
        </nav>
        <nav aria-label="Information">
          <p className={cx("mono", dark ? "text-[color-mix(in_srgb,var(--inverse-fg)_55%,transparent)]" : "text-[var(--muted)]")}>Help</p>
          <ul className="mt-3 space-y-2 text-sm">
            {site.navigation.footer.filter((l) => !["Privacy policy", "Terms and conditions"].includes(l.label)).map((link) => (
              <li key={link.href}><Link to={link.href} className="hover:underline">{link.label}</Link></li>
            ))}
            <li><Link to="/track-order" className="hover:underline">Track an order</Link></li>
          </ul>
        </nav>
        <div>
          <p className={cx("mono", dark ? "text-[color-mix(in_srgb,var(--inverse-fg)_55%,transparent)]" : "text-[var(--muted)]")}>Talk to us</p>
          <ul className="mt-3 space-y-2 text-sm">
            {shop.phone ? <li><a href={`tel:${shop.phone}`} className="hover:underline">{shop.phone}</a></li> : null}
            {shop.supportEmail ? <li><a href={`mailto:${shop.supportEmail}`} className="hover:underline">{shop.supportEmail}</a></li> : null}
            {shop.address ? <li className={dark ? "text-[color-mix(in_srgb,var(--inverse-fg)_70%,transparent)]" : "text-[var(--muted)]"}>{shop.address}</li> : null}
            {shop.serviceHours ? <li className={dark ? "text-[color-mix(in_srgb,var(--inverse-fg)_70%,transparent)]" : "text-[var(--muted)]"}>{shop.serviceHours}</li> : null}
          </ul>
          <Link to="/contact" className={cx("mt-4 inline-flex items-center gap-1 text-sm font-semibold", dark ? "text-[var(--accent)]" : "text-[var(--brand)]")}>
            Send a message <ArrowUpRight size={14} />
          </Link>
        </div>
      </div>
      <div className={cx("border-t", dark ? "border-[color-mix(in_srgb,var(--inverse-fg)_15%,transparent)]" : "border-[var(--line)]")}>
        <div className={cx("wrap flex flex-wrap items-center justify-between gap-3 py-5 text-xs", dark ? "text-[color-mix(in_srgb,var(--inverse-fg)_60%,transparent)]" : "text-[var(--muted)]")}>
          <p>© {new Date().getFullYear()} {shop.legalName || site.name}. All prices in {shop.currency.code}.</p>
          <div className="flex flex-wrap items-center gap-4">
            <Link to="/privacy" className="hover:underline">Privacy</Link>
            <Link to="/terms" className="hover:underline">Terms</Link>
            <span className="mono">Payments verified by hand</span>
          </div>
        </div>
      </div>
    </footer>
  );
}

export function StoreLayout() {
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded focus:bg-[var(--inverse-bg)] focus:px-3 focus:py-2 focus:text-sm focus:text-[var(--inverse-fg)]">Skip to content</a>
      <Header />
      <main id="main" className="flex-1 pb-[calc(3.25rem+env(safe-area-inset-bottom))] lg:pb-0"><Outlet /></main>
      <Footer />
      <ChatWidget />
      <MobileBar />
    </div>
  );
}

/** A bottom bar on small screens so cart and account are always one thumb away. */
function MobileBar() {
  const { counts } = useSession();
  return (
    <nav className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-[var(--line)] bg-[color-mix(in_srgb,var(--canvas)_95%,transparent)] pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" aria-label="Quick links">
      <Link to="/shop" className="flex flex-col items-center gap-1 py-2 text-[0.65rem] font-semibold"><Search size={17} />Shop</Link>
      <Link to="/wishlist" className="flex flex-col items-center gap-1 py-2 text-[0.65rem] font-semibold"><Heart size={17} />Saved{counts.wishlist ? ` (${counts.wishlist})` : ""}</Link>
      <Link to="/account" className="flex flex-col items-center gap-1 py-2 text-[0.65rem] font-semibold"><User size={17} />Account</Link>
      <Link to="/cart" className="flex flex-col items-center gap-1 py-2 text-[0.65rem] font-semibold"><ShoppingBag size={17} />Cart ({counts.cart})</Link>
    </nav>
  );
}
