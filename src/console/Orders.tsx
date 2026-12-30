import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { ArrowLeft, Check, ExternalLink, Printer, X } from "lucide-react";
import { DELIVERY_STATUSES, DELIVERY_STATUS_LABEL, ORDER_STATUS_LABEL, STAFF_CANCEL_REASONS, type OrderStatus } from "../../shared/domain";
import { fromMinor, get, post, toMinor } from "../lib/api";
import { useAsync, useDebounced } from "../lib/hooks";
import { useToast } from "../lib/toast";
import { dateOnly, dateTime, money } from "../lib/format";
import { Alert, Button, Empty, ErrorNote, Field, Input, Loading, Modal, Pagination, Pill, Select, Textarea, cx } from "../components/ui";
import { ConsolePage } from "./shell";

interface OrderRow {
  id: string; order_number: string; invoice_number: string; customer_name: string; phone: string; status: OrderStatus;
  statusLabel: string; payment_status: string; payment_method: string; paymentLabel: string; total_minor: number;
  created_at: number; items: number; pending_payments: number;
}
interface OrdersData { items: OrderRow[]; total: number; page: number; pages: number; counts: Record<string, number>; statuses: Record<string, string> }

const FILTERS = [
  { id: "attention", label: "Needs attention" }, { id: "open", label: "Open" }, { id: "all", label: "All" },
  ...Object.entries(ORDER_STATUS_LABEL).map(([id, label]) => ({ id, label })),
];

export function OrdersPage() {
  const [params, setParams] = useSearchParams();
  const status = params.get("status") ?? "open";
  const [q, setQ] = useState(params.get("q") ?? "");
  const debounced = useDebounced(q, 300);
  const page = Number(params.get("page") ?? 1);
  const [payment, setPayment] = useState("all");
  const query = new URLSearchParams({ status, page: String(page), ...(debounced ? { q: debounced } : {}), ...(payment !== "all" ? { payment } : {}) });
  const { data, error, loading } = useAsync<OrdersData>((signal) => get(`/admin/orders?${query}`, signal), [status, page, debounced, payment]);
  const setFilter = (next: string) => setParams(next === "all" ? {} : { status: next });
  const counts = data?.counts ?? {};
  return (
    <ConsolePage title="Orders" intro="Everything a customer can see, plus the levers only the shop gets. Status changes are recorded, not overwritten.">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1">
          {FILTERS.map((filter) => (
            <button type="button" key={filter.id} onClick={() => setFilter(filter.id)} className={cx("chip", status === filter.id ? "chip-ink" : "")}>
              {filter.label}{filter.id === "attention" && (counts.payment_verification ?? 0) + (counts.awaiting_payment ?? 0) ? ` · ${(counts.payment_verification ?? 0) + (counts.awaiting_payment ?? 0)}` : ""}
            </button>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Input value={q} onChange={(e) => { setQ(e.target.value); }} placeholder="Order number, name, phone or email" className="w-64" />
          <Select value={payment} onChange={(e) => setPayment(e.target.value)} className="w-auto">
            <option value="all">Any payment state</option>
            <option value="unpaid">Unpaid</option>
            <option value="advance_paid">Advance paid</option>
            <option value="awaiting_verification">Awaiting verification</option>
            <option value="paid">Paid</option>
            <option value="refunded">Refunded</option>
            <option value="failed">Failed</option>
          </Select>
        </div>
      </div>
      <ErrorNote error={error} />
      {loading && !data ? <Loading rows={6} /> : data?.items.length ? (
        <>
          <div className="overflow-x-auto rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)]">
            <table className="table min-w-[820px]">
              <thead><tr><th>Order</th><th>Customer</th><th>Placed</th><th>Payment</th><th>Status</th><th className="text-right">Total</th><th /></tr></thead>
              <tbody>
                {data.items.map((order) => (
                  <tr key={order.id}>
                    <td><Link to={`/console/orders/${order.id}`} className="mono font-semibold hover:text-[var(--brand)]">{order.order_number}</Link><p className="text-[0.7rem] text-[var(--muted)]">{order.items} item{order.items === 1 ? "" : "s"}{order.pending_payments ? ` · ${order.pending_payments} to verify` : ""}</p></td>
                    <td><p className="text-sm">{order.customer_name}</p><p className="text-[0.7rem] text-[var(--muted)]">{order.phone}</p></td>
                    <td className="text-xs">{dateTime(order.created_at)}</td>
                    <td><p className="text-xs">{order.paymentLabel}</p><Pill value={order.payment_status} /></td>
                    <td><Pill value={order.status} label={order.statusLabel} /></td>
                    <td className="text-right text-sm font-semibold tabular-nums">{money(order.total_minor)}</td>
                    <td><Link to={`/console/orders/${order.id}`} className="text-xs font-semibold link">Open</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex items-center justify-between">
            <p className="text-xs text-[var(--muted)]">{data.total} order{data.total === 1 ? "" : "s"}</p>
            <Pagination page={data.page} pages={data.pages} onChange={(next) => setParams({ ...(status !== "all" ? { status } : {}), page: String(next) })} />
          </div>
        </>
      ) : <Empty title="No orders match" body="Try a different status, or clear the search." />}
    </ConsolePage>
  );
}

interface Detail {
  order: {
    id: string; number: string; invoice: string | null; status: OrderStatus; statusLabel: string; paymentStatus: string; paymentMethod: string; paymentMethodLabel: string;
    placedAt: number; deliveredAt: number | null; notes: string; deliveryMethodLabel: string; deliveryFee: number; subtotal: number; discount: number;
    tax: number; total: number; advanceExpected: number; couponCode: string | null; cancelReason: string | null; cancelNote: string | null;
    paidVerified: number; refunded: number; nextStatuses: OrderStatus[];
    customer: { name: string; phone: string; email: string; address: string; district: string; area: string; division: string; postalCode: string } | null;
  };
  items: { id: string; name: string; variantName: string; sku: string; condition: string; unitPrice: number; quantity: number; lineTotal: number; image: string | null; slug: string }[];
  events: { id: string; type: string; from: string; message: string; actorKind: string; actor: string | null; at: number; to: string }[];
  payments: { id: string; method: string; kind: string; amount_minor: number; status: string; reference: string; sender_number: string; note: string; rejection_reason: string; created_at: number; proofUrl: string | null }[];
  deliveries: { id: string; courier_name: string; consignment_number: string; tracking_url: string; status: string; shipped_at: number | null; delivered_at: number | null; note: string; fee_minor: number }[];
  returns: { id: string; reason: string; reasonLabel: string; details: string; status: string; refund_amount_minor: number; decision_note: string; created_at: number }[];
}

export function OrderDetailPage() {
  const { id } = useParams();
  const { push } = useToast();
  const detail = useAsync<Detail>((signal) => get(`/admin/orders/${id}`, signal), [id]);
  const [note, setNote] = useState("");
  const [modal, setModal] = useState<"cancel" | "refund" | "delivery" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const data = detail.data;

  const act = async (path: string, body: unknown, message: string) => {
    setBusy(true); setError(null);
    try { await post(`/admin/orders/${id}${path}`, body); push(message); detail.reload(); }
    catch (err) { setError(err instanceof Error ? err.message : "That did not work."); }
    finally { setBusy(false); }
  };

  return (
    <ConsolePage title={data ? `Order ${data.order.number}` : "Order"} eyebrow={data ? data.order.statusLabel : undefined} intro={data ? `${data.order.paymentMethodLabel} · placed ${dateTime(data.order.placedAt)}` : undefined} actions={
      <><Link to="/console/orders" className="btn btn-ghost btn-sm"><ArrowLeft size={14} /> All orders</Link>{data ? <Button size="sm" variant="ghost" onClick={() => window.print()}><Printer size={14} /> Print</Button> : null}</>
    }>
      <ErrorNote error={detail.error} />
      {error ? <div className="mb-3"><Alert tone="danger">{error}</Alert></div> : null}
      {detail.loading && !data ? <Loading rows={6} /> : !data ? null : (
        <div className="grid gap-3 lg:grid-cols-[1.6fr_1fr]">
          <div className="space-y-3">
            <section className="card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="display text-lg">Items</h2>
                <div className="flex gap-1"><Pill value={data.order.status} label={data.order.statusLabel} /><Pill value={data.order.paymentStatus} /></div>
              </div>
              <ul className="mt-2 divide-y divide-[var(--line)]">
                {data.items.map((item) => (
                  <li key={item.id} className="flex items-center gap-3 py-2">
                    {item.image ? <img src={item.image} alt="" className="size-12 rounded object-cover" /> : null}
                    <div className="min-w-0 flex-1">
                      <Link to={`/products/${item.slug}`} className="text-sm font-semibold hover:text-[var(--brand)]">{item.name}</Link>
                      <p className="text-xs text-[var(--muted)]">{item.variantName} · <span className="mono">{item.sku}</span> · {item.condition}</p>
                    </div>
                    <p className="text-xs text-[var(--muted)]">{item.quantity} × {money(item.unitPrice)}</p>
                    <p className="w-20 text-right text-sm font-semibold tabular-nums">{money(item.lineTotal)}</p>
                  </li>
                ))}
              </ul>
              <dl className="mt-3 space-y-1 border-t border-[var(--line)] pt-2 text-sm">
                <Row label="Subtotal" value={money(data.order.subtotal)} />
                {data.order.discount ? <Row label={`Discount${data.order.couponCode ? ` (${data.order.couponCode})` : ""}`} value={`− ${money(data.order.discount)}`} /> : null}
                <Row label="Delivery" value={money(data.order.deliveryFee)} />
                {data.order.tax ? <Row label="Tax" value={money(data.order.tax)} /> : null}
                <Row label="Total" value={money(data.order.total)} strong />
                {data.order.advanceExpected ? <Row label="Advance expected" value={money(data.order.advanceExpected)} /> : null}
                <Row label="Verified payments" value={money(data.order.paidVerified)} />
                {data.order.refunded ? <Row label="Refunded" value={money(data.order.refunded)} /> : null}
              </dl>
            </section>

            <section className="card p-4">
              <h2 className="display text-lg">Payments</h2>
              {data.payments.length ? (
                <ul className="mt-2 space-y-2">
                  {data.payments.map((payment) => (
                    <li key={payment.id} className="rounded border border-[var(--line)] p-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div><p className="text-sm font-semibold">{data.order.paymentMethodLabel} · {payment.kind} · {money(payment.amount_minor)}</p><p className="text-xs text-[var(--muted)]">{payment.reference || "No reference"} · sender {payment.sender_number || "—"} · {dateTime(payment.created_at)}</p></div>
                        <Pill value={payment.status} />
                      </div>
                      {payment.proofUrl ? <a href={payment.proofUrl} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs link">Open the payment proof <ExternalLink size={11} /></a> : null}
                      {payment.status === "awaiting_verification" ? (
                        <div className="mt-2 flex gap-2">
                          <Button size="sm" disabled={busy} onClick={() => act(`/payments/${payment.id}/decision`, { decision: "verified", note: "" }, "Payment verified")}><Check size={13} /> Verify</Button>
                          <Button size="sm" variant="ghost" disabled={busy} onClick={() => { const reason = window.prompt("Why can this payment not be matched?"); if (reason) void act(`/payments/${payment.id}/decision`, { decision: "rejected", note: reason }, "Payment rejected"); }}><X size={13} /> Reject</Button>
                        </div>
                      ) : null}
                      {payment.rejection_reason ? <p className="mt-1 text-xs text-[var(--danger)]">{payment.rejection_reason}</p> : null}
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-1 text-sm text-[var(--muted)]">No payments recorded yet.</p>}
            </section>

            <section className="card p-4">
              <h2 className="display text-lg">Timeline</h2>
              <ol className="mt-2 space-y-2 border-l border-[var(--line)] pl-3">
                {data.events.map((event) => (
                  <li key={event.id} className="relative text-sm">
                    <span className="absolute -left-[1.05rem] top-1.5 size-1.5 rounded-full bg-[var(--brand)]" />
                    <p>{event.message || `${event.from ?? ""} → ${event.to}`}</p>
                    <p className="text-[0.7rem] text-[var(--muted)]">{dateTime(event.at)} · {event.actor ?? (event.actorKind === "staff" ? "Staff" : event.actorKind)}</p>
                  </li>
                ))}
                {!data.events.length ? <li className="text-xs text-[var(--muted)]">Nothing recorded.</li> : null}
              </ol>
            </section>

            {data.returns.length ? (
              <section className="card p-4">
                <h2 className="display text-lg">Returns</h2>
                <ul className="mt-2 space-y-2">
                  {data.returns.map((request) => (
                    <li key={request.id} className="rounded border border-[var(--line)] p-2 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{request.reasonLabel}</p><Pill value={request.status} /></div>
                      <p className="mt-1 text-xs text-[var(--muted)]">{request.details} · {dateOnly(request.created_at)}</p>
                      {request.status !== "refunded" && request.status !== "rejected" ? (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {(["approved", "received", "rejected"] as const).map((decision) => (
                            <Button key={decision} size="sm" variant="ghost" disabled={busy} onClick={() => act(`/returns/${request.id}/decision`, { decision, note: "", refundAmount: 0, restock: decision !== "rejected" }, `Return ${decision}`)}>{decision === "approved" ? "Approve" : decision === "received" ? "Mark received" : "Reject"}</Button>
                          ))}
                          <Button size="sm" disabled={busy} onClick={() => { const amount = window.prompt("Refund amount in taka:", fromMinor(data.order.total)); if (!amount) return; void act(`/returns/${request.id}/decision`, { decision: "refunded", note: "", refundAmount: toMinor(amount), restock: true }, "Return refunded"); }}>Refund</Button>
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>

          <div className="space-y-3">
            <section className="card p-4">
              <h2 className="display text-lg">Customer</h2>
              {data.order.customer ? (
                <div className="mt-1 space-y-0.5 text-sm">
                  <p className="font-semibold">{data.order.customer.name}</p>
                  <p><a href={`tel:${data.order.customer.phone}`} className="link">{data.order.customer.phone}</a></p>
                  <p className="text-xs text-[var(--muted)]"><a href={`mailto:${data.order.customer.email}`} className="link">{data.order.customer.email}</a></p>
                  <p className="pt-1 text-xs text-[var(--muted)]">{data.order.customer.address}, {data.order.customer.area}, {data.order.customer.district}{data.order.customer.postalCode ? ` ${data.order.customer.postalCode}` : ""}</p>
                  <p className="text-xs text-[var(--muted)]">{data.order.deliveryMethodLabel}</p>
                </div>
              ) : null}
            </section>

            <section className="card p-4">
              <h2 className="display text-lg">Move the order</h2>
              {data.order.nextStatuses.filter((next) => next !== "cancelled" && next !== "refunded" && next !== "return_requested").length ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {data.order.nextStatuses.filter((next) => next !== "cancelled" && next !== "refunded" && next !== "return_requested").map((next) => (
                    <Button key={next} size="sm" variant="ghost" disabled={busy} onClick={() => act("/status", { status: next, note: "" }, `Status set to ${ORDER_STATUS_LABEL[next]}`)}>{ORDER_STATUS_LABEL[next]}</Button>
                  ))}
                </div>
              ) : <p className="mt-1 text-sm text-[var(--muted)]">This order has reached the end of the line. Returns and refunds still work.</p>}
              <div className="mt-3 flex flex-wrap gap-1.5">
                <Button size="sm" variant="ghost" onClick={() => setModal("delivery")}>Courier details</Button>
                <Button size="sm" variant="ghost" onClick={() => setModal("refund")}>Refund</Button>
                <Button size="sm" variant="ghost" onClick={() => setModal("cancel")}>Cancel order</Button>
              </div>
            </section>

            <section className="card p-4">
              <h2 className="display text-lg">Internal note</h2>
              <form className="mt-2 space-y-2" onSubmit={async (event) => { event.preventDefault(); await act("/notes", { note }, "Note added"); setNote(""); }}>
                <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Visible to staff only." />
                <Button size="sm" type="submit" loading={busy}>Add the note</Button>
              </form>
              {data.order.notes ? <p className="mt-2 whitespace-pre-line border-t border-[var(--line)] pt-2 text-xs text-[var(--muted)]">{data.order.notes}</p> : null}
            </section>

            {data.deliveries.length ? (
              <section className="card p-4">
                <h2 className="display text-lg">Deliveries</h2>
                <ul className="mt-2 space-y-2 text-xs">
                  {data.deliveries.map((delivery) => (
                    <li key={delivery.id} className="rounded border border-[var(--line)] p-2">
                      <p className="font-semibold">{delivery.courier_name || "Courier"} · {DELIVERY_STATUS_LABEL[delivery.status as keyof typeof DELIVERY_STATUS_LABEL] ?? delivery.status}</p>
                      <p className="text-[var(--muted)]">{delivery.consignment_number || "No consignment"} {delivery.tracking_url ? <a href={delivery.tracking_url} target="_blank" rel="noreferrer" className="link">Track</a> : null}</p>
                      <p className="text-[var(--muted)]">{delivery.shipped_at ? `Shipped ${dateOnly(delivery.shipped_at)}` : "Not shipped"}{delivery.delivered_at ? ` · delivered ${dateOnly(delivery.delivered_at)}` : ""}</p>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
        </div>
      )}

      <Modal open={modal === "cancel"} onClose={() => setModal(null)} title="Cancel this order"><CancelForm busy={busy} onSubmit={async (reason, note) => { await act("/cancel", { reason, note }, "Order cancelled"); setModal(null); }} /></Modal>
      <Modal open={modal === "refund"} onClose={() => setModal(null)} title="Record a refund"><RefundForm total={data?.order.total ?? 0} busy={busy} onSubmit={async (amount, note, restock) => { await act("/refund", { amount: toMinor(amount), note, restock }, "Refund recorded"); setModal(null); }} /></Modal>
      <Modal open={modal === "delivery"} onClose={() => setModal(null)} title="Courier details"><DeliveryForm busy={busy} onSubmit={async (form) => { await act("/delivery", form, "Delivery saved"); setModal(null); }} /></Modal>
    </ConsolePage>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <div className={cx("flex justify-between", strong && "border-t border-[var(--line)] pt-1 font-semibold")}><dt className="text-[var(--muted)]">{label}</dt><dd className="tabular-nums">{value}</dd></div>;
}

function CancelForm({ busy, onSubmit }: { busy: boolean; onSubmit: (reason: string, note: string) => Promise<void> }) {
  const [reason, setReason] = useState("out_of_stock");
  const [note, setNote] = useState("");
  return (
    <div className="space-y-3">
      <Field label="Reason" htmlFor="cancel-reason"><Select id="cancel-reason" value={reason} onChange={(e) => setReason(e.target.value)}>{Object.entries(STAFF_CANCEL_REASONS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</Select></Field>
      <Field label="What should the record say?" optional htmlFor="cancel-note"><Textarea id="cancel-note" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <Alert tone="warn">Reserved stock goes back on the shelf. The customer gets an email with the reason.</Alert>
      <Button variant="danger" loading={busy} onClick={() => onSubmit(reason, note)}>Cancel the order</Button>
    </div>
  );
}

function RefundForm({ total, busy, onSubmit }: { total: number; busy: boolean; onSubmit: (amount: string, note: string, restock: boolean) => Promise<void> }) {
  const [amount, setAmount] = useState(fromMinor(total));
  const [note, setNote] = useState("");
  const [restock, setRestock] = useState(true);
  return (
    <div className="space-y-3">
      <Field label="Amount in taka" htmlFor="refund-amount" hint={`The order total was ${money(total)}.`}><Input id="refund-amount" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" /></Field>
      <Field label="Note for the record" optional htmlFor="refund-note"><Textarea id="refund-note" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} className="accent-[var(--brand)]" /> Put the items back in stock</label>
      <Button loading={busy} onClick={() => onSubmit(amount, note, restock)} disabled={!amount}>Record the refund</Button>
    </div>
  );
}

function DeliveryForm({ busy, onSubmit }: { busy: boolean; onSubmit: (form: Record<string, unknown>) => Promise<void> }) {
  const [form, setForm] = useState({ courierName: "", consignmentNumber: "", trackingUrl: "", status: "ready" as string, fee: "", note: "" });
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Courier" optional htmlFor="d-courier"><Input id="d-courier" value={form.courierName} onChange={(e) => setForm({ ...form, courierName: e.target.value })} /></Field>
      <Field label="Consignment number" optional htmlFor="d-cons"><Input id="d-cons" value={form.consignmentNumber} onChange={(e) => setForm({ ...form, consignmentNumber: e.target.value })} /></Field>
      <Field label="Tracking link" optional htmlFor="d-url"><Input id="d-url" value={form.trackingUrl} onChange={(e) => setForm({ ...form, trackingUrl: e.target.value })} placeholder="https://" /></Field>
      <Field label="Status" htmlFor="d-status"><Select id="d-status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>{DELIVERY_STATUSES.map((status) => <option key={status} value={status}>{DELIVERY_STATUS_LABEL[status]}</option>)}</Select></Field>
      <Field label="Courier fee in taka" optional htmlFor="d-fee"><Input id="d-fee" value={form.fee} inputMode="decimal" onChange={(e) => setForm({ ...form, fee: e.target.value })} /></Field>
      <div className="sm:col-span-2"><Field label="Note" optional htmlFor="d-note"><Input id="d-note" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field></div>
      <div className="sm:col-span-2"><Button loading={busy} onClick={() => onSubmit({ ...form, fee: form.fee ? toMinor(form.fee) : 0 })}>Save courier details</Button></div>
    </div>
  );
}

interface PaymentRow { id: string; order_id: string; order_number: string; customer_name: string; method: string; methodLabel?: string; kind: string; amount_minor: number; status: string; reference: string; sender_number: string; created_at: number; total_minor: number; proof: string | null }

export function PaymentsPage() {
  const [status, setStatus] = useState("awaiting_verification");
  const [params] = useSearchParams();
  const { push } = useToast();
  const { data, error, loading, reload } = useAsync<{ payments: PaymentRow[] }>((signal) => get(`/admin/payments?status=${status}`, signal), [status, params.toString()]);
  return (
    <ConsolePage title="Payments" intro="Advance payments and proofs are checked here. Verify only when the money is really in the account." actions={
      <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-auto">
        <option value="awaiting_verification">Awaiting verification</option><option value="verified">Verified</option><option value="rejected">Rejected</option><option value="all">All</option>
      </Select>
    }>
      <ErrorNote error={error} />
      {loading && !data ? <Loading rows={4} /> : data?.payments.length ? (
        <ul className="space-y-2">
          {data.payments.map((payment) => (
            <li key={payment.id} className="card flex flex-wrap items-center gap-3 p-3">
              {payment.proof ? <a href={payment.proof} target="_blank" rel="noreferrer"><img src={payment.proof} alt="Payment proof" className="size-14 rounded object-cover" /></a> : <div className="grid size-14 place-items-center rounded bg-[var(--soft)] text-[0.6rem] text-[var(--muted)]">No proof</div>}
              <div className="min-w-0 flex-1">
                <Link to={`/console/orders/${payment.order_id}`} className="mono text-sm font-semibold hover:text-[var(--brand)]">{payment.order_number}</Link>
                <p className="text-xs text-[var(--muted)]">{payment.customer_name} · {payment.methodLabel ?? payment.method} · {payment.kind} · {dateTime(payment.created_at)}</p>
                <p className="text-xs text-[var(--muted)]">Ref {payment.reference || "—"} · sender {payment.sender_number || "—"}</p>
              </div>
              <div className="text-right"><p className="text-sm font-semibold">{money(payment.amount_minor)}</p><Pill value={payment.status} /></div>
              {payment.status === "awaiting_verification" ? (
                <div className="flex gap-1.5">
                  <Button size="sm" onClick={async () => { try { await post(`/admin/orders/${payment.order_id}/payments/${payment.id}/decision`, { decision: "verified", note: "" }); push("Payment verified"); reload(); } catch (err) { push(err instanceof Error ? err.message : "Could not verify it.", "error"); } }}>Verify</Button>
                  <Button size="sm" variant="ghost" onClick={async () => { const note = window.prompt("Why can this payment not be matched?"); if (!note) return; try { await post(`/admin/orders/${payment.order_id}/payments/${payment.id}/decision`, { decision: "rejected", note }); push("Payment rejected"); reload(); } catch (err) { push(err instanceof Error ? err.message : "Could not reject it.", "error"); } }}>Reject</Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : <Empty title="Nothing waiting" body={status === "awaiting_verification" ? "Every submitted payment has been checked." : "No payments with that status."} />}
    </ConsolePage>
  );
}

interface ReturnRow { id: string; order_id: string; order_number: string; customer_name: string; phone: string; reason: string; reasonLabel: string; details: string; status: string; statusLabel: string; created_at: number; item: string; evidence: string | null }

export function ReturnsPage() {
  const { push } = useToast();
  const { data, error, loading, reload } = useAsync<{ returns: ReturnRow[] }>((signal) => get("/admin/returns", signal), []);
  return (
    <ConsolePage title="Returns" intro="Every request names the item and the reason. Refunding is a separate, recorded step.">
      <ErrorNote error={error} />
      {loading && !data ? <Loading rows={4} /> : data?.returns.length ? (
        <ul className="space-y-2">
          {data.returns.map((request) => (
            <li key={request.id} className="card p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <Link to={`/console/orders/${request.order_id}`} className="mono text-sm font-semibold hover:text-[var(--brand)]">{request.order_number}</Link>
                  <p className="text-xs text-[var(--muted)]">{request.customer_name} · {request.phone} · {dateTime(request.created_at)}</p>
                </div>
                <Pill value={request.status} label={request.statusLabel} />
              </div>
              <p className="mt-2 text-sm"><span className="font-semibold">{request.item}</span> · {request.reasonLabel}</p>
              <p className="text-xs text-[var(--muted)]">{request.details}</p>
              {request.evidence ? <a href={request.evidence} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs link">Photo evidence</a> : null}
              {!["refunded", "rejected"].includes(request.status) ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(["approved", "received", "rejected"] as const).map((decision) => (
                    <Button key={decision} size="sm" variant="ghost" onClick={async () => {
                      try { await post(`/admin/orders/${request.order_id}/returns/${request.id}/decision`, { decision, note: "", refundAmount: 0, restock: decision !== "rejected" }); push(`Return ${decision}`); reload(); }
                      catch (err) { push(err instanceof Error ? err.message : "That did not work.", "error"); }
                    }}>{decision === "approved" ? "Approve" : decision === "received" ? "Mark received" : "Reject"}</Button>
                  ))}
                  <Button size="sm" onClick={async () => { const amount = window.prompt("Refund amount in taka:"); if (!amount) return; try { await post(`/admin/orders/${request.order_id}/returns/${request.id}/decision`, { decision: "refunded", note: "", refundAmount: toMinor(amount), restock: true }); push("Refund recorded"); reload(); } catch (err) { push(err instanceof Error ? err.message : "That did not work.", "error"); } }}>Refund</Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : <Empty title="No return requests" body="When a customer asks to send something back, it appears here with its reason." />}
    </ConsolePage>
  );
}
