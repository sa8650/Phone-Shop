import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { ArrowLeft, Check, Lock, MapPin, Truck } from "lucide-react";
import { ApiError, get, post } from "../lib/api";
import { useAsync, useDocumentTitle } from "../lib/hooks";
import { useSession } from "../lib/session";
import { useToast } from "../lib/toast";
import { money } from "../lib/format";
import type { Address, CartData, OrderMessage, Quote } from "../lib/types";
import { Alert, Button, Checkbox, ErrorNote, Field, Input, Loading, Price, Select, cx } from "../components/ui";
import { DISTRICTS, areasOf, divisionOf } from "../../shared/locations";
import type { PaymentMethod } from "../../shared/domain";

interface FormState {
  fullName: string; phone: string; email: string; addressLine: string; district: string; area: string; postalCode: string; instructions: string;
  notes: string; deliveryMethod: "courier" | "pickup"; paymentMethod: PaymentMethod; paymentReference: string; paymentSender: string;
}

const empty: FormState = {
  fullName: "", phone: "", email: "", addressLine: "", district: "", area: "", postalCode: "", instructions: "",
  notes: "", deliveryMethod: "courier", paymentMethod: "cod", paymentReference: "", paymentSender: "",
};

export function CheckoutPage() {
  const { shop, site, user, refresh } = useSession();
  const { push } = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState<FormState>(() => ({ ...empty, district: localStorage.getItem("voltra:district") ?? "" }));
  const [coupon, setCoupon] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sameAsBilling] = useState(true);
  const [savedAddresses, setSavedAddresses] = useState<Address[]>([]);
  useDocumentTitle(`Checkout | ${site.name}`);

  const cart = useAsync<CartData>((signal) => get<CartData>("/cart", signal), []);
  const quote = useAsync<Quote>((signal) => get<Quote>(`/checkout/quote?district=${encodeURIComponent(form.district)}&method=${form.deliveryMethod}&coupon=${encodeURIComponent(appliedCoupon)}`, signal), [form.district, form.deliveryMethod, appliedCoupon]);

  useEffect(() => {
    if (!user) return;
    setForm((current) => ({ ...current, fullName: current.fullName || user.fullName, phone: current.phone || user.phone || "", email: current.email || user.email, district: current.district || user.preferredDistrict || "" }));
    get<{ addresses: Address[] }>("/account").then((data) => setSavedAddresses(data.addresses)).catch(() => undefined);
  }, [user]);

  useEffect(() => {
    const available = quote.data?.paymentMethods ?? [];
    if (available.length && !available.includes(form.paymentMethod)) setForm((current) => ({ ...current, paymentMethod: available[0]! }));
  }, [quote.data, form.paymentMethod]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((current) => ({ ...current, [key]: value }));
  const areas = useMemo(() => areasOf(form.district), [form.district]);
  const total = quote.data?.total ?? 0;
  const items = cart.data?.items ?? [];
  const needsReference = form.paymentMethod !== "cod" && (quote.data?.advance ?? 0) > 0;

  const applyAddress = (address: Address) => {
    setForm((current) => ({
      ...current, fullName: address.full_name, phone: address.phone, addressLine: address.address_line,
      district: address.district, area: address.area, postalCode: address.postal_code,
    }));
  };

  const applyCoupon = async () => {
    setError(null);
    try {
      const next = await post<CartData>("/cart/coupon", { code: coupon.trim() });
      if (next.couponError) { setError(next.couponError); return; }
      setAppliedCoupon(coupon.trim().toUpperCase());
      quote.reload();
      push("Coupon applied");
    } catch (err) { setError(err instanceof Error ? err.message : "The coupon could not be applied."); }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setFields({});
    const local: Record<string, string> = {};
    if (form.fullName.trim().length < 2) local.fullName = "Enter the full name for delivery.";
    if (!/^01[3-9]\d{8}$/.test(form.phone)) local.phone = "Enter an 11-digit mobile number, for example 01712345678.";
    if (!user && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email)) local.email = "Add an email so we can send order updates.";
    if (form.addressLine.trim().length < 5) local.addressLine = "Add the house, road and area.";
    if (form.deliveryMethod === "courier") {
      if (!form.district) local.district = "Choose a district.";
      if (!form.area) local.area = "Choose a city or upazila.";
    }
    if (needsReference && form.paymentReference.trim().length < 4) local.paymentReference = "Enter the transaction ID from your payment.";
    if (Object.keys(local).length) { setFields(local); setError("Check the highlighted fields."); return; }

    setBusy(true);
    try {
      const key = idempotencyKey(items.map((i) => `${i.variantId}:${i.quantity}`).join(","));
      const placed = await post<OrderMessage>("/checkout", {
        idempotencyKey: key,
        address: {
          fullName: form.fullName, phone: form.phone, addressLine: form.addressLine,
          district: form.deliveryMethod === "pickup" ? (form.district || "Dhaka") : form.district,
          area: form.deliveryMethod === "pickup" ? (form.area || "Shop pickup") : form.area,
          postalCode: form.postalCode, instructions: form.instructions,
        },
        email: form.email, notes: form.notes, deliveryMethod: form.deliveryMethod, paymentMethod: form.paymentMethod,
        couponCode: appliedCoupon, expectedTotal: total,
        paymentReference: form.paymentReference, paymentSender: form.paymentSender,
      });
      sessionStorage.removeItem("voltra:checkout-key");
      await refresh();
      push(`Order ${placed.orderNumber} received`);
      navigate(placed.path ?? `/orders/${placed.orderNumber}${placed.accessToken ? `?token=${placed.accessToken}` : ""}`);
    } catch (err) {
      if (err instanceof ApiError) { setFields(err.fields); setError(err.message); }
      else setError(err instanceof Error ? err.message : "The order could not be placed.");
    } finally { setBusy(false); }
  };

  if (cart.loading && !cart.data) return <div className="wrap py-16"><Loading rows={6} /></div>;
  if (cart.data && cart.data.items.length === 0) {
    return (
      <div className="wrap py-16 text-center">
        <h1 className="display text-3xl">There is nothing to check out</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">Add something to the cart first; we will keep it here.</p>
        <Link to="/shop" className="btn btn-primary mt-5">Browse the shop</Link>
      </div>
    );
  }

  const account = shop.payments.accounts[form.paymentMethod];

  return (
    <div className="wrap py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-[var(--line)] pb-4">
        <div>
          <Link to="/cart" className="mono inline-flex items-center gap-1 text-[var(--muted)] hover:text-[var(--ink)]"><ArrowLeft size={12} /> Back to cart</Link>
          <h1 className="display mt-1 text-3xl sm:text-4xl">Checkout</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">No account needed. Payment is confirmed by our team, and the order moves on only then.</p>
        </div>
        <span className="chip chip-ok"><Lock size={12} /> Secure, same-site cookies</span>
      </div>

      <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[1.45fr_1fr]" noValidate>
        <div className="space-y-4">
          {savedAddresses.length ? (
            <div className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4">
              <p className="mono mb-2 text-[var(--muted)]">Saved addresses</p>
              <div className="flex flex-wrap gap-2">
                {savedAddresses.map((address) => (
                  <button key={address.id} type="button" onClick={() => applyAddress(address)} className="rounded-[calc(var(--radius)*0.55)] border border-[var(--line-strong)] px-3 py-2 text-left text-xs hover:border-[var(--ink)]">
                    <span className="block font-semibold">{address.label || "Address"}</span>
                    <span className="text-[var(--muted)]">{address.area}, {address.district}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <section className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4 sm:p-5">
            <div className="mb-3 flex items-center gap-2"><span className="mono grid size-6 place-items-center rounded-full bg-[var(--ink)] text-[var(--canvas)]">1</span><h2 className="display text-lg">Contact and delivery</h2></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Full name" error={fields.fullName} htmlFor="fullName"><Input id="fullName" value={form.fullName} aria-invalid={Boolean(fields.fullName)} onChange={(e) => set("fullName", e.target.value)} autoComplete="name" /></Field>
              <Field label="Mobile number" error={fields.phone} htmlFor="phone" hint="Used by the courier to reach you."><Input id="phone" value={form.phone} inputMode="tel" aria-invalid={Boolean(fields.phone)} onChange={(e) => set("phone", e.target.value.replace(/[^\d]/g, "").slice(0, 11))} autoComplete="tel" /></Field>
              <Field label="Email" error={fields.email} htmlFor="email" hint={user ? "Signed in as " + user.email : "For the order confirmation and updates."}><Input id="email" type="email" value={form.email} aria-invalid={Boolean(fields.email)} onChange={(e) => set("email", e.target.value)} autoComplete="email" /></Field>
              <Field label="Postal code" optional htmlFor="postalCode" error={fields.postalCode}><Input id="postalCode" value={form.postalCode} inputMode="numeric" maxLength={4} onChange={(e) => set("postalCode", e.target.value.replace(/[^\d]/g, ""))} autoComplete="postal-code" /></Field>
            </div>

            <div className="mt-4 flex rounded-[calc(var(--radius)*0.6)] border border-[var(--line-strong)] p-0.5">
              <button type="button" onClick={() => set("deliveryMethod", "courier")} className={cx("flex-1 rounded-[calc(var(--radius)*0.5)] px-3 py-2 text-sm font-semibold", form.deliveryMethod === "courier" && "bg-[var(--ink)] text-[var(--canvas)]")}><Truck size={14} className="mr-1 inline" /> Courier</button>
              <button type="button" disabled={!shop.delivery.pickup.enabled} onClick={() => set("deliveryMethod", "pickup")} className={cx("flex-1 rounded-[calc(var(--radius)*0.5)] px-3 py-2 text-sm font-semibold disabled:opacity-40", form.deliveryMethod === "pickup" && "bg-[var(--ink)] text-[var(--canvas)]")}><MapPin size={14} className="mr-1 inline" /> Pick up from the shop</button>
            </div>

            {form.deliveryMethod === "courier" ? (
              <>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Field label="District" error={fields.district} htmlFor="district">
                    <Select id="district" value={form.district} aria-invalid={Boolean(fields.district)} onChange={(e) => { set("district", e.target.value); set("area", ""); localStorage.setItem("voltra:district", e.target.value); }}>
                      <option value="">Choose a district</option>
                      {DISTRICTS.map((d) => <option key={d} value={d}>{d}{divisionOf(d) ? ` · ${divisionOf(d)}` : ""}</option>)}
                    </Select>
                  </Field>
                  <Field label="City or upazila" error={fields.area} htmlFor="area">
                    <Input id="area" list="areas" value={form.area} aria-invalid={Boolean(fields.area)} onChange={(e) => set("area", e.target.value)} autoComplete="address-level2" />
                    <datalist id="areas">{areas.map((area) => <option key={area} value={area} />)}</datalist>
                  </Field>
                </div>
                <div className="mt-3">
                  <Field label="House, road and area" error={fields.addressLine} htmlFor="addressLine"><Input id="addressLine" value={form.addressLine} aria-invalid={Boolean(fields.addressLine)} onChange={(e) => set("addressLine", e.target.value)} autoComplete="street-address" /></Field>
                </div>
                <div className="mt-3">
                  <Field label="Delivery instructions" optional htmlFor="instructions"><Input id="instructions" value={form.instructions} onChange={(e) => set("instructions", e.target.value)} placeholder="Landmark, gate code, best time to call" /></Field>
                </div>
              </>
            ) : (
              <div className="mt-3 rounded-[calc(var(--radius)*0.7)] border border-[var(--line)] bg-[var(--soft)] p-3 text-sm">
                <p className="font-semibold">{shop.delivery.pickup.location}</p>
                <p className="text-[var(--muted)]">{shop.delivery.pickup.hours}</p>
                <p className="mt-1 text-xs text-[var(--muted)]">{shop.delivery.pickup.instructions}</p>
              </div>
            )}
          </section>

          <section className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4 sm:p-5">
            <div className="mb-3 flex items-center gap-2"><span className="mono grid size-6 place-items-center rounded-full bg-[var(--ink)] text-[var(--canvas)]">2</span><h2 className="display text-lg">Payment</h2></div>
            {(quote.data?.paymentMethods ?? []).length === 0 ? <Alert tone="warn">No payment method is open right now. Contact the shop and we will arrange it.</Alert> : (
              <div className="grid gap-2">
                {shop.payments.enabled.map((method) => (
                  <label key={method.id} className={cx("flex cursor-pointer items-start gap-3 rounded-[calc(var(--radius)*0.6)] border p-3", form.paymentMethod === method.id ? "border-[var(--ink)] bg-[var(--soft)]" : "border-[var(--line)]")}>
                    <input type="radio" name="payment" value={method.id} checked={form.paymentMethod === method.id} onChange={() => set("paymentMethod", method.id)} className="mt-1 accent-[var(--brand)]" />
                    <span className="flex-1">
                      <span className="block text-sm font-semibold">{method.label}</span>
                      <span className="block text-xs text-[var(--muted)]">{shop.payments.instructions[method.id] || (method.id === "cod" ? "Pay the courier when the parcel arrives." : "Pay first, then tell us the transaction ID.")}</span>
                      {form.paymentMethod === method.id && method.id !== "cod" && account?.number ? (
                        <span className="mt-1 block text-xs font-semibold">{account.bank || account.type} · {account.number}{account.holder ? ` · ${account.holder}` : ""}</span>
                      ) : null}
                    </span>
                    {form.paymentMethod === method.id ? <Check size={16} className="mt-0.5 text-[var(--brand)]" /> : null}
                  </label>
                ))}
              </div>
            )}
            {needsReference ? (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field label="Transaction ID" error={fields.paymentReference} htmlFor="paymentReference" hint="From your wallet or bank receipt."><Input id="paymentReference" value={form.paymentReference} aria-invalid={Boolean(fields.paymentReference)} onChange={(e) => set("paymentReference", e.target.value)} /></Field>
                <Field label="Sender number" optional htmlFor="paymentSender"><Input id="paymentSender" value={form.paymentSender} onChange={(e) => set("paymentSender", e.target.value)} /></Field>
              </div>
            ) : null}
            <p className="mt-3 text-xs text-[var(--muted)]">{shop.payments.verificationNote || "We check every advance payment against our statement before the order is confirmed."}</p>
          </section>

          <section className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4 sm:p-5">
            <div className="mb-3 flex items-center gap-2"><span className="mono grid size-6 place-items-center rounded-full bg-[var(--ink)] text-[var(--canvas)]">3</span><h2 className="display text-lg">Order notes</h2></div>
            <Field label="Anything we should know" optional htmlFor="notes"><textarea id="notes" value={form.notes} onChange={(e) => set("notes", e.target.value)} maxLength={500} className="textarea" placeholder="Gift wrap, invoice details, a preferred delivery window" /></Field>
            <div className="mt-3"><Checkbox checked={sameAsBilling} onChange={() => undefined} label="Billing address is the same as delivery" /></div>
          </section>
        </div>

        <aside className="space-y-3 lg:sticky lg:top-32 lg:self-start">
          <div className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4 sm:p-5">
            <h2 className="display text-lg">Your order</h2>
            <ul className="mt-3 space-y-2.5">
              {items.map((item) => (
                <li key={item.variantId} className="flex gap-2.5">
                  {item.image ? <img src={item.image} alt="" className="size-12 rounded object-cover" /> : <span className="grid size-12 place-items-center rounded bg-[var(--soft)] text-xs">—</span>}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold">{item.name}</span>
                    <span className="block text-[0.7rem] text-[var(--muted)]">{item.variantName} · ×{item.quantity}</span>
                  </span>
                  <span className="text-xs font-semibold tabular-nums">{money(item.lineTotal)}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-3 space-y-1.5 border-t border-[var(--line)] pt-3 text-sm">
              <div className="flex justify-between"><dt className="text-[var(--muted)]">Subtotal</dt><dd className="tabular-nums">{money(quote.data?.subtotal ?? 0)}</dd></div>
              {quote.data?.discount ? <div className="flex justify-between text-[var(--ok)]"><dt>Coupon {quote.data.coupon?.code}</dt><dd className="tabular-nums">−{money(quote.data.discount)}</dd></div> : null}
              {quote.data?.tax ? <div className="flex justify-between"><dt className="text-[var(--muted)]">{shop.tax.label}</dt><dd className="tabular-nums">{money(quote.data.tax)}</dd></div> : null}
              <div className="flex justify-between"><dt className="text-[var(--muted)]">Delivery</dt><dd className="tabular-nums">{form.deliveryMethod === "pickup" ? "Pickup" : quote.data?.deliveryFee ? money(quote.data.deliveryFee) : form.district ? "Free" : "Choose a district"}</dd></div>
            </dl>
            <div className="mt-3 flex items-center justify-between border-t border-[var(--ink)] pt-3">
              <span className="font-semibold">Total</span>
              <Price minor={total} symbol={shop.currency.symbol} className="text-lg" />
            </div>
            {quote.data?.advance ? <p className="mt-1 text-right text-xs text-[var(--warn)]">Pay now: {money(quote.data.advance)} · rest on delivery</p> : null}

            <div className="mt-3 flex gap-2">
              <input value={coupon} onChange={(e) => setCoupon(e.target.value.toUpperCase())} placeholder="Coupon code" aria-label="Coupon code" className="input" />
              <Button type="button" variant="ghost" onClick={() => void applyCoupon()} disabled={!coupon.trim()}>Apply</Button>
            </div>
            {appliedCoupon ? <p className="mt-2 text-xs text-[var(--ok)]">{appliedCoupon} applied <button type="button" className="ml-1 text-[var(--muted)] underline" onClick={() => { setAppliedCoupon(""); setCoupon(""); }}>remove</button></p> : null}
            {quote.data?.issues.length ? <p className="mt-2 text-xs text-[var(--danger)]">{quote.data.issues[0]}</p> : null}

            <ErrorNote error={error ? new ApiError(422, "CHECK", error) : null} />
            <Button type="submit" size="lg" className="mt-3 w-full" loading={busy} disabled={!quote.data || quote.data.issues.length > 0 || (quote.data?.paymentMethods.length ?? 0) === 0}>
              Place order · {money(total)}
            </Button>
            <p className="mt-2 text-center text-[0.68rem] text-[var(--muted)]">Placing the order does not take any money. {form.paymentMethod === "cod" ? "You pay the courier." : "Our team verifies the transfer first."}</p>
            <p className="mt-1 text-center text-[0.68rem] text-[var(--muted)]">By ordering you accept the <Link to="/terms" className="link">terms</Link> and <Link to="/returns" className="link">return policy</Link>.</p>
          </div>
          <div className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--soft)] p-3 text-xs text-[var(--muted)]">
            <p className="font-semibold text-[var(--ink)]">Prefer to talk first?</p>
            <p>{shop.phone || "Call the shop"} · {shop.serviceHours || "during service hours"}</p>
          </div>
        </aside>
      </form>
    </div>
  );
}

/** Reuses one key for the same cart, so a double tap cannot create two orders. */
function idempotencyKey(signature: string): string {
  const stored = sessionStorage.getItem("voltra:checkout-key");
  if (stored) {
    try {
      const parsed = JSON.parse(stored) as { signature: string; key: string };
      if (parsed.signature === signature) return parsed.key;
    } catch { /* fall through */ }
  }
  const key = (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`).replace(/-/g, "").slice(0, 32);
  sessionStorage.setItem("voltra:checkout-key", JSON.stringify({ signature, key }));
  return key;
}
