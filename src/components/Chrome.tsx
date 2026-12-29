import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { ArrowUpRight, Heart, Menu, Search, ShoppingBag, User, X } from "lucide-react";
import { useSession } from "../lib/session";
import { useScrollLock, useDebounced } from "../lib/hooks";
import { get } from "../lib/api";
import { initials, money } from "../lib/format";
import type { ProductCardData, SessionData } from "../lib/types";
import { cx } from "./ui";

export function Mark({ logo, name }: { logo?: string | null; name: string }) {
  if (logo) return <img src={logo} alt={name} className="h-8 w-auto" />;
  return (
    <span className="inline-flex items-center gap-2">
      <svg width="26" height="26" viewBox="0 0 64 64" aria-hidden className="shrink-0">
        <rect width="64" height="64" rx="14" fill="var(--ink)" />
        <path d="M14 20h9l9 24 9-24h9L36 50h-8z" fill="var(--accent)" />
        <circle cx="49" cy="17" r="5" fill="var(--brand)" />
      </svg>
      <span className="display text-xl tracking-tight">{name}</span>
    </span>
  );
}

function SearchPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const debounced = useDebounced(query, 250);
  const [result, setResult] = useState<{ products: ProductCardData[]; brands: { name: string; slug: string }[]; categories: { name: string; slug: string }[] } | null>(null);
  const navigate = useNavigate();
  useScrollLock(open);
  useEffect(() => {
    if (!open) { setQuery(""); setResult(null); return; }
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  useEffect(() => {
    if (!open || debounced.trim().length < 2) { setResult(null); return; }
    const controller = new AbortController();
    get<typeof result>(`/search/suggest?q=${encodeURIComponent(debounced.trim())}`, controller.signal).then(setResult).catch(() => undefined);
    return () => controller.abort();
  }, [debounced, open]);
  if (!open) return null;
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!query.trim()) return;
    onClose();
    navigate(`/search?q=${encodeURIComponent(query.trim())}`);
  };
  return (
    <div className="fixed inset-0 z-50 bg-[color-mix(in_srgb,var(--ink)_50%,transparent)] p-3 backdrop-blur-sm sm:p-8" onClick={onClose} role="presentation">
      <div className="mx-auto max-w-3xl rounded-[var(--radius)] bg-[var(--canvas)] p-4 shadow-2xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Search the shop">
        <form onSubmit={submit} className="flex items-center gap-3 border-b border-[var(--ink)] pb-3">
          <Search size={20} aria-hidden />
          <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search phones, laptops, SKUs…" className="w-full bg-transparent text-lg outline-none placeholder:text-[var(--muted)]" aria-label="Search products" />
          <button type="button" onClick={onClose} aria-label="Close search" className="rounded p-1 hover:bg-white"><X size={18} /></button>
        </form>
        <div className="pt-4">
          {result?.products?.length ? (
            <ul className="grid gap-1">
              {result.products.map((p) => (
                <li key={p.id}>
                  <Link to={`/products/${p.slug}`} onClick={onClose} className="flex items-center gap-3 rounded-[calc(var(--radius)*0.6)] p-2 hover:bg-white">
                    {p.image ? <img src={p.image} alt="" className="size-12 rounded object-cover" /> : <span className="grid size-12 place-items-center rounded bg-white text-xs">—</span>}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{p.name}</span>
                      <span className="block text-xs text-[var(--muted)]">{p.brand ?? p.category.name} · {p.condition === "used" ? "Pre-owned" : "New"}</span>
                    </span>
                    <span className="text-sm font-semibold tabular-nums">{money(p.price)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : debounced.trim().length >= 2 ? <p className="px-2 py-6 text-sm text-[var(--muted)]">Nothing matched “{debounced.trim()}”. Try a brand or a model.</p> : (
            <div className="space-y-3 px-2 py-4">
              <p className="mono text-[var(--muted)]">Popular searches</p>
              <div className="flex flex-wrap gap-2">
                {["iPhone", "Samsung", "MacBook", "Power bank", "Smartwatch"].map((term) => (
                  <button key={term} type="button" className="chip" onClick={() => setQuery(term)}>{term}</button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function MobileMenu({ open, onClose, site, signedIn }: { open: boolean; onClose: () => void; site: SessionData["site"]; signedIn: boolean }) {
  useScrollLock(open);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 bg-[var(--canvas)] p-5 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
      <div className="flex items-center justify-between">
        <Mark logo={site.logo} name={site.name} />
        <button onClick={onClose} aria-label="Close menu" className="rounded p-2"><X size={20} /></button>
      </div>
      <nav className="mt-8 grid gap-1">
        <Link to="/shop" onClick={onClose} className="display border-b border-[var(--line)] py-3 text-2xl">All products</Link>
        {site.navigation.header.map((link) => (
          <Link key={link.href} to={link.href} onClick={onClose} className="display border-b border-[var(--line)] py-3 text-2xl">{link.label}</Link>
        ))}
      </nav>
      <div className="mt-6 grid gap-2 text-sm">
        <Link to={signedIn ? "/account" : "/login"} onClick={onClose} className="link-quiet">{signedIn ? "Your account" : "Sign in"}</Link>
        <Link to="/track-order" onClick={onClose} className="link-quiet">Track an order</Link>
        <Link to="/wishlist" onClick={onClose} className="link-quiet">Wishlist</Link>
        <Link to="/faq" onClick={onClose} className="link-quiet">FAQs</Link>
        <Link to="/contact" onClick={onClose} className="link-quiet">Contact us</Link>
      </div>
    </div>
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
    <header className="sticky top-0 z-40 border-b border-[var(--line)] bg-[color-mix(in_srgb,var(--canvas)_92%,transparent)] backdrop-blur-md">
      {announcement.enabled && announcement.text ? (
        <Link to={announcement.link || "/shop"} className="block text-center text-[0.78rem] font-semibold tracking-wide"
          style={{ background: announcement.tone === "brand" ? "var(--brand)" : announcement.tone === "accent" ? "var(--accent)" : "var(--ink)", color: announcement.tone === "accent" ? "var(--ink)" : "var(--canvas)" }}>
          <span className="wrap block py-2">{announcement.text}</span>
        </Link>
      ) : null}
      <div className="wrap">
        <div className={cx("flex items-center gap-3 py-3.5", site.headerLayout === "centered" ? "md:justify-center" : "justify-between")}>
          <div className="flex items-center gap-2">
            <button onClick={() => setMenu(true)} aria-label="Open menu" className="rounded p-1.5 lg:hidden"><Menu size={22} /></button>
            <Link to="/" aria-label={`${site.name} home`}><Mark logo={site.logo} name={site.name} /></Link>
          </div>
          {site.headerLayout === "centered" ? (
            <nav className="hidden flex-1 items-center justify-center gap-6 lg:flex" aria-label="Categories">
              {site.navigation.header.map((link) => (
                <NavLink key={link.href} to={link.href} className={({ isActive }) => cx("text-sm font-semibold hover:text-[var(--brand)]", isActive && "text-[var(--brand)]")}>{link.label}</NavLink>
              ))}
            </nav>
          ) : null}
          <div className="flex items-center gap-1 sm:gap-2">
            <button onClick={() => setSearch(true)} className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line-strong)] px-3 py-1.5 text-xs font-semibold text-[var(--muted)] hover:border-[var(--ink)] hover:text-[var(--ink)]" aria-label="Search">
              <Search size={15} /><span className="hidden md:inline">Search</span>
            </button>
            <Link to={user ? "/account" : "/login"} className="grid size-9 place-items-center rounded-full hover:bg-[var(--soft)]" aria-label={user ? "Your account" : "Sign in"}>
              {user ? <span className="grid size-7 place-items-center rounded-full bg-[var(--ink)] text-[0.65rem] font-bold text-[var(--canvas)]">{initials(user.fullName)}</span> : <User size={18} />}
            </Link>
            <Link to="/wishlist" className="relative hidden size-9 place-items-center rounded-full hover:bg-[var(--soft)] sm:grid" aria-label="Wishlist">
              <Heart size={18} />
              {counts.wishlist ? <span className="absolute -right-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-[var(--accent)] px-1 text-[0.6rem] font-bold text-[var(--ink)]">{counts.wishlist}</span> : null}
            </Link>
            <Link to="/cart" className="relative inline-flex items-center gap-1.5 rounded-full bg-[var(--ink)] px-3.5 py-2 text-xs font-bold text-[var(--canvas)]" aria-label={`Cart, ${counts.cart} items`}>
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
    <footer className={cx("mt-20", dark ? "bg-[var(--ink)] text-[var(--canvas)]" : "border-t border-[var(--line)] bg-[var(--canvas)]")}>
      <div className="wrap grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1.2fr]">
        <div>
          <div className={dark ? "text-[var(--canvas)]" : ""}><Mark logo={site.logo} name={site.name} /></div>
          <p className={cx("mt-4 max-w-xs text-sm", dark ? "text-[var(--canvas)]/65" : "text-[var(--muted)]")}>{site.tagline}</p>
          <p className={cx("mono mt-6", dark ? "text-[var(--canvas)]/50" : "text-[var(--muted)]")}>One shop, one accountable seller</p>
        </div>
        <nav aria-label="Shop">
          <p className={cx("mono", dark ? "text-[var(--canvas)]/50" : "text-[var(--muted)]")}>Shop</p>
          <ul className="mt-3 space-y-2 text-sm">
            {site.navigation.header.map((link) => <li key={link.href}><Link to={link.href} className="hover:underline">{link.label}</Link></li>)}
            <li><Link to="/shop" className="hover:underline">All products</Link></li>
          </ul>
        </nav>
        <nav aria-label="Information">
          <p className={cx("mono", dark ? "text-[var(--canvas)]/50" : "text-[var(--muted)]")}>Help</p>
          <ul className="mt-3 space-y-2 text-sm">
            {site.navigation.footer.filter((l) => !["Privacy policy", "Terms and conditions"].includes(l.label)).map((link) => (
              <li key={link.href}><Link to={link.href} className="hover:underline">{link.label}</Link></li>
            ))}
            <li><Link to="/track-order" className="hover:underline">Track an order</Link></li>
          </ul>
        </nav>
        <div>
          <p className={cx("mono", dark ? "text-[var(--canvas)]/50" : "text-[var(--muted)]")}>Talk to us</p>
          <ul className="mt-3 space-y-2 text-sm">
            {shop.phone ? <li><a href={`tel:${shop.phone}`} className="hover:underline">{shop.phone}</a></li> : null}
            {shop.supportEmail ? <li><a href={`mailto:${shop.supportEmail}`} className="hover:underline">{shop.supportEmail}</a></li> : null}
            {shop.address ? <li className={dark ? "text-[var(--canvas)]/65" : "text-[var(--muted)]"}>{shop.address}</li> : null}
            {shop.serviceHours ? <li className={dark ? "text-[var(--canvas)]/65" : "text-[var(--muted)]"}>{shop.serviceHours}</li> : null}
          </ul>
          <Link to="/contact" className={cx("mt-4 inline-flex items-center gap-1 text-sm font-semibold", dark ? "text-[var(--accent)]" : "text-[var(--brand)]")}>
            Send a message <ArrowUpRight size={14} />
          </Link>
        </div>
      </div>
      <div className={cx("border-t", dark ? "border-white/10" : "border-[var(--line)]")}>
        <div className={cx("wrap flex flex-wrap items-center justify-between gap-3 py-5 text-xs", dark ? "text-[var(--canvas)]/55" : "text-[var(--muted)]")}>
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
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded focus:bg-[var(--ink)] focus:px-3 focus:py-2 focus:text-sm focus:text-white">Skip to content</a>
      <Header />
      <main id="main" className="flex-1"><Outlet /></main>
      <Footer />
      <MobileBar />
    </div>
  );
}

/** A bottom bar on small screens so cart and account are always one thumb away. */
function MobileBar() {
  const { counts } = useSession();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-[var(--line)] bg-[var(--canvas)]/95 backdrop-blur lg:hidden" aria-label="Quick links">
      <Link to="/shop" className="flex flex-col items-center gap-1 py-2 text-[0.65rem] font-semibold"><Search size={17} />Shop</Link>
      <Link to="/wishlist" className="flex flex-col items-center gap-1 py-2 text-[0.65rem] font-semibold"><Heart size={17} />Saved{counts.wishlist ? ` (${counts.wishlist})` : ""}</Link>
      <Link to="/account" className="flex flex-col items-center gap-1 py-2 text-[0.65rem] font-semibold"><User size={17} />Account</Link>
      <Link to="/cart" className="flex flex-col items-center gap-1 py-2 text-[0.65rem] font-semibold"><ShoppingBag size={17} />Cart ({counts.cart})</Link>
    </nav>
  );
}
