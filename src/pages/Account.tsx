import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Bell, Heart, LogOut, MapPin, Package, ShieldCheck, Star } from "lucide-react";
import { del, get, patch, post, put } from "../lib/api";
import { useAsync, useDocumentTitle } from "../lib/hooks";
import { useSession } from "../lib/session";
import { useToast } from "../lib/toast";
import { dateOnly, dateTime, money } from "../lib/format";
import type { Address } from "../lib/types";
import { Alert, Button, Empty, ErrorNote, Field, Input, Loading, Modal, Pill, Select, Tabs, Textarea, cx } from "../components/ui";
import { DISTRICTS, areasOf } from "../../shared/locations";

interface Overview {
  profile: { id: string; email: string; full_name: string; phone: string | null; preferred_district: string | null; marketing_opt_in: number; created_at: number; role: string | null };
  counts: { orders: number; delivered: number; reviews: number; wishlist: number };
  recentOrders: { id: string; order_number: string; status: string; statusLabel: string; total_minor: number; created_at: number; payment_status: string; items: number }[];
  notifications: { id: string; title: string; body: string; link: string; kind: string; created_at: number; read_at: number | null }[];
  addresses: Address[];
}
interface OrdersPage { items: { id: string; order_number: string; status: string; statusLabel: string; payment_status: string; total_minor: number; created_at: number; items: number; delivery: string | null }[]; total: number; page: number; pages: number }
interface ReviewsData { reviews: { id: string; rating: number; title: string; body: string; status: string; created_at: number; product: string; slug: string }[] }
interface Eligible { eligible: { order_item_id: string; product_id: string; name: string; slug: string; order_number: string; delivered_at: number | null; image: string | null }[] }

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "orders", label: "Orders" },
  { id: "addresses", label: "Addresses" },
  { id: "reviews", label: "Reviews" },
  { id: "notifications", label: "Notifications" },
  { id: "security", label: "Security" },
] as const;

export function AccountPage() {
  const { tab } = useParams();
  const navigate = useNavigate();
  const { user, loading: sessionLoading, site, counts, signOut } = useSession();
  const active = (TABS.find((t) => t.id === tab)?.id ?? "overview") as typeof TABS[number]["id"];
  useDocumentTitle(`${TABS.find((t) => t.id === active)?.label} · Your account | ${site.seo.titleSuffix || site.name}`);

  useEffect(() => {
    if (!sessionLoading && !user) navigate("/login", { replace: true });
  }, [sessionLoading, user, navigate]);

  if (sessionLoading || !user) return <div className="wrap py-16"><Loading rows={4} /></div>;

  return (
    <div className="wrap py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-[var(--line)] pb-4">
        <div>
          <p className="mono text-[var(--brand)]">Your account</p>
          <h1 className="display mt-1 text-3xl">{user.fullName}</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">{user.email}{user.roleName ? ` · ${user.roleName}` : ""}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {user.roleName ? <Link to="/console" className="btn btn-ink btn-sm">Open the console</Link> : null}
          <Button variant="ghost" size="sm" onClick={async () => { await signOut(); navigate("/"); }}><LogOut size={14} /> Sign out</Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[200px_1fr]">
        <aside>
          <div className="lg:hidden"><Tabs tabs={TABS.map((t) => ({ id: t.id, label: t.label }))} value={active} onChange={(id) => navigate(`/account/${id}`)} /></div>
          <nav className="hidden lg:block">
            <ul className="space-y-1">
              {TABS.map((item) => (
                <li key={item.id}>
                  <Link to={`/account/${item.id}`} className={cx("flex items-center justify-between rounded-[calc(var(--radius)*0.6)] px-3 py-2 text-sm", active === item.id ? "bg-[var(--ink)] font-semibold text-[var(--canvas)]" : "hover:bg-[var(--soft)]")}>
                    {item.label}
                    {item.id === "notifications" && counts.notifications ? <span className="chip chip-accent">{counts.notifications}</span> : null}
                  </Link>
                </li>
              ))}
            </ul>
            <div className="mt-4 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-3 text-xs text-[var(--muted)]">
              <p className="font-semibold text-[var(--ink)]">Need a hand?</p>
              <p className="mt-1">Orders, returns and warranty claims are all handled by us, not a call centre.</p>
              <Link to="/contact" className="link mt-2 inline-block">Message the shop</Link>
            </div>
          </nav>
        </aside>
        <div className="min-w-0">
          {active === "overview" ? <Overview /> : null}
          {active === "orders" ? <Orders /> : null}
          {active === "addresses" ? <Addresses /> : null}
          {active === "reviews" ? <Reviews /> : null}
          {active === "notifications" ? <Notifications /> : null}
          {active === "security" ? <Security /> : null}
        </div>
      </div>
    </div>
  );
}

function Overview() {
  const { data, error, loading } = useAsync<Overview>((signal) => get<Overview>("/account", signal), []);
  if (loading && !data) return <Loading rows={5} />;
  if (!data) return <ErrorNote error={error} />;
  const stats = [
    { label: "Orders placed", value: data.counts.orders, href: "/account/orders", icon: <Package size={16} /> },
    { label: "Delivered", value: data.counts.delivered, href: "/account/orders", icon: <ShieldCheck size={16} /> },
    { label: "Reviews written", value: data.counts.reviews, href: "/account/reviews", icon: <Star size={16} /> },
    { label: "Saved items", value: data.counts.wishlist, href: "/wishlist", icon: <Heart size={16} /> },
  ];
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {stats.map((stat) => (
          <Link key={stat.label} to={stat.href} className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-3 hover:border-[var(--ink)]">
            <span className="text-[var(--muted)]">{stat.icon}</span>
            <p className="display mt-2 text-3xl">{stat.value}</p>
            <p className="text-xs text-[var(--muted)]">{stat.label}</p>
          </Link>
        ))}
      </div>

      <section className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4">
        <div className="flex items-center justify-between"><h2 className="display text-lg">Recent orders</h2><Link to="/account/orders" className="text-xs font-semibold link">All orders</Link></div>
        {data.recentOrders.length ? (
          <ul className="mt-3 divide-y divide-[var(--line)]">
            {data.recentOrders.map((order) => (
              <li key={order.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <Link to={`/orders/${order.order_number}`} className="text-sm font-semibold hover:text-[var(--brand)]">{order.order_number}</Link>
                  <p className="text-xs text-[var(--muted)]">{dateOnly(order.created_at)} · {order.items} item{order.items === 1 ? "" : "s"} · {money(order.total_minor)}</p>
                </div>
                <div className="flex items-center gap-2"><Pill value={order.status} label={order.statusLabel} /><Pill value={order.payment_status} /></div>
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 text-sm text-[var(--muted)]">No orders yet. <Link to="/shop" className="link">Have a look at the shelf.</Link></p>}
      </section>

      <div className="grid gap-3 sm:grid-cols-2">
        <section className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4">
          <h2 className="display text-lg">Profile</h2>
          <ProfileForm profile={data.profile} />
        </section>
        <section className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4">
          <h2 className="display text-lg">Latest updates</h2>
          {data.notifications.length ? (
            <ul className="mt-2 space-y-2 text-sm">
              {data.notifications.slice(0, 4).map((note) => (
                <li key={note.id} className={cx("rounded-[calc(var(--radius)*0.6)] p-2", note.read_at ? "" : "bg-[var(--soft)]")}>
                  <p className="font-semibold">{note.title}</p>
                  <p className="text-xs text-[var(--muted)]">{note.body} · {dateOnly(note.created_at)}</p>
                  {note.link ? <Link to={note.link} className="link text-xs">Open</Link> : null}
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 flex items-center gap-2 text-sm text-[var(--muted)]"><Bell size={14} /> Nothing new.</p>}
        </section>
      </div>
    </div>
  );
}

function ProfileForm({ profile }: { profile: Overview["profile"] }) {
  const { refresh } = useSession();
  const { push } = useToast();
  const [form, setForm] = useState({ fullName: profile.full_name, phone: profile.phone ?? "", preferredDistrict: profile.preferred_district ?? "", marketingOptIn: Boolean(profile.marketing_opt_in) });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form className="mt-3 space-y-2.5" onSubmit={async (event) => {
      event.preventDefault(); setBusy(true); setError(null);
      try { await patch("/account/profile", form); await refresh(); push("Profile saved"); }
      catch (err) { setError(err instanceof Error ? err.message : "Could not save."); }
      finally { setBusy(false); }
    }}>
      <Field label="Full name" htmlFor="profile-name"><Input id="profile-name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></Field>
      <Field label="Mobile number" htmlFor="profile-phone"><Input id="profile-phone" value={form.phone} inputMode="tel" onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/[^\d]/g, "").slice(0, 11) })} /></Field>
      <Field label="Preferred district" htmlFor="profile-district"><Select id="profile-district" value={form.preferredDistrict} onChange={(e) => setForm({ ...form, preferredDistrict: e.target.value })}><option value="">No preference</option>{DISTRICTS.map((d) => <option key={d} value={d}>{d}</option>)}</Select></Field>
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={form.marketingOptIn} onChange={(e) => setForm({ ...form, marketingOptIn: e.target.checked })} className="accent-[var(--brand)]" /> Send me occasional stock news</label>
      {error ? <ErrorNote error={new Error(error)} /> : null}
      <Button type="submit" size="sm" loading={busy}>Save changes</Button>
    </form>
  );
}

function Orders() {
  const [page, setPage] = useState(1);
  const { data, error, loading } = useAsync<OrdersPage>((signal) => get<OrdersPage>(`/account/orders?page=${page}`, signal), [page]);
  return (
    <div className="space-y-3">
      <h2 className="display text-xl">Your orders</h2>
      <ErrorNote error={error} />
      {loading && !data ? <Loading rows={4} /> : data?.items.length ? (
        <>
          <ul className="space-y-2">
            {data.items.map((order) => (
              <li key={order.id} className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <Link to={`/orders/${order.order_number}`} className="text-sm font-semibold hover:text-[var(--brand)]">{order.order_number}</Link>
                    <p className="text-xs text-[var(--muted)]">{dateTime(order.created_at)} · {order.items} item{order.items === 1 ? "" : "s"} · {money(order.total_minor)}</p>
                    {order.delivery ? <p className="text-xs text-[var(--muted)]">Courier: {order.delivery}</p> : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5"><Pill value={order.status} label={order.statusLabel} /><Pill value={order.payment_status} /></div>
                </div>
                <div className="mt-2 flex gap-3">
                  <Link to={`/orders/${order.order_number}`} className="text-xs font-semibold link">View order</Link>
                  <Link to="/contact" className="text-xs text-[var(--muted)] hover:text-[var(--ink)]">Ask about it</Link>
                </div>
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between text-xs text-[var(--muted)]">
            <span>{data.total} order{data.total === 1 ? "" : "s"}</span>
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
              <Button size="sm" variant="ghost" disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
            </div>
          </div>
        </>
      ) : <Empty title="No orders yet" body="When you order, it will appear here with its real status." action={<Link to="/shop" className="btn btn-primary">Browse the shop</Link>} />}
    </div>
  );
}

function Addresses() {
  const { data, error, loading, reload } = useAsync<Overview>((signal) => get<Overview>("/account", signal), []);
  const { push } = useToast();
  const [editing, setEditing] = useState<Address | "new" | null>(null);
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between"><h2 className="display text-xl">Addresses</h2><Button size="sm" onClick={() => setEditing("new")}>Add an address</Button></div>
      <ErrorNote error={error} />
      {loading && !data ? <Loading rows={3} /> : data?.addresses.length ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {data.addresses.map((address) => (
            <div key={address.id} className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-semibold">{address.label || "Address"} {address.is_default ? <span className="chip chip-brand ml-1">Default</span> : null}</p>
                <MapPin size={15} className="text-[var(--muted)]" />
              </div>
              <address className="mt-2 space-y-0.5 text-xs not-italic text-[var(--muted)]">
                <p className="text-[var(--ink)]">{address.full_name} · {address.phone}</p>
                <p>{address.address_line}</p><p>{address.area}, {address.district} {address.postal_code}</p>
              </address>
              <div className="mt-3 flex gap-3 text-xs">
                <button type="button" className="font-semibold link" onClick={() => setEditing(address)}>Edit</button>
                <button type="button" className="text-[var(--muted)] hover:text-[var(--danger)]" onClick={async () => {
                  if (!confirm("Remove this address?")) return;
                  try { await del(`/account/addresses/${address.id}`); reload(); push("Address removed"); }
                  catch (err) { push(err instanceof Error ? err.message : "Could not remove it.", "error"); }
                }}>Remove</button>
              </div>
            </div>
          ))}
        </div>
      ) : <Empty title="No saved addresses" body="Save one to make the next checkout quicker." action={<Button onClick={() => setEditing("new")}>Add an address</Button>} />}
      {editing ? <AddressModal address={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} /> : null}
    </div>
  );
}

function AddressModal({ address, onClose, onSaved }: { address: Address | null; onClose: () => void; onSaved: () => void }) {
  const { push } = useToast();
  const [form, setForm] = useState({
    label: address?.label ?? "Home", fullName: address?.full_name ?? "", phone: address?.phone ?? "",
    addressLine: address?.address_line ?? "", district: address?.district ?? "", area: address?.area ?? "", postalCode: address?.postal_code ?? "",
    instructions: "", isDefault: address?.is_default === 1,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal open onClose={onClose} title={address ? "Edit address" : "Add an address"} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={async () => {
      setBusy(true); setError(null);
      try {
        if (address) await put(`/account/addresses/${address.id}`, form); else await post("/account/addresses", form);
        push("Address saved"); onSaved();
      } catch (err) { setError(err instanceof Error ? err.message : "Could not save it."); }
      finally { setBusy(false); }
    }}>Save address</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Label" htmlFor="a-label"><Input id="a-label" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} /></Field>
        <Field label="Full name" htmlFor="a-name"><Input id="a-name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></Field>
        <Field label="Mobile number" htmlFor="a-phone"><Input id="a-phone" value={form.phone} inputMode="tel" onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/[^\d]/g, "").slice(0, 11) })} /></Field>
        <Field label="Postal code" optional htmlFor="a-post"><Input id="a-post" value={form.postalCode} inputMode="numeric" maxLength={4} onChange={(e) => setForm({ ...form, postalCode: e.target.value.replace(/[^\d]/g, "") })} /></Field>
        <Field label="District" htmlFor="a-district"><Select id="a-district" value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value, area: "" })}><option value="">Choose a district</option>{DISTRICTS.map((d) => <option key={d} value={d}>{d}</option>)}</Select></Field>
        <Field label="City or upazila" htmlFor="a-area"><Input id="a-area" list="account-areas" value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} /><datalist id="account-areas">{areasOf(form.district).map((a) => <option key={a} value={a} />)}</datalist></Field>
        <div className="sm:col-span-2"><Field label="Address" htmlFor="a-line"><Textarea id="a-line" value={form.addressLine} onChange={(e) => setForm({ ...form, addressLine: e.target.value })} /></Field></div>
      </div>
      <label className="mt-3 flex items-center gap-2 text-xs"><input type="checkbox" checked={form.isDefault} onChange={(e) => setForm({ ...form, isDefault: e.target.checked })} className="accent-[var(--brand)]" /> Use as my default address</label>
      {error ? <div className="mt-2"><ErrorNote error={new Error(error)} /></div> : null}
    </Modal>
  );
}

function Reviews() {
  const { push } = useToast();
  const reviews = useAsync<ReviewsData>((signal) => get<ReviewsData>("/account/reviews", signal), []);
  const eligible = useAsync<Eligible>((signal) => get<Eligible>("/reviews/eligible", signal), []);
  const [writing, setWriting] = useState<Eligible["eligible"][number] | null>(null);
  const [form, setForm] = useState({ rating: 5, title: "", body: "" });
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-5">
      <h2 className="display text-xl">Reviews</h2>
      {eligible.data?.eligible.length ? (
        <section className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4">
          <p className="mono text-[var(--muted)]">Waiting for your words</p>
          <ul className="mt-2 divide-y divide-[var(--line)]">
            {eligible.data.eligible.map((item) => (
              <li key={item.order_item_id} className="flex items-center justify-between gap-3 py-2">
                <div className="flex items-center gap-2">
                  {item.image ? <img src={item.image} alt="" className="size-10 rounded object-cover" /> : null}
                  <div><p className="text-sm font-semibold">{item.name}</p><p className="text-xs text-[var(--muted)]">Order {item.order_number}</p></div>
                </div>
                <Button size="sm" variant="ghost" onClick={() => { setWriting(item); setForm({ rating: 5, title: "", body: "" }); }}>Write a review</Button>
              </li>
            ))}
          </ul>
        </section>
      ) : <Alert tone="info">Reviews open once an order is delivered. That is how every review here is verified.</Alert>}

      {reviews.loading && !reviews.data ? <Loading rows={3} /> : reviews.data?.reviews.length ? (
        <ul className="space-y-2">
          {reviews.data.reviews.map((review) => (
            <li key={review.id} className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link to={`/products/${review.slug}`} className="text-sm font-semibold hover:text-[var(--brand)]">{review.product}</Link>
                <Pill value={review.status} />
              </div>
              <p className="mt-1 text-xs text-[var(--muted)]">{review.rating} of 5 · {dateOnly(review.created_at)}</p>
              {review.title ? <p className="mt-2 text-sm font-semibold">{review.title}</p> : null}
              <p className="mt-1 text-sm">{review.body}</p>
              {review.status === "pending" ? <button type="button" className="mt-2 text-xs text-[var(--muted)] hover:text-[var(--danger)]" onClick={async () => {
                if (!confirm("Withdraw this review?")) return;
                try { await del(`/reviews/${review.id}`); reviews.reload(); push("Review withdrawn"); } catch (err) { push(err instanceof Error ? err.message : "Could not withdraw it.", "error"); }
              }}>Withdraw</button> : null}
            </li>
          ))}
        </ul>
      ) : <Empty title="No reviews yet" body="After a delivery, tell other buyers how the device really is." />}

      <Modal open={Boolean(writing)} onClose={() => setWriting(null)} title="Write a review" footer={<><Button variant="ghost" onClick={() => setWriting(null)}>Cancel</Button><Button loading={busy} onClick={async () => {
        if (!writing) return;
        setBusy(true);
        try { await post("/reviews", { orderItemId: writing.order_item_id, rating: form.rating, title: form.title, body: form.body }); push("Thank you. Your review will appear once we read it."); setWriting(null); eligible.reload(); reviews.reload(); }
        catch (err) { push(err instanceof Error ? err.message : "Could not send it.", "error"); }
        finally { setBusy(false); }
      }}>Send the review</Button></>}>
        {writing ? (
          <div className="space-y-3">
            <p className="text-sm">{writing.name}</p>
            <Field label="Rating" htmlFor="r-rating"><Select id="r-rating" value={form.rating} onChange={(e) => setForm({ ...form, rating: Number(e.target.value) })}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} star{n === 1 ? "" : "s"}</option>)}</Select></Field>
            <Field label="Headline" optional htmlFor="r-title"><Input id="r-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} maxLength={100} /></Field>
            <Field label="Your review" htmlFor="r-body" hint="At least 15 characters. Facts help other buyers more than praise."><Textarea id="r-body" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} /></Field>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

function Notifications() {
  const { data, loading, reload, error } = useAsync<{ notifications: Overview["notifications"]; unread: number }>((signal) => get("/account/notifications", signal), []);
  const { refresh } = useSession();
  const { push } = useToast();
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="display text-xl">Notifications</h2>
        {data?.unread ? <Button size="sm" variant="ghost" onClick={async () => { try { await post("/account/notifications/read", {}); reload(); void refresh(); push("Marked as read"); } catch (err) { push(err instanceof Error ? err.message : "Could not mark them.", "error"); } }}>Mark all read</Button> : null}
      </div>
      <ErrorNote error={error} />
      {loading && !data ? <Loading rows={3} /> : data?.notifications.length ? (
        <ul className="space-y-2">
          {data.notifications.map((note) => (
            <li key={note.id} className={cx("rounded-[var(--radius)] border p-4", note.read_at ? "border-[var(--line)] bg-[var(--card)]" : "border-[var(--ink)] bg-[var(--soft)]")}>
              <div className="flex items-start justify-between gap-2">
                <div><p className="text-sm font-semibold">{note.title}</p><p className="text-xs text-[var(--muted)]">{note.body}</p></div>
                <span className="mono shrink-0 text-[var(--muted)]">{dateOnly(note.created_at)}</span>
              </div>
              {note.link ? <Link to={note.link} className="link mt-1 inline-block text-xs">Open</Link> : null}
            </li>
          ))}
        </ul>
      ) : <Empty title="Nothing to read" body="Order updates and payment confirmations appear here." />}
    </div>
  );
}

function Security() {
  const { signOut, refresh } = useSession();
  const { push } = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState({ currentPassword: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const [closeForm, setCloseForm] = useState({ password: "", confirm: false });
  return (
    <div className="space-y-4">
      <section className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4">
        <h2 className="display text-xl">Password</h2>
        <p className="mt-1 text-xs text-[var(--muted)]">Changing the password signs out every other device but keeps this one.</p>
        <form className="mt-3 grid max-w-md gap-3" onSubmit={async (event) => {
          event.preventDefault(); setBusy(true); setError(null);
          try { await post("/account/password", form); setForm({ currentPassword: "", password: "" }); push("Password changed"); await refresh(); }
          catch (err) { setError(err instanceof Error ? err.message : "Could not change it."); }
          finally { setBusy(false); }
        }}>
          <Field label="Current password" htmlFor="cur"><Input id="cur" type="password" autoComplete="current-password" value={form.currentPassword} onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} /></Field>
          <Field label="New password" htmlFor="new" hint="At least 10 characters."><Input id="new" type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
          {error ? <ErrorNote error={new Error(error)} /> : null}
          <Button type="submit" loading={busy}>Change password</Button>
        </form>
      </section>

      <section className="rounded-[var(--radius)] border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[var(--card)] p-4">
        <h2 className="display text-xl">Close the account</h2>
        <p className="mt-1 text-xs text-[var(--muted)]">Orders stay for tax and warranty records, but they stop pointing at you. Log in again any time to order as a guest.</p>
        {closing ? (
          <div className="mt-3 max-w-md space-y-3">
            <Field label="Confirm with your password" htmlFor="close-pass"><Input id="close-pass" type="password" value={closeForm.password} onChange={(e) => setCloseForm({ ...closeForm, password: e.target.value })} /></Field>
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={closeForm.confirm} onChange={(e) => setCloseForm({ ...closeForm, confirm: e.target.checked })} className="accent-[var(--danger)]" /> I understand this cannot be undone.</label>
            <div className="flex gap-2">
              <Button variant="danger" size="sm" disabled={!closeForm.confirm || !closeForm.password} onClick={async () => {
                try { await post("/account/close", { password: closeForm.password, confirm: true }); await signOut(); push("Account closed"); navigate("/"); }
                catch (err) { push(err instanceof Error ? err.message : "Could not close the account.", "error"); }
              }}>Close my account</Button>
              <Button variant="ghost" size="sm" onClick={() => setClosing(false)}>Keep it</Button>
            </div>
          </div>
        ) : <Button variant="danger" size="sm" className="mt-3" onClick={() => setClosing(true)}>Close my account</Button>}
      </section>
    </div>
  );
}
