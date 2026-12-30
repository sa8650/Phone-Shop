import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { Check, Download, MapPin, Package, RotateCcw, Truck, X } from "lucide-react";
import { ApiError, get, post } from "../lib/api";
import { useAsync, useDocumentTitle } from "../lib/hooks";
import { useSession } from "../lib/session";
import { useToast } from "../lib/toast";
import { dateTime, money } from "../lib/format";
import type { OrderDetail, OrderItem } from "../lib/types";
import { Alert, Button, Copy, ErrorNote, Field, Input, Loading, Modal, Pill, Select, Textarea, cx } from "../components/ui";
import { CUSTOMER_CANCEL_REASONS, RETURN_REASONS, TRACK_STEPS } from "../../shared/domain";

const STEP_LABEL: Record<string, string> = {
  pending: "Order placed", confirmed: "Confirmed", processing: "Preparing", ready_to_ship: "Ready to ship",
  shipped: "Handed to courier", out_for_delivery: "Out for delivery", delivered: "Delivered", completed: "Completed",
};

export function OrderPage() {
  const { number } = useParams();
  const [search] = useSearchParams();
  const token = search.get("token") ?? "";
  const { shop, site, user, refresh } = useSession();
  const { push } = useToast();
  const { data, error, loading, reload } = useAsync<OrderDetail>((signal) => get<OrderDetail>(`/orders/${number}${token ? `?token=${encodeURIComponent(token)}` : ""}`, signal), [number, token]);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [returnItem, setReturnItem] = useState<OrderItem | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  useDocumentTitle(`Order ${number} | ${site.seo.titleSuffix || site.name}`);

  if (loading && !data) return <div className="wrap py-16"><Loading rows={6} /></div>;
  if (error) {
    return (
      <div className="wrap py-16">
        <ErrorNote error={error} />
        <div className="mt-4 flex gap-2">
          <Link to="/track-order" className="btn btn-primary">Track with your order number</Link>
          <Link to="/account/orders" className="btn btn-ghost">Your orders</Link>
        </div>
      </div>
    );
  }
  if (!data) return null;
  const { order, items, events, payments, deliveries, returns, paymentMethodDetails } = data;
  const active = deliveries[0];
  const stepIndex = TRACK_STEPS.indexOf(order.status);
  const exceptional = ["cancelled", "return_requested", "returned", "refunded"].includes(order.status);

  return (
    <div className="wrap py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-[var(--line)] pb-4">
        <div>
          <p className="mono text-[var(--brand)]">Order {order.number}</p>
          <h1 className="display mt-1 text-3xl">Thank you{order.customer ? `, ${order.customer.name.split(" ")[0]}` : ""}.</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">Placed {dateTime(order.placedAt)} · {order.deliveryMethodLabel.toLowerCase()} · {order.paymentMethodLabel}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Pill value={order.status} label={order.statusLabel} />
          <Pill value={order.paymentStatus} />
          <Button variant="ghost" size="sm" onClick={() => window.print()}><Download size={14} /> Print</Button>
        </div>
      </div>

      {token ? <Alert tone="info" title="Keep this page">This link is how you reach the order without an account. Bookmark it, or look it up any time with the order number and your mobile number.</Alert> : null}

      <div className="mt-4 grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-4">
          <section className="no-print rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4 sm:p-5">
            <h2 className="display text-lg">Progress</h2>
            {exceptional ? (
              <div className="mt-3 flex items-center gap-2 text-sm"><Pill value={order.status} label={order.statusLabel} /><span className="text-[var(--muted)]">{order.cancelReason ? `Reason: ${order.cancelReason.replace(/_/g, " ")}` : "This order left the normal journey."}</span></div>
            ) : (
              <ol className="mt-4 grid gap-3 sm:grid-cols-2">
                {TRACK_STEPS.map((step, index) => {
                  const done = stepIndex >= index && stepIndex !== -1;
                  const event = events.find((e) => e.to === step);
                  return (
                    <li key={step} className="flex gap-2.5">
                      <span className={cx("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border text-[0.6rem]", done ? "border-transparent bg-[var(--ink)] text-[var(--canvas)]" : "border-[var(--line-strong)] text-[var(--muted)]")}>
                        {done ? <Check size={11} /> : index + 1}
                      </span>
                      <div>
                        <p className={cx("text-sm", done ? "font-semibold" : "text-[var(--muted)]")}>{STEP_LABEL[step]}</p>
                        <p className="text-[0.7rem] text-[var(--muted)]">{event ? dateTime(event.at) : done ? "Recorded" : "Not yet"}</p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
            {active ? (
              <div className="mt-4 rounded-[calc(var(--radius)*0.7)] border border-[var(--line)] bg-[var(--soft)] p-3 text-sm">
                <p className="flex items-center gap-1.5 font-semibold"><Truck size={15} /> {active.courier_name || "Courier"} · {active.status.replace(/_/g, " ")}</p>
                {active.consignment_number ? <p className="mt-1 text-xs text-[var(--muted)]">Consignment {active.consignment_number} <Copy value={active.consignment_number} /></p> : null}
                {active.tracking_url ? <a href={active.tracking_url} target="_blank" rel="noreferrer noopener" className="mt-1 inline-block text-xs font-semibold text-[var(--brand)] underline">Open the courier tracking page</a> : null}
                {active.delivered_at ? <p className="mt-1 text-xs text-[var(--muted)]">Delivered {dateTime(active.delivered_at)}</p> : null}
              </div>
            ) : <p className="mt-4 text-xs text-[var(--muted)]">No courier details yet. They appear here once our staff dispatch the parcel.</p>}
          </section>

          <section className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4 sm:p-5">
            <div className="flex items-center justify-between"><h2 className="display text-lg">Items</h2><span className="mono text-[var(--muted)]">{items.length} line{items.length === 1 ? "" : "s"}</span></div>
            <ul className="mt-3 divide-y divide-[var(--line)]">
              {items.map((item) => (
                <li key={item.id} className="flex gap-3 py-3 first:pt-0">
                  {item.image ? <img src={item.image} alt="" className="size-16 rounded object-cover" /> : <span className="grid size-16 place-items-center rounded bg-[var(--soft)]"><Package size={18} /></span>}
                  <div className="min-w-0 flex-1">
                    <Link to={`/products/${item.slug}`} className="block text-sm font-semibold hover:text-[var(--brand)]">{item.name}</Link>
                    <p className="text-xs text-[var(--muted)]">{item.variantName} · SKU {item.sku} · {item.condition === "used" ? "Pre-owned" : "New"}</p>
                    {item.specs ? <p className="mt-0.5 line-clamp-1 text-[0.7rem] text-[var(--muted)]">{item.specs}</p> : null}
                    <p className="mt-0.5 text-xs">{item.quantity} × {money(item.unitPrice)}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold tabular-nums">{money(item.lineTotal)}</p>
                    {order.canRequestReturn && !returns.some((r) => r.order_item_id === item.id) ? (
                      <button type="button" onClick={() => setReturnItem(item)} className="mt-1 text-[0.7rem] font-semibold text-[var(--muted)] hover:text-[var(--brand)]">Request a return</button>
                    ) : null}
                    {returns.some((r) => r.order_item_id === item.id) ? <p className="mt-1 text-[0.65rem] text-[var(--warn)]">Return {returns.find((r) => r.order_item_id === item.id)!.status}</p> : null}
                  </div>
                </li>
              ))}
            </ul>
            <dl className="mt-3 space-y-1 border-t border-[var(--line)] pt-3 text-sm">
              <div className="flex justify-between"><dt className="text-[var(--muted)]">Subtotal</dt><dd className="tabular-nums">{money(order.subtotal)}</dd></div>
              {order.discount ? <div className="flex justify-between text-[var(--ok)]"><dt>Coupon {order.couponCode}</dt><dd className="tabular-nums">−{money(order.discount)}</dd></div> : null}
              {order.tax ? <div className="flex justify-between"><dt className="text-[var(--muted)]">{shop.tax.label}</dt><dd className="tabular-nums">{money(order.tax)}</dd></div> : null}
              <div className="flex justify-between"><dt className="text-[var(--muted)]">Delivery</dt><dd className="tabular-nums">{order.deliveryFee ? money(order.deliveryFee) : "Free"}</dd></div>
              <div className="flex justify-between border-t border-[var(--ink)] pt-2 text-base font-semibold"><dt>Total</dt><dd className="tabular-nums">{money(order.total)}</dd></div>
              <div className="flex justify-between text-xs text-[var(--muted)]"><dt>Verified paid</dt><dd>{money(order.paidVerified)}</dd></div>
              {order.refunded ? <div className="flex justify-between text-xs text-[var(--ok)]"><dt>Refunded</dt><dd>{money(order.refunded)}</dd></div> : null}
            </dl>
          </section>

          <section className="no-print rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4 sm:p-5">
            <h2 className="display text-lg">History</h2>
            <ol className="mt-3 space-y-3">
              {events.map((event) => (
                <li key={event.id} className="flex gap-3 text-sm">
                  <span className="mono w-24 shrink-0 text-[var(--muted)]">{dateTime(event.at).split(", ")[0]}</span>
                  <div className="border-l border-[var(--line)] pl-3">
                    <p>{event.message || event.type.replace(/_/g, " ")}</p>
                    <p className="text-[0.68rem] text-[var(--muted)]">{event.actorKind === "staff" ? "Shop team" : event.actorKind === "customer" ? "You" : "System"}{event.actor ? ` · ${event.actor}` : ""}</p>
                  </div>
                </li>
              ))}
              {!events.length ? <p className="text-xs text-[var(--muted)]">No events recorded.</p> : null}
            </ol>
          </section>
        </div>

        <aside className="space-y-3">
          {order.canCancel ? (
            <div className="no-print rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4">
              <h2 className="display text-lg">Need to cancel?</h2>
              <p className="mt-1 text-xs text-[var(--muted)]">The shop allows cancelling until the parcel is handed to the courier. Stock returns to the shelf immediately.</p>
              <Button variant="ghost" className="mt-3 w-full" onClick={() => setCancelOpen(true)}><X size={15} /> Cancel this order</Button>
            </div>
          ) : null}

          {["unpaid", "partially_paid", "failed", "cod_due"].includes(order.paymentStatus) && ["pending", "awaiting_payment", "payment_verification"].includes(order.status) ? (
            <div className="no-print rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4">
              <h2 className="display text-lg">Payment</h2>
              <p className="mt-1 text-xs text-[var(--muted)]">{order.paymentMethod === "cod" ? `Cash on delivery${order.advanceExpected ? `, with ${money(order.advanceExpected)} due up front` : ""}.` : `Send the money with ${order.paymentMethodLabel}, then record the transaction ID here.`}</p>
              <Button className="mt-3 w-full" onClick={() => setPayOpen(true)}>Record a payment</Button>
            </div>
          ) : null}

          <div className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4">
            <h2 className="display text-lg">Payments</h2>
            <ul className="mt-2 space-y-2 text-sm">
              {payments.map((payment) => (
                <li key={payment.id} className="flex items-start justify-between gap-2 border-b border-[var(--line)] pb-2 last:border-0">
                  <div>
                    <p className="font-semibold">{money(payment.amount_minor)} · {paymentMethodDetails?.label ?? payment.method}</p>
                    <p className="text-xs text-[var(--muted)]">{payment.reference || payment.kind}{payment.sender_number ? ` · from ${payment.sender_number}` : ""}</p>
                    <p className="text-[0.68rem] text-[var(--muted)]">{payment.rejection_reason || payment.note}</p>
                  </div>
                  <Pill value={payment.status} />
                </li>
              ))}
              {!payments.length ? <li className="text-xs text-[var(--muted)]">Nothing recorded yet.</li> : null}
            </ul>
          </div>

          <div className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4">
            <h2 className="display text-lg">Delivery to</h2>
            {order.customer ? (
              <address className="mt-2 space-y-0.5 text-sm not-italic">
                <p className="font-semibold">{order.customer.name}</p>
                <p>{order.customer.address}</p>
                <p>{order.customer.area}, {order.customer.district}</p>
                {order.customer.postalCode ? <p>{order.customer.postalCode}</p> : null}
                <p><a href={`tel:${order.customer.phone}`} className="link">{order.customer.phone}</a></p>
                {order.customer.email ? <p className="text-xs text-[var(--muted)]">{order.customer.email}</p> : null}
              </address>
            ) : (
              <p className="mt-2 flex items-center gap-1.5 text-sm text-[var(--muted)]"><MapPin size={14} /> Saved with the order. Sign in or open the emailed link to see the full address.</p>
            )}
            {order.notes ? <p className="mt-2 rounded bg-[var(--soft)] p-2 text-xs">{order.notes}</p> : null}
          </div>

          <div className="no-print rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4 text-sm">
            <p className="font-semibold">Need help with this order?</p>
            <p className="mt-1 text-xs text-[var(--muted)]">Quote {order.number} so we can find it straight away.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Link to="/contact" className="btn btn-ghost btn-sm">Contact us</Link>
              <Link to="/returns" className="btn btn-ghost btn-sm">Return policy</Link>
              {user && !token ? <Link to="/account/orders" className="btn btn-ghost btn-sm">All orders</Link> : null}
            </div>
          </div>
        </aside>
      </div>

      <CancelModal open={cancelOpen} onClose={() => setCancelOpen(false)} />
      <ReturnModal item={returnItem} onClose={() => setReturnItem(null)} />
      <PaymentModal open={payOpen} onClose={() => setPayOpen(false)} method={order.paymentMethod} due={order.advanceExpected || order.total} />

      <div className="hidden print:block">
        <h1 className="display text-2xl">{site.name} · Invoice {order.invoice}</h1>
        <p>{order.number} · {dateTime(order.placedAt)}</p>
      </div>
    </div>
  );

  function CancelModal({ open, onClose }: { open: boolean; onClose: () => void }) {
    const [reason, setReason] = useState("changed_mind");
    const [note, setNote] = useState("");
    const [busy, setBusy] = useState(false);
    const [failure, setFailure] = useState<string | null>(null);
    return (
      <Modal open={open} onClose={onClose} title="Cancel this order" footer={<><Button variant="ghost" onClick={onClose}>Keep the order</Button><Button variant="danger" loading={busy} onClick={async () => {
        setBusy(true); setFailure(null);
        try { await post(`/orders/${order.number}/cancel`, { reason, note }); push("Order cancelled"); onClose(); reload(); void refresh(); }
        catch (err) { setFailure(err instanceof Error ? err.message : "The order could not be cancelled."); }
        finally { setBusy(false); }
      }}>Cancel the order</Button></>}>
        <div className="space-y-3">
          <Field label="Why?" htmlFor="cancel-reason"><Select id="cancel-reason" value={reason} onChange={(e) => setReason(e.target.value)}>{Object.entries(CUSTOMER_CANCEL_REASONS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</Select></Field>
          <Field label="Anything else" optional htmlFor="cancel-note"><Textarea id="cancel-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></Field>
          {failure ? <ErrorNote error={new Error(failure)} /> : null}
        </div>
      </Modal>
    );
  }

  function ReturnModal({ item, onClose }: { item: OrderItem | null; onClose: () => void }) {
    const [reason, setReason] = useState("defective");
    const [details, setDetails] = useState("");
    const [busy, setBusy] = useState(false);
    const [failure, setFailure] = useState<string | null>(null);
    return (
      <Modal open={Boolean(item)} onClose={onClose} title="Request a return" footer={<><Button variant="ghost" onClick={onClose}>Not now</Button><Button loading={busy} onClick={async () => {
        if (!item) return;
        setBusy(true); setFailure(null);
        try { await post(`/orders/${order.number}/returns`, { itemId: item.id, reason, details }); push("Return requested. We will review it."); onClose(); reload(); }
        catch (err) { setFailure(err instanceof Error ? err.message : "The return could not be requested."); }
        finally { setBusy(false); }
      }}>Send the request</Button></>}>
        {item ? (
          <div className="space-y-3">
            <p className="text-sm">{item.name} · {item.variantName}</p>
            <Field label="What is wrong?" htmlFor="return-reason"><Select id="return-reason" value={reason} onChange={(e) => setReason(e.target.value)}>{Object.entries(RETURN_REASONS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</Select></Field>
            <Field label="Tell us more" optional htmlFor="return-details" hint={`Returns are open for ${shop.afterSales.returnWindowDays} days after delivery.`}><Textarea id="return-details" value={details} onChange={(e) => setDetails(e.target.value)} maxLength={500} /></Field>
            {failure ? <ErrorNote error={new Error(failure)} /> : null}
          </div>
        ) : null}
      </Modal>
    );
  }

  function PaymentModal({ open, onClose, method, due }: { open: boolean; onClose: () => void; method: string; due: number }) {
    const [amount, setAmount] = useState(String(Math.round(due) / 100));
    const [reference, setReference] = useState("");
    const [sender, setSender] = useState("");
    const [busy, setBusy] = useState(false);
    const [failure, setFailure] = useState<string | null>(null);
    return (
      <Modal open={open} onClose={onClose} title="Record a payment" footer={<><Button variant="ghost" onClick={onClose}>Close</Button><Button loading={busy} onClick={async () => {
        setBusy(true); setFailure(null);
        try {
          await post(`/orders/${order.number}/payments`, { amount: Math.round(Number(amount.replace(/[^\d.]/g, "")) * 100), method, reference, sender });
          push("Payment recorded. We check it before the order moves on.");
          onClose(); reload();
        } catch (err) { if (err instanceof ApiError) setFailure(Object.values(err.fields)[0] ?? err.message); else setFailure(err instanceof Error ? err.message : "Could not record it."); }
        finally { setBusy(false); }
      }}>Send for verification</Button></>}>
        <div className="space-y-3">
          <p className="text-sm text-[var(--muted)]">We only mark an order paid after matching the transaction in our own statement. Nothing here claims money has been received.</p>
          {paymentMethodDetails ? (
            <div className="rounded-[calc(var(--radius)*0.7)] border border-[var(--line)] bg-[var(--soft)] p-3 text-xs">
              <p className="font-semibold">{paymentMethodDetails.label}</p>
              {paymentMethodDetails.instructions ? <p className="mt-0.5 text-[var(--muted)]">{paymentMethodDetails.instructions}</p> : null}
              {[["Account", paymentMethodDetails.accountNumber], ["Account name", paymentMethodDetails.accountName], ["Bank", paymentMethodDetails.bankName], ["Network", paymentMethodDetails.network]]
                .filter(([, value]) => Boolean(value))
                .map(([label, value]) => <p key={label} className="mt-0.5"><span className="text-[var(--muted)]">{label}: </span><span className="font-semibold break-anywhere">{value}</span></p>)}
              {paymentMethodDetails.kind === "crypto" ? <p className="mt-1 text-[var(--warn)]">Never share a wallet private key or seed phrase with anyone.</p> : null}
            </div>
          ) : null}
          <Field label="Amount paid" htmlFor="pay-amount" hint={`Due now: ${money(due)}`}><Input id="pay-amount" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" /></Field>
          <Field label="Transaction ID" htmlFor="pay-ref"><Input id="pay-ref" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="e.g. BK8H2K9L" /></Field>
          <Field label="Sender number" optional htmlFor="pay-sender"><Input id="pay-sender" value={sender} onChange={(e) => setSender(e.target.value)} inputMode="tel" /></Field>
          {failure ? <ErrorNote error={new Error(failure)} /> : null}
        </div>
      </Modal>
    );
  }
}

export function TrackOrderPage() {
  const { site } = useSession();
  const navigate = useNavigate();
  const [number, setNumber] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  useDocumentTitle(`Track an order | ${site.seo.titleSuffix || site.name}`);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true); setFailure(null);
    try {
      const result = await post<{ accessToken: string; order: { number: string } }>("/orders/lookup", { number: number.trim(), phone });
      navigate(`/orders/${result.order.number}?token=${encodeURIComponent(result.accessToken)}`);
    } catch (err) { setFailure(err instanceof Error ? err.message : "That order could not be found."); }
    finally { setBusy(false); }
  };
  return (
    <div className="wrap grid gap-8 py-12 lg:grid-cols-2 lg:items-center">
      <div>
        <p className="mono text-[var(--brand)]">Tracking</p>
        <h1 className="display mt-2 text-4xl">Where is my order?</h1>
        <p className="mt-3 max-w-md text-sm text-[var(--muted)]">Use the order number from your confirmation and the mobile number you gave us. If you have an account, all your orders are listed there.</p>
        <form onSubmit={submit} className="mt-5 max-w-md space-y-3">
          <Field label="Order number" htmlFor="track-number"><Input id="track-number" value={number} onChange={(e) => setNumber(e.target.value.toUpperCase())} placeholder="VL-240101-AB12" autoComplete="off" /></Field>
          <Field label="Mobile number" htmlFor="track-phone"><Input id="track-phone" value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d]/g, "").slice(0, 11))} inputMode="tel" placeholder="01712345678" /></Field>
          {failure ? <ErrorNote error={new Error(failure)} /> : null}
          <Button type="submit" loading={busy} size="lg" className="w-full sm:w-auto">Find my order</Button>
        </form>
        <p className="mt-3 text-xs text-[var(--muted)]">Lost the number? <Link to="/contact" className="link">Message us</Link> with the phone number you ordered with.</p>
      </div>
      <div className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-5">
        <div className="flex items-center gap-2"><RotateCcw size={16} className="text-[var(--brand)]" /><p className="font-semibold">What you will see</p></div>
        <ul className="mt-3 space-y-3 text-sm">
          <li className="flex gap-2"><Check size={15} className="mt-0.5 text-[var(--ok)]" /> The real status our team recorded, with times.</li>
          <li className="flex gap-2"><Check size={15} className="mt-0.5 text-[var(--ok)]" /> Courier name, consignment number and the tracking link once dispatched.</li>
          <li className="flex gap-2"><Check size={15} className="mt-0.5 text-[var(--ok)]" /> Payments you recorded and whether they were verified.</li>
          <li className="flex gap-2"><Check size={15} className="mt-0.5 text-[var(--ok)]" /> The cancel and return actions, when they are still open.</li>
        </ul>
        <div className="mt-4 rounded-[calc(var(--radius)*0.7)] bg-[var(--soft)] p-3 text-xs text-[var(--muted)]">
          <p className="font-semibold text-[var(--ink)]">Before the courier scans it</p>
          <p className="mt-1">The page shows the last step our team recorded. Courier scans appear once the parcel is in the courier's system.</p>
        </div>
      </div>
    </div>
  );
}
