import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import {
  AlertTriangle, ArrowLeft, Bell, Boxes, ChartNoAxesCombined, ClipboardList, Cog, FileText,
  Image as ImageIcon, LayoutDashboard, LifeBuoy, LogOut, Mail, Menu, MessageSquare, PackageSearch,
  CreditCard, ReceiptText, RotateCcw, ShieldCheck, ShoppingBag, Star, Store, Tags, TicketPercent, Users, X,
} from "lucide-react";
import { post } from "../lib/api";
import { useAsync, useDocumentTitle, useScrollLock } from "../lib/hooks";
import { useSession } from "../lib/session";
import { dateTime } from "../lib/format";
import { Loading, cx } from "../components/ui";
import { ThemeChoices, ThemeMenu } from "../components/ThemeToggle";

interface NavItem { to: string; label: string; icon: React.ReactNode; permission?: string; badge?: keyof Badges }
interface Badges { payments: number; reviews: number; messages: number; chats: number; returns: number; notifications: number }

const GROUPS: { label: string; items: NavItem[] }[] = [
  { label: "Today", items: [
    { to: "/console", label: "Dashboard", icon: <LayoutDashboard size={16} />, permission: "dashboard.view" },
    { to: "/console/orders", label: "Orders", icon: <ShoppingBag size={16} />, permission: "orders.view" },
    { to: "/console/payments", label: "Payments", icon: <ReceiptText size={16} />, permission: "orders.view", badge: "payments" },
    { to: "/console/returns", label: "Returns", icon: <RotateCcw size={16} />, permission: "orders.refund", badge: "returns" },
  ] },
  { label: "Catalogue", items: [
    { to: "/console/products", label: "Products", icon: <PackageSearch size={16} />, permission: "products.view" },
    { to: "/console/inventory", label: "Inventory", icon: <Boxes size={16} />, permission: "products.view" },
    { to: "/console/categories", label: "Categories", icon: <Tags size={16} />, permission: "catalog.manage" },
    { to: "/console/brands", label: "Brands", icon: <Store size={16} />, permission: "catalog.manage" },
    { to: "/console/reviews", label: "Reviews", icon: <Star size={16} />, permission: "reviews.moderate", badge: "reviews" },
  ] },
  { label: "Growth", items: [
    { to: "/console/coupons", label: "Coupons", icon: <TicketPercent size={16} />, permission: "coupons.manage" },
    { to: "/console/banners", label: "Banners", icon: <ImageIcon size={16} />, permission: "promotions.manage" },
    { to: "/console/homepage", label: "Homepage", icon: <LayoutDashboard size={16} />, permission: "homepage.manage" },
    { to: "/console/analytics", label: "Analytics", icon: <ChartNoAxesCombined size={16} />, permission: "dashboard.view" },
  ] },
  { label: "People", items: [
    { to: "/console/customers", label: "Customers", icon: <Users size={16} />, permission: "customers.view" },
    { to: "/console/chats", label: "Chats", icon: <MessageSquare size={16} />, permission: "messages.manage", badge: "chats" },
    { to: "/console/messages", label: "Messages", icon: <Mail size={16} />, permission: "messages.manage", badge: "messages" },
    { to: "/console/newsletter", label: "Newsletter", icon: <Mail size={16} />, permission: "newsletter.manage" },
    { to: "/console/staff", label: "Staff", icon: <ShieldCheck size={16} />, permission: "staff.manage" },
  ] },
  { label: "The shop", items: [
    { to: "/console/pages", label: "Pages", icon: <FileText size={16} />, permission: "content.manage" },
    { to: "/console/faqs", label: "FAQs", icon: <LifeBuoy size={16} />, permission: "content.manage" },
    { to: "/console/payment-methods", label: "Payment methods", icon: <CreditCard size={16} />, permission: "settings.shop" },
    { to: "/console/settings", label: "Settings", icon: <Cog size={16} />, permission: "settings.site" },
    { to: "/console/health", label: "Health", icon: <AlertTriangle size={16} /> },
    { to: "/console/audit", label: "Audit log", icon: <ClipboardList size={16} />, permission: "audit.view" },
  ] },
];

const can = (permissions: string[] | undefined, permission?: string): boolean =>
  !permission || Boolean(permissions?.some((p) => p === "*" || p === permission));

export function ConsoleShell() {
  const { user, loading, site, signOut } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const [menu, setMenu] = useState(false);
  useScrollLock(menu);
  const [bell, setBell] = useState(false);
  useDocumentTitle(`Console · ${site.name}`);

  const allowed = can(user?.permissions, "dashboard.view") || can(user?.permissions, "orders.view") || can(user?.permissions, "products.view");
  useEffect(() => { if (!loading && !user) navigate(`/login?next=${encodeURIComponent(location.pathname)}`, { replace: true }); }, [loading, user, navigate, location.pathname]);
  useEffect(() => { setMenu(false); setBell(false); }, [location.pathname]);

  const notifications = useAsync<{ notifications: { id: string; kind: string; title: string; body: string; link: string; created_at: number; read_at: number | null }[]; unread: number }>(
    (signal) => (user ? import("../lib/api").then(({ get }) => get("/admin/notifications", signal)) : Promise.resolve({ notifications: [], unread: 0 })), [user?.id]);
  const counts = useAsync<{ paymentsToVerify: number; reviewsPending: number; messagesNew: number; chatsUnread: number; returnsOpen: number }>(
    (signal) => (user ? import("../lib/api").then(({ get }) => get<{ counts: Record<string, number> }>("/admin/dashboard?range=today", signal)).then((d) => ({
      paymentsToVerify: Number(d.counts?.paymentsToVerify ?? 0), reviewsPending: Number(d.counts?.reviewsPending ?? 0),
      messagesNew: Number(d.counts?.messagesNew ?? 0), chatsUnread: Number(d.counts?.chatsUnread ?? 0), returnsOpen: Number(d.counts?.returnsOpen ?? 0),
    })) : Promise.resolve({ paymentsToVerify: 0, reviewsPending: 0, messagesNew: 0, chatsUnread: 0, returnsOpen: 0 })), [user?.id]);

  if (loading) return <div className="wrap py-16"><Loading rows={5} /></div>;
  if (!user) return <div className="wrap py-16 text-sm text-[var(--muted)]">Taking you to sign in…</div>;
  if (!allowed) {
    return (
      <div className="wrap max-w-lg py-16">
        <h1 className="display text-2xl">This console is for staff</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">Your account does not have a staff role. Ask the shop owner to give you one, or keep shopping as a customer.</p>
        <div className="mt-4 flex gap-2"><Link to="/" className="btn btn-primary">Back to the shop</Link><Link to="/account" className="btn btn-ghost">Your account</Link></div>
      </div>
    );
  }

  const badges: Badges = {
    payments: Number(counts.data?.paymentsToVerify ?? 0), reviews: Number(counts.data?.reviewsPending ?? 0),
    messages: Number(counts.data?.messagesNew ?? 0), chats: Number(counts.data?.chatsUnread ?? 0), returns: Number(counts.data?.returnsOpen ?? 0),
    notifications: notifications.data?.unread ?? 0,
  };

  return (
    <div className="console-shell min-h-dvh bg-[var(--soft)] lg:grid lg:h-dvh lg:grid-cols-[256px_minmax(0,1fr)] lg:overflow-hidden">
      {/* The sidebar is its own scroll container on desktop, so the content pane never moves with it. */}
      <aside className={cx(
        "no-print fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col overflow-y-auto overscroll-contain bg-[var(--inverse-bg)] px-3 py-4 text-[var(--inverse-fg)] transition-transform duration-200 lg:static lg:z-auto lg:h-dvh lg:w-auto lg:max-w-none lg:translate-x-0",
        menu ? "translate-x-0" : "-translate-x-full",
      )} aria-label="Console navigation">
        <div className="flex items-center justify-between gap-2 px-2">
          <Link to="/console" className="flex min-w-0 items-center gap-2">
            {site.logo
              ? <img src={site.logo} alt={site.name} className="h-7 w-auto max-w-[7rem] object-contain" />
              : <span className="grid size-8 shrink-0 place-items-center rounded bg-[var(--accent)] text-sm font-black text-[#0d1014]">{(site.name || "V").slice(0, 1).toUpperCase()}</span>}
            <span className="min-w-0 truncate text-sm font-bold">{site.name} console</span>
          </Link>
          <button type="button" className="grid size-8 shrink-0 place-items-center rounded hover:bg-white/10 lg:hidden" onClick={() => setMenu(false)} aria-label="Close menu"><X size={18} /></button>
        </div>
        <nav className="mt-5 space-y-4">
          {GROUPS.map((group) => {
            const items = group.items.filter((item) => can(user.permissions, item.permission));
            if (!items.length) return null;
            return (
              <div key={group.label}>
                <p className="px-2 text-[0.65rem] font-semibold uppercase tracking-widest text-white/40">{group.label}</p>
                <ul className="mt-1 space-y-0.5">
                  {items.map((item) => (
                    <li key={item.to}>
                      <NavLink to={item.to} end={item.to === "/console"} className={({ isActive }) => cx("flex items-center justify-between rounded px-2 py-1.5 text-[0.82rem]", isActive ? "bg-white/15 font-semibold text-white" : "text-white/70 hover:bg-white/10 hover:text-white")}>
                        <span className="flex items-center gap-2">{item.icon}{item.label}</span>
                        {item.badge && badges[item.badge] ? <span className="rounded-full bg-[var(--accent)] px-1.5 text-[0.65rem] font-bold text-[var(--ink)]">{badges[item.badge]}</span> : null}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </nav>
        <div className="mt-6 space-y-1 border-t border-white/10 pt-3 text-[0.78rem]">
          <Link to="/" className="flex items-center gap-2 rounded px-2 py-1.5 text-white/70 hover:bg-white/10 hover:text-white"><ArrowLeft size={15} /> Back to the shop</Link>
          <button type="button" className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-white/70 hover:bg-white/10 hover:text-white" onClick={async () => { await signOut(); navigate("/login"); }}><LogOut size={15} /> Sign out</button>
        </div>
        <div className="mt-auto pt-4">
          <p className="mb-2 px-2 text-[0.65rem] font-semibold uppercase tracking-widest text-white/40">Theme</p>
          <ThemeChoices tone="dark" />
        </div>
      </aside>
      {menu ? <button type="button" className="fixed inset-0 z-40 bg-black/50 lg:hidden" aria-label="Close menu" onClick={() => setMenu(false)} /> : null}

      <div className="console-pane flex min-h-dvh min-w-0 flex-col lg:h-dvh lg:min-h-0 lg:overflow-hidden">
        <header className="no-print sticky top-0 z-30 flex shrink-0 items-center justify-between gap-2 border-b border-[var(--line)] bg-[color-mix(in_srgb,var(--canvas)_95%,transparent)] px-3 py-2.5 backdrop-blur sm:px-4">
          <div className="flex items-center gap-2">
            <button type="button" className="grid size-8 place-items-center rounded hover:bg-[var(--soft)] lg:hidden" onClick={() => setMenu(true)} aria-label="Open menu" aria-expanded={menu}><Menu size={20} /></button>
            <div className="hidden text-xs text-[var(--muted)] sm:block">{user.roleName ?? "Staff"} · signed in as {user.email}</div>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2">
            <div className="sm:hidden"><ThemeMenu /></div>
            {can(user.permissions, "orders.view") ? <Link to="/console/orders?status=attention" className="hidden items-center gap-1.5 rounded-full border border-[var(--line)] px-2.5 py-1 text-xs font-semibold hover:border-[var(--ink)] sm:flex"><AlertTriangle size={13} className="text-[var(--danger)]" /> Needs attention</Link> : null}
            <div className="relative">
              <button type="button" className="flex items-center gap-1.5 rounded-full border border-[var(--line)] px-2.5 py-1 text-xs font-semibold hover:border-[var(--ink)]" onClick={() => setBell((open) => !open)} aria-expanded={bell}>
                <Bell size={14} /> {badges.notifications ? <span className="text-[var(--brand)]">{badges.notifications}</span> : null}
              </button>
              {bell ? (
                <div className="absolute right-0 top-9 w-80 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-2 shadow-xl">
                  <div className="flex items-center justify-between px-1 pb-1">
                    <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Notifications</p>
                    {badges.notifications ? <button type="button" className="text-xs link" onClick={async () => { await post("/admin/notifications/read"); notifications.reload(); }}>Mark all read</button> : null}
                  </div>
                  {notifications.data?.notifications.length ? (
                    <ul className="max-h-80 overflow-y-auto">
                      {notifications.data.notifications.slice(0, 12).map((note) => (
                        <li key={note.id} className={cx("rounded p-2 text-xs", note.read_at ? "" : "bg-[var(--soft)]")}>
                          <Link to={note.link || "/console"} className="block"><p className="font-semibold">{note.title}</p><p className="text-[var(--muted)]">{note.body}</p><p className="mt-0.5 text-[0.65rem] text-[var(--muted)]">{dateTime(note.created_at)}</p></Link>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="px-1 py-3 text-xs text-[var(--muted)]">Nothing new. Order and payment updates arrive here.</p>}
                </div>
              ) : null}
            </div>
            <Link to="/account" className="grid size-8 place-items-center rounded-full bg-[var(--inverse-bg)] text-[0.7rem] font-bold text-[var(--inverse-fg)]" aria-label="Your account">{user.fullName.slice(0, 1)}</Link>
          </div>
        </header>
        <main className="min-w-0 flex-1 px-3 py-5 sm:px-4 lg:overflow-y-auto lg:overscroll-contain"><Outlet /></main>
      </div>
    </div>
  );
}

/** Shared page frame so every screen has a title, an intro and room for actions. */
export function ConsolePage({ title, intro, actions, children, eyebrow }: { title: string; intro?: string; actions?: React.ReactNode; children: React.ReactNode; eyebrow?: string }) {
  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          {eyebrow ? <p className="mono text-[var(--brand)]">{eyebrow}</p> : null}
          <h1 className="display text-2xl">{title}</h1>
          {intro ? <p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">{intro}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {children}
    </div>
  );
}

export function Forbidden({ permission }: { permission: string }) {
  return <ConsolePage title="Not your area"><div className="card p-6 text-sm text-[var(--muted)]">This screen needs the <span className="mono text-[var(--ink)]">{permission}</span> permission. Ask an owner if you need it.</div></ConsolePage>;
}
