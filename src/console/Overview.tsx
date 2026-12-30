import { useState } from "react";
import { Link } from "react-router";
import { ArrowUpRight, CircleAlert } from "lucide-react";
import { LinkButton, ErrorNote, Loading, Pill, Select } from "../components/ui";
import { useAsync } from "../lib/hooks";
import { get } from "../lib/api";
import { dateOnly, dateTime, money } from "../lib/format";
import { ConsolePage } from "./shell";

export interface Overview {
  range: { key: string; from: number; to: number; label: string; days: number };
  totals: { revenue: number; orders: number; pending: number; completed: number; customers: number; newCustomers: number; averageOrder: number; returns: number; cancelled: number; refunded: number };
  series: { day: string; orders: number; revenue: number }[];
  bestProducts: { id: string; name: string; slug: string; units: number; revenue: number }[];
  categories: { name: string; slug: string; units: number; revenue: number }[];
  lowStock: { id: string; name: string; variant: string; sku: string; stock: number; threshold: number }[];
  outOfStock: { id: string; name: string; sku: string }[];
  paymentMethods: { method: string; label: string; orders: number; amount: number }[];
  counts: { products: number; drafts: number; reviewsPending: number; messagesNew: number; chatsUnread: number; paymentsToVerify: number; returnsOpen: number };
  recentOrders: { id: string; order_number: string; customer_name: string; status: string; statusLabel: string; total_minor: number; created_at: number; payment_status: string }[];
  pendingMigrations: string[];
}

const RANGES = [
  { id: "today", label: "Today" }, { id: "7d", label: "Last 7 days" }, { id: "30d", label: "Last 30 days" },
  { id: "90d", label: "Last 90 days" }, { id: "12m", label: "Last 12 months" },
];

export function useOverview(range: string) {
  return useAsync<Overview>((signal) => get(`/admin/dashboard?range=${range}`, signal), [range]);
}

export function DashboardPage() {
  const [range, setRange] = useState("7d");
  const { data, error, loading } = useOverview(range);
  return (
    <ConsolePage title="Dashboard" intro="Real numbers from real rows. Nothing on this page is a placeholder." eyebrow={data?.range.label ?? "Today"} actions={
      <Select value={range} onChange={(e) => setRange(e.target.value)} className="w-auto">{RANGES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</Select>
    }>
      <ErrorNote error={error} />
      {loading && !data ? <Loading rows={6} /> : !data ? null : (
        <div className="space-y-4">
          {data.pendingMigrations.length ? (
            <div className="rounded-[var(--radius)] border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[var(--card)] p-3 text-sm">
              <p className="flex items-center gap-2 font-semibold"><CircleAlert size={15} className="text-[var(--danger)]" /> {data.pendingMigrations.length} migration{data.pendingMigrations.length === 1 ? "" : "s"} still to run</p>
              <p className="mt-1 text-xs text-[var(--muted)]">Run <span className="mono">npm run db:migrate:remote</span> so the newest features have their tables.</p>
            </div>
          ) : null}

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi label="Revenue" value={money(data.totals.revenue)} sub={`${data.totals.orders} order${data.totals.orders === 1 ? "" : "s"} in ${data.range.label.toLowerCase()}`} />
            <Kpi label="Average order" value={money(data.totals.averageOrder)} sub={`Delivered or in progress`} />
            <Kpi label="Needs action" value={String(data.totals.pending)} sub={`${data.counts.paymentsToVerify} payment${data.counts.paymentsToVerify === 1 ? "" : "s"} to verify`} tone={data.totals.pending ? "warn" : undefined} />
            <Kpi label="New customers" value={String(data.totals.newCustomers)} sub={`${data.totals.customers} verified in total`} />
          </div>

          <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr]">
            <section className="card p-4">
              <div className="flex items-center justify-between"><h2 className="display text-lg">Revenue</h2><span className="text-xs text-[var(--muted)]">{data.range.label}</span></div>
              <Spark data={data.series} />
              <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                <MiniStat label="Cancelled" value={String(data.totals.cancelled)} />
                <MiniStat label="Returns" value={String(data.totals.returns)} />
                <MiniStat label="Refunded" value={money(data.totals.refunded)} />
              </div>
            </section>
            <section className="card p-4">
              <h2 className="display text-lg">Waiting on you</h2>
              <ul className="mt-2 divide-y divide-[var(--line)] text-sm">
                <QueueRow to="/console/payments" label="Payments to verify" value={data.counts.paymentsToVerify} />
                <QueueRow to="/console/returns" label="Open returns" value={data.counts.returnsOpen} />
                <QueueRow to="/console/reviews" label="Reviews to moderate" value={data.counts.reviewsPending} />
                <QueueRow to="/console/chats" label="Unread chats" value={data.counts.chatsUnread} />
                <QueueRow to="/console/messages" label="Unread contact messages" value={data.counts.messagesNew} />
                <QueueRow to="/console/inventory?state=out" label="Out of stock" value={data.outOfStock.length} />
              </ul>
              <LinkButton to="/console/products/new" size="sm" variant="ghost" className="mt-3">Add a product <ArrowUpRight size={14} /></LinkButton>
            </section>
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <section className="card p-4">
              <div className="flex items-center justify-between"><h2 className="display text-lg">Recent orders</h2><Link to="/console/orders" className="text-xs link">All orders</Link></div>
              {data.recentOrders.length ? (
                <ul className="mt-2 divide-y divide-[var(--line)]">
                  {data.recentOrders.map((order) => (
                    <li key={order.id} className="flex items-center justify-between gap-2 py-2">
                      <div className="min-w-0">
                        <Link to={`/console/orders/${order.id}`} className="text-sm font-semibold hover:text-[var(--brand)]">{order.order_number}</Link>
                        <p className="truncate text-xs text-[var(--muted)]">{order.customer_name} · {dateTime(order.created_at)}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2"><Pill value={order.status} label={order.statusLabel} /><span className="text-sm font-semibold tabular-nums">{money(order.total_minor)}</span></div>
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-2 text-sm text-[var(--muted)]">No orders yet.</p>}
            </section>
            <section className="card p-4">
              <div className="flex items-center justify-between"><h2 className="display text-lg">Best sellers</h2><Link to="/console/analytics" className="text-xs link">Analytics</Link></div>
              {data.bestProducts.length ? (
                <ul className="mt-2 divide-y divide-[var(--line)]">
                  {data.bestProducts.map((product) => (
                    <li key={product.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                      <Link to={`/products/${product.slug}`} className="truncate hover:text-[var(--brand)]">{product.name}</Link>
                      <span className="shrink-0 text-xs text-[var(--muted)]">{product.units} sold · {money(product.revenue)}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-2 text-sm text-[var(--muted)]">No sales in this range.</p>}
            </section>
          </div>

          {data.lowStock.length ? (
            <section className="card p-4">
              <div className="flex items-center justify-between"><h2 className="display text-lg">Running low</h2><Link to="/console/inventory" className="text-xs link">Inventory</Link></div>
              <div className="mt-2 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                {data.lowStock.map((item) => (
                  <div key={item.id} className="rounded border border-[color-mix(in_srgb,var(--warn)_40%,transparent)] bg-[var(--soft)] px-2 py-1.5 text-xs">
                    <p className="truncate font-semibold">{item.name}</p>
                    <p className="text-[var(--muted)]">{item.variant} · <span className="mono">{item.sku}</span> · {item.stock} left</p>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[0.7rem] text-[var(--muted)]">Each variant can set its own threshold. Adjust stock from Inventory, with a reason.</p>
            </section>
          ) : null}
        </div>
      )}
    </ConsolePage>
  );
}

export function AnalyticsPage() {
  const [range, setRange] = useState("30d");
  const { data, error, loading } = useOverview(range);
  const max = Math.max(1, ...(data?.bestProducts.map((p) => p.revenue) ?? [1]));
  return (
    <ConsolePage title="Analytics" intro="Where the money comes from, and which shelves earn their space." eyebrow={data?.range.label} actions={
      <Select value={range} onChange={(e) => setRange(e.target.value)} className="w-auto">{RANGES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</Select>
    }>
      <ErrorNote error={error} />
      {loading && !data ? <Loading rows={5} /> : !data ? null : (
        <div className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi label="Revenue" value={money(data.totals.revenue)} sub={data.range.label} />
            <Kpi label="Orders" value={String(data.totals.orders)} sub={`${data.totals.completed} delivered`} />
            <Kpi label="Average order" value={money(data.totals.averageOrder)} sub="Excluding cancelled" />
            <Kpi label="Refunded" value={money(data.totals.refunded)} sub={`${data.totals.returns} return request${data.totals.returns === 1 ? "" : "s"}`} />
          </div>
          <section className="card p-4">
            <h2 className="display text-lg">Daily revenue</h2>
            <Spark data={data.series} tall />
          </section>
          <div className="grid gap-3 lg:grid-cols-2">
            <section className="card p-4">
              <h2 className="display text-lg">Products by revenue</h2>
              <ul className="mt-2 space-y-2">
                {data.bestProducts.map((product) => (
                  <li key={product.id}>
                    <div className="flex items-center justify-between text-xs"><Link to={`/products/${product.slug}`} className="truncate font-medium hover:text-[var(--brand)]">{product.name}</Link><span className="shrink-0 tabular-nums">{money(product.revenue)}</span></div>
                    <div className="mt-1 h-1.5 rounded-full bg-[var(--soft)]"><div className="h-1.5 rounded-full bg-[var(--brand)]" style={{ width: `${Math.round((product.revenue / max) * 100)}%` }} /></div>
                  </li>
                ))}
                {!data.bestProducts.length ? <li className="text-xs text-[var(--muted)]">No product sales in this range.</li> : null}
              </ul>
            </section>
            <section className="card p-4">
              <h2 className="display text-lg">Payment mix</h2>
              <ul className="mt-2 divide-y divide-[var(--line)] text-sm">
                {data.paymentMethods.length ? data.paymentMethods.map((method) => (
                  <li key={method.method} className="flex items-center justify-between py-2"><span>{method.label}</span><span className="text-xs text-[var(--muted)]">{method.orders} orders · {money(method.amount)}</span></li>
                )) : <li className="py-2 text-xs text-[var(--muted)]">No payments in this range.</li>}
              </ul>
              <h3 className="display mt-4 text-base">Categories</h3>
              <ul className="mt-1 divide-y divide-[var(--line)] text-sm">
                {data.categories.length ? data.categories.map((cat) => (
                  <li key={cat.slug} className="flex items-center justify-between py-1.5"><span>{cat.name}</span><span className="text-xs text-[var(--muted)]">{cat.units} units · {money(cat.revenue)}</span></li>
                )) : <li className="py-1.5 text-xs text-[var(--muted)]">Nothing sold yet.</li>}
              </ul>
            </section>
          </div>
          <section className="card p-4">
            <h2 className="display text-lg">Catalogue health</h2>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <MiniStat label="Published" value={String(data.counts.products)} />
              <MiniStat label="Drafts" value={String(data.counts.drafts)} />
              <MiniStat label="Low stock" value={String(data.lowStock.length)} />
              <MiniStat label="Out of stock" value={String(data.outOfStock.length)} />
            </div>
            {data.outOfStock.length ? <p className="mt-2 text-xs text-[var(--muted)]">Out of stock: {data.outOfStock.map((item) => `${item.name} (${item.sku})`).join(", ")}</p> : null}
          </section>
        </div>
      )}
    </ConsolePage>
  );
}

function Kpi({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "warn" }) {
  return (
    <div className={`rounded-[var(--radius)] border bg-[var(--card)] p-3 ${tone === "warn" ? "border-[color-mix(in_srgb,var(--warn)_45%,transparent)]" : "border-[var(--line)]"}`}>
      <p className="text-[0.7rem] font-semibold uppercase tracking-wide text-[var(--muted)]">{label}</p>
      <p className="display mt-1 text-2xl tabular-nums">{value}</p>
      {sub ? <p className="text-[0.7rem] text-[var(--muted)]">{sub}</p> : null}
    </div>
  );
}
function MiniStat({ label, value }: { label: string; value: string }) {
  return <div className="rounded border border-[var(--line)] px-2 py-1.5"><p className="text-[0.65rem] uppercase tracking-wide text-[var(--muted)]">{label}</p><p className="text-sm font-semibold tabular-nums">{value}</p></div>;
}
function QueueRow({ to, label, value }: { to: string; label: string; value: number }) {
  return (
    <li className="flex items-center justify-between py-1.5">
      <Link to={to} className="hover:text-[var(--brand)]">{label}</Link>
      <span className={`chip ${value ? "chip-ink" : ""}`}>{value}</span>
    </li>
  );
}
function Spark({ data, tall }: { data: { day: string; orders: number; revenue: number }[]; tall?: boolean }) {
  if (!data.length) return <p className="mt-3 text-xs text-[var(--muted)]">No orders in this range, so there is nothing to plot yet.</p>;
  const max = Math.max(1, ...data.map((point) => point.revenue));
  return (
    <div className={tall ? "mt-3" : "mt-3"}>
      <div className={`flex items-end gap-1 ${tall ? "h-40" : "h-24"}`}>
        {data.map((point) => (
          <div key={point.day} className="group relative flex-1" title={`${dateOnly(new Date(`${point.day}T00:00:00Z`).getTime())}: ${money(point.revenue)} from ${point.orders} order${point.orders === 1 ? "" : "s"}`}>
            <div className="w-full rounded-t bg-[var(--brand)]/85 transition-colors group-hover:bg-[var(--ink)]" style={{ height: `${Math.max(2, Math.round((point.revenue / max) * 100))}%` }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[0.65rem] text-[var(--muted)]"><span>{data[0]?.day ?? ""}</span><span>{data[data.length - 1]?.day ?? ""}</span></div>
      <p className="mt-1 text-xs text-[var(--muted)]">Peak day {money(max)}. Hover a bar for the day's totals.</p>
    </div>
  );
}
