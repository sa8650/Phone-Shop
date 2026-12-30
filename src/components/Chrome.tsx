import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { ArrowUpRight, Heart, Loader2, Menu, Search, ShoppingBag, User, X } from "lucide-react";
import { ThemeChoices, ThemeMenu } from "./ThemeToggle";
import { useSession } from "../lib/session";
import { useScrollLock, useDebounced } from "../lib/hooks";
import { get } from "../lib/api";
import { initials, money } from "../lib/format";
import type { ProductCardData, SessionData } from "../lib/types";
import { cx } from "./ui";
import { ChatWidget } from "./ChatWidget";

export function Mark({ logo, name }: { logo?: string | null; name: string }) {
  if (logo) return <img src={logo} alt={name} className="h-7 w-auto max-w-[9.5rem] object-contain sm:h-8 sm:max-w-[12rem]" />;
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

interface Suggestion {
  products: ProductCardData[];
  brands: { name: string; slug: string }[];
  categories: { name: string; slug: string }[];
}

const POPULAR_SEARCHES = ["iPhone", "Samsung", "MacBook", "Power bank", "Smartwatch"];

function SearchPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const debounced = useDebounced(query, 220);
  const [result, setResult] = useState<Suggestion | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const shop = useSession().shop;
  useScrollLock(open);

  useEffect(() => {
    if (!open) { setQuery(""); setResult(null); setError(null); setActive(-1); return; }
    const focus = requestAnimationFrame(() => input.current?.focus());
    return () => cancelAnimationFrame(focus);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const term = debounced.trim();
  useEffect(() => {
    if (!open || term.length < 2) { setResult(null); setLoading(false); setError(null); setActive(-1); return; }
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    get<Suggestion>(`/search/suggest?q=${encodeURIComponent(term)}`, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setResult(data);
        setActive(-1);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setResult(null);
        setError(err instanceof Error ? err.message : "Search is unavailable right now.");
        setLoading(false);
      });
    return () => controller.abort();
  }, [term, open]);

  const items = useMemo(() => {
    if (!result) return [];
    return [
      ...result.products.map((p) => ({ key: `p-${p.id}`, label: p.name, to: `/products/${p.slug}`, product: p })),
      ...result.brands.map((b) => ({ key: `b-${b.slug}`, label: b.name, to: `/shop?brand=${encodeURIComponent(b.slug)}`, product: null })),
      ...result.categories.map((c) => ({ key: `c-${c.slug}`, label: c.name, to: `/shop?category=${encodeURIComponent(c.slug)}`, product: null })),
    ];
  }, [result]);

  useEffect(() => { setActive(-1); }, [query]);

  const go = useCallback((to: string) => {
    onClose();
    navigate(to);
  }, [navigate, onClose]);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const value = query.trim();
    if (!value) return;
    if (active >= 0 && items[active]) { go(items[active]!.to); return; }
    if (items.length === 1) { go(items[0]!.to); return; }
    go(`/search?q=${encodeURIComponent(value)}`);
  };

  const onInputKey = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" && items.length) {
      event.preventDefault();
      setActive((current) => (current + 1) % items.length);
    } else if (event.key === "ArrowUp" && items.length) {
      event.preventDefault();
      setActive((current) => (current <= 0 ? items.length - 1 : current - 1));
    } else if (event.key === "Enter" && active >= 0 && items[active]) {
      event.preventDefault();
      go(items[active]!.to);
    }
  };

  if (!open) return null;
  const showResults = term.length >= 2 && !loading && !error && result;
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-start justify-center bg-[color-mix(in_srgb,var(--ink)_55%,transparent)] px-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-sm sm:px-6 sm:pt-[8vh]"
      onClick={onClose} role="presentation">
      <div className="card flex max-h-[calc(100dvh-1.5rem)] w-full max-w-xl flex-col overflow-hidden shadow-2xl sm:max-h-[min(34rem,84dvh)]"
        onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Search the shop">
        <form onSubmit={submit} className="flex shrink-0 items-center gap-2 border-b border-[var(--line)] px-3 py-2">
          <Search size={17} className="shrink-0 text-[var(--muted)]" aria-hidden />
          <input ref={input} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onInputKey}
            placeholder="Search phones, laptops, SKUs…" className="search-input min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[var(--muted)]"
            aria-label="Search products" role="combobox" aria-expanded={Boolean(showResults && items.length)}
            aria-controls="search-results" aria-activedescendant={active >= 0 ? `search-option-${active}` : undefined} autoComplete="off" />
          {loading ? <Loader2 size={15} className="shrink-0 animate-spin text-[var(--muted)]" aria-hidden /> : null}
          <button type="button" onClick={onClose} aria-label="Close search" className="grid size-8 shrink-0 place-items-center rounded-full text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)]"><X size={16} /></button>
        </form>
        <div id="search-results" className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2" aria-live="polite">
          {loading ? (
            <div className="space-y-2 p-2" aria-busy="true"><div className="skeleton h-12" /><div className="skeleton h-12" /><div className="skeleton h-12" /></div>
          ) : error ? (
            <div className="px-3 py-6 text-center">
              <p className="text-sm font-semibold">Search could not load</p>
              <p className="mt-1 text-xs text-[var(--muted)]">{error}</p>
              <button type="button" className="link mt-2 text-xs" onClick={() => setQuery(query.trim() + " ")}>Try again</button>
            </div>
          ) : showResults && items.length ? (
            <ul className="space-y-0.5" role="listbox" aria-label="Search suggestions">
              {items.map((item, index) => (
                <li key={item.key} id={`search-option-${index}`} role="option" aria-selected={active === index}>
                  <button type="button" onMouseEnter={() => setActive(index)} onClick={() => go(item.to)}
                    className={cx("flex w-full items-center gap-2.5 rounded-[calc(var(--radius)*0.6)] p-1.5 text-left transition-colors", active === index ? "bg-[var(--soft)]" : "hover:bg-[var(--soft)]")}>
                    {item.product ? (
                      item.product.image
                        ? <img src={item.product.image} alt="" className="size-10 shrink-0 rounded object-cover" />
                        : <span className="grid size-10 shrink-0 place-items-center rounded bg-[var(--soft)] text-[var(--muted)]">—</span>
                    ) : (
                      <span className="grid size-10 shrink-0 place-items-center rounded bg-[var(--soft)] text-[var(--muted)]"><Search size={14} aria-hidden /></span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{item.label}</span>
                      <span className="block truncate text-xs text-[var(--muted)]">
                        {item.product
                          ? `${item.product.brand ?? item.product.category.name} · ${item.product.condition === "used" ? "Pre-owned" : "New"} · ${item.product.stock > 0 ? "In stock" : "Out of stock"}`
                          : item.key.startsWith("b-") ? "Brand" : "Category"}
                      </span>
                    </span>
                    {item.product ? (
                      <span className="shrink-0 text-sm font-semibold tabular-nums">{money(item.product.price, shop.currency.symbol, shop.currency.decimals)}</span>
                    ) : <ArrowUpRight size={14} className="shrink-0 text-[var(--muted)]" aria-hidden />}
                  </button>
                </li>
              ))}
              <li className="border-t border-[var(--line)] pt-1">
                <button type="button" onClick={() => go(`/search?q=${encodeURIComponent(term)}`)} className="w-full rounded-[calc(var(--radius)*0.6)] px-2 py-2 text-left text-xs font-semibold text-[var(--brand)] hover:bg-[var(--soft)]">
                  See all results for “{term}”
                </button>
              </li>
            </ul>
          ) : showResults ? (
            <div className="px-3 py-7 text-center">
              <p className="text-sm font-semibold">Nothing matched “{term}”</p>
              <p className="mt-1 text-xs text-[var(--muted)]">Try a brand, a model or a SKU.</p>
            </div>
          ) : (
            <div className="space-y-2 p-1">
              <p className="mono px-2 text-[var(--muted)]">Popular searches</p>
              <div className="flex flex-wrap gap-1.5 px-2 pb-1">
                {POPULAR_SEARCHES.map((t) => (
                  <button key={t} type="button" className="chip min-h-8" onClick={() => { setQuery(t); input.current?.focus(); }}>{t}</button>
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
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[60] lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
      <button type="button" className="absolute inset-0 bg-[color-mix(in_srgb,var(--ink)_50%,transparent)]" aria-label="Close menu" onClick={onClose} />
      <div className="relative flex h-dvh w-[min(20rem,88vw)] flex-col overflow-y-auto overscroll-contain bg-[var(--canvas)] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <Mark logo={site.logo} name={site.name} />
          <button type="button" onClick={onClose} aria-label="Close menu" className="grid size-9 shrink-0 place-items-center rounded-full border border-[var(--line)]"><X size={20} /></button>
        </div>
        <nav className="mt-7 grid gap-0.5">
          <Link to="/shop" onClick={onClose} className="display border-b border-[var(--line)] py-3 text-xl">All products</Link>
          {site.navigation.header.map((link) => (
            <Link key={link.href} to={link.href} onClick={onClose} className="display border-b border-[var(--line)] py-3 text-xl">{link.label}</Link>
          ))}
        </nav>
        <div className="mt-5 grid gap-1 text-sm">
          <Link to={signedIn ? "/account" : "/login"} onClick={onClose} className="link-quiet py-2">{signedIn ? "Your account" : "Sign in"}</Link>
          <Link to="/track-order" onClick={onClose} className="link-quiet py-2">Track an order</Link>
          <Link to="/wishlist" onClick={onClose} className="link-quiet py-2">Wishlist</Link>
          <Link to="/faq" onClick={onClose} className="link-quiet py-2">FAQs</Link>
          <Link to="/contact" onClick={onClose} className="link-quiet py-2">Contact us</Link>
        </div>
        <div className="mt-auto pt-7">
          <p className="mono mb-2 text-[var(--muted)]">Theme</p>
          <ThemeChoices className="w-full" />
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** The announcement bar is ordered alongside banners; only one bar is shown, at its saved position. */
function AnnouncementBar({ announcement }: { announcement: SessionData["site"]["navigation"]["announcement"] }) {
  if (!announcement.enabled || !announcement.text) return null;
  const className = "block text-center text-[0.78rem] font-semibold tracking-wide";
  const style = {
    background: announcement.tone === "brand" ? "var(--brand)" : announcement.tone === "accent" ? "var(--accent)" : "var(--ink)",
    color: announcement.tone === "accent" ? "var(--ink)" : "var(--canvas)",
  };
  const body = <span className="wrap block py-2">{announcement.text}</span>;
  return /^https?:\/\//i.test(announcement.link)
    ? <div className={className} style={style}><a href={announcement.link} target="_blank" rel="noopener noreferrer">{body}</a></div>
    : <Link to={announcement.link || "/shop"} className={className} style={style}>{body}</Link>;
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
      {(announcement.position ?? 0) <= 0 ? <AnnouncementBar announcement={announcement} /> : null}
      <div className="wrap">
        <div className={cx("flex items-center gap-2 py-3 sm:gap-3 sm:py-3.5", site.headerLayout === "centered" ? "md:justify-center" : "justify-between")}>
          <div className="flex min-w-0 items-center gap-2">
            <button type="button" onClick={() => setMenu(true)} aria-label="Open menu" aria-expanded={menu} className="grid size-9 place-items-center rounded-full lg:hidden"><Menu size={22} /></button>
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
            <button type="button" onClick={() => setSearch(true)} className="inline-flex size-9 items-center justify-center gap-1.5 rounded-full border border-[var(--line-strong)] text-xs font-semibold text-[var(--muted)] hover:border-[var(--ink)] hover:text-[var(--ink)] md:w-auto md:px-3 md:py-1.5" aria-label="Search">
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
      {(announcement.position ?? 0) > 0 ? <AnnouncementBar announcement={announcement} /> : null}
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
          <p className={cx("mono mt-6", dark ? "text-[color-mix(in_srgb,var(--inverse-fg)_55%,transparent)]" : "text-[var(--muted)]")}>One shop, one seller you can reach</p>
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
            <span className="mono">Advance payments checked by a person</span>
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
