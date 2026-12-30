import { useState } from "react";
import { Link } from "react-router";
import { ArrowRight, ShoppingBag, Tag, Truck } from "lucide-react";
import { api, del, post } from "../lib/api";
import { money } from "../lib/format";
import { useAsync, useDocumentTitle } from "../lib/hooks";
import { useSession } from "../lib/session";
import { useToast } from "../lib/toast";
import type { CartData } from "../lib/types";
import { CartLineItem } from "../components/CartLineItem";
import { Alert, Button, Empty, ErrorNote, Loading, Price } from "../components/ui";
import { DISTRICTS } from "../../shared/locations";

export function CartPage() {
  const { shop, site, refresh } = useSession();
  const { push } = useToast();
  const [district, setDistrict] = useState(() => localStorage.getItem("voltra:district") ?? "Dhaka");
  const [method, setMethod] = useState<"courier" | "pickup">("courier");
  const [coupon, setCoupon] = useState("");
  const [busy, setBusy] = useState(false);
  const { data, error, loading, reload } = useAsync<CartData>((signal) => api<CartData>(`/cart?district=${encodeURIComponent(district)}&method=${method}`, { signal }), [district, method]);
  useDocumentTitle(`Your cart | ${site.seo.titleSuffix || site.name}`);

  const run = async (work: () => Promise<unknown>, message?: string) => {
    setBusy(true);
    try { await work(); reload(); void refresh(); if (message) push(message); }
    catch (err) { push(err instanceof Error ? err.message : "That did not work.", "error"); }
    finally { setBusy(false); }
  };
  const changeDistrict = (value: string) => { setDistrict(value); localStorage.setItem("voltra:district", value); };

  if (loading && !data) return <div className="wrap py-16"><Loading rows={5} /></div>;

  const empty = !data || data.items.length === 0;
  return (
    <div className="wrap py-8">
      <div className="mb-6 border-b border-[var(--line)] pb-4">
        <p className="mono text-[var(--brand)]">Basket</p>
        <h1 className="display mt-1 text-3xl sm:text-4xl">{empty ? "Your cart is empty" : `${data.items.length} ${data.items.length === 1 ? "item" : "items"} saved here`}</h1>
      </div>

      <ErrorNote error={error} />

      {empty ? (
        <Empty title="Nothing in the cart yet" body="Phones, laptops, gadgets and accessories are all one tap away."
          icon={<ShoppingBag size={22} className="text-[var(--muted)]" />}
          action={<Link to="/shop" className="btn btn-primary">Start shopping <ArrowRight size={15} /></Link>} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
          <div className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4 sm:p-5">
            {data.items.map((line) => (
              <CartLineItem key={line.variantId} line={line} busy={busy}
                onQuantity={(quantity) => void run(() => api(`/cart/items/${line.variantId}`, { method: "PATCH", body: { quantity } }))}
                onRemove={() => void run(() => del(`/cart/items/${line.variantId}`), "Removed from the cart")} />
            ))}
            <div className="mt-3 flex justify-between border-t border-[var(--line)] pt-3">
              <Link to="/shop" className="link text-sm">Continue shopping</Link>
              <button type="button" className="text-xs font-semibold text-[var(--muted)] hover:text-[var(--danger)]" onClick={() => void run(() => post("/cart/clear"), "Cart cleared")}>Empty the cart</button>
            </div>
          </div>

          <div className="space-y-3">
            <div className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4 sm:p-5">
              <h2 className="display text-lg">Order summary</h2>
              <dl className="mt-3 space-y-1.5 text-sm">
                <div className="flex justify-between"><dt className="text-[var(--muted)]">Subtotal</dt><dd className="tabular-nums">{money(data.subtotal, shop.currency.symbol, shop.currency.decimals)}</dd></div>
                {data.discount ? <div className="flex justify-between text-[var(--ok)]"><dt>Coupon {data.coupon?.code}</dt><dd className="tabular-nums">−{money(data.discount, shop.currency.symbol, shop.currency.decimals)}</dd></div> : null}
                {data.tax ? <div className="flex justify-between"><dt className="text-[var(--muted)]">{data.taxConfig.label} ({data.taxConfig.percent}%)</dt><dd className="tabular-nums">{money(data.tax, shop.currency.symbol, shop.currency.decimals)}</dd></div> : null}
                <div className="flex justify-between"><dt className="text-[var(--muted)]">Delivery {method === "pickup" ? "(pickup)" : zoneLabel(data)}</dt><dd className="tabular-nums">{data.deliveryFee ? money(data.deliveryFee, shop.currency.symbol, shop.currency.decimals) : "Free"}</dd></div>
              </dl>
              <div className="mt-3 flex items-center justify-between border-t border-[var(--ink)] pt-3">
                <span className="text-sm font-semibold">Total</span>
                <Price minor={data.total} symbol={shop.currency.symbol} decimals={shop.currency.decimals} className="text-lg" />
              </div>
              <Link to="/checkout" className="btn btn-primary btn-lg mt-4 w-full">Go to checkout <ArrowRight size={16} /></Link>
              <p className="mt-2 text-center text-[0.7rem] text-[var(--muted)]">You can review everything once more before paying.</p>
            </div>

            <div className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4">
              <p className="mono mb-2 text-[var(--muted)]">Deliver to</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <select value={district} onChange={(e) => changeDistrict(e.target.value)} aria-label="Delivery district" className="select">
                  <option value="">Choose a district</option>
                  {DISTRICTS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
                <div className="flex rounded-[calc(var(--radius)*0.6)] border border-[var(--line-strong)] p-0.5">
                  <button type="button" onClick={() => setMethod("courier")} className={`flex-1 rounded-[calc(var(--radius)*0.5)] px-2 py-1.5 text-xs font-semibold ${method === "courier" ? "bg-[var(--ink)] text-[var(--canvas)]" : ""}`}><Truck size={13} className="mr-1 inline" />Courier</button>
                  <button type="button" disabled={!data.pickup.enabled} onClick={() => setMethod("pickup")} className={`flex-1 rounded-[calc(var(--radius)*0.5)] px-2 py-1.5 text-xs font-semibold disabled:opacity-40 ${method === "pickup" ? "bg-[var(--ink)] text-[var(--canvas)]" : ""}`}>Pickup</button>
                </div>
              </div>
              {method === "pickup" ? <p className="field-hint">{data.pickup.location} · {data.pickup.hours}. {data.pickup.instructions}</p> : <p className="field-hint">The delivery fee is charged once, for the whole parcel.</p>}
            </div>

            <form className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4" onSubmit={(e) => { e.preventDefault(); void run(async () => { await post("/cart/coupon", { code: coupon }); setCoupon(""); }, "Coupon applied"); }}>
              <label htmlFor="coupon" className="mono mb-2 block text-[var(--muted)]">Coupon</label>
              <div className="flex gap-2">
                <input id="coupon" value={coupon} onChange={(e) => setCoupon(e.target.value.toUpperCase())} placeholder="SAVE10" className="input" />
                <Button type="submit" variant="ghost" disabled={!coupon.trim() || busy}>Apply</Button>
              </div>
              {data.couponError ? <p className="field-error">{data.couponError}</p> : data.coupon ? (
                <p className="mt-2 flex items-center justify-between text-xs text-[var(--ok)]"><span className="inline-flex items-center gap-1"><Tag size={12} />{data.coupon.code} applied</span>
                  <button type="button" className="text-[var(--muted)] hover:text-[var(--danger)]" onClick={() => void run(() => del("/cart/coupon"), "Coupon removed")}>Remove</button></p>
              ) : <p className="field-hint">One code per order. The shop checks it again when you pay.</p>}
            </form>

            {data.issues.length ? <Alert tone="warn" title="Check these before ordering">{data.issues.map((issue) => <p key={issue}>{issue}</p>)}</Alert> : null}
            {data.advance > 0 ? <Alert tone="info" title="Advance payment needed">This payment method needs {money(data.advance, shop.currency.symbol, shop.currency.decimals)} paid up front. You can enter the transaction ID at checkout.</Alert> : null}
          </div>
        </div>
      )}
    </div>
  );

  function zoneLabel(cart: CartData): string {
    if (!cart.zone) return "(choose a district)";
    return `${cart.zone.name} · ${cart.zone.minDays}–${cart.zone.maxDays} days`;
  }
}
