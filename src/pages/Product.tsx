import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ArrowLeft, BatteryCharging, Box, Check, Copy, RefreshCcw, ShieldCheck, ShoppingBag, Truck, Wrench } from "lucide-react";
import { get, post } from "../lib/api";
import { useAsync, useDocumentTitle } from "../lib/hooks";
import { useSession } from "../lib/session";
import { useToast } from "../lib/toast";
import { useWishlist } from "../lib/wishlist";
import { dateOnly, money } from "../lib/format";
import type { CartData, ProductPage as ProductPageData } from "../lib/types";
import { ProductCard } from "../components/ProductCard";
import { Alert, Button, ConditionTag, Empty, ErrorNote, Loading, Price, Quantity, Stars, cx } from "../components/ui";
import { NotFound } from "../App";

export function ProductPage() {
  const { slug } = useParams();
  const { data, error, loading } = useAsync<ProductPageData>((signal) => get<ProductPageData>(`/products/${slug}`, signal), [slug]);
  const { shop, site, refresh, user } = useSession();
  const { push } = useToast();
  const wishlist = useWishlist();
  const navigate = useNavigate();
  const [variantId, setVariantId] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [image, setImage] = useState(0);
  const [busy, setBusy] = useState<"cart" | "buy" | null>(null);

  const product = data?.product;
  useDocumentTitle(product ? `${product.seoTitle || product.name} | ${site.seo.titleSuffix || site.name}` : `Product | ${site.seo.titleSuffix || site.name}`, product?.seoDescription || product?.summary);

  useEffect(() => {
    if (!product) return;
    setVariantId(product.variants.find((v) => v.stock > 0)?.id ?? product.variants[0]?.id ?? "");
    setQuantity(1);
    setImage(0);
  }, [product]);

  const variant = useMemo(() => product?.variants.find((v) => v.id === variantId) ?? product?.variants[0] ?? null, [product, variantId]);
  const groups = useMemo(() => {
    const map = new Map<string, { label: string; value: string; unit: string }[]>();
    for (const spec of product?.specs ?? []) {
      if (!spec.value) continue;
      const list = map.get(spec.group || "Details") ?? [];
      list.push({ label: spec.label, value: spec.value, unit: spec.unit });
      map.set(spec.group || "Details", list);
    }
    return [...map.entries()];
  }, [product]);

  const add = async (then?: "checkout") => {
    if (!variant) return;
    setBusy(then ? "buy" : "cart");
    try {
      const cart = await post<CartData>("/cart/items", { variantId: variant.id, quantity });
      if (cart.issues.length) push(cart.issues[0]!, "error");
      else push(`${quantity} × ${product!.name} added to your cart`);
      void refresh();
      if (then === "checkout") navigate("/checkout");
    } catch (err) { push(err instanceof Error ? err.message : "That could not be added.", "error"); }
    finally { setBusy(null); }
  };

  if (loading && !data) return <div className="wrap py-16"><Loading rows={6} /></div>;
  if (error) return <div className="wrap py-16"><ErrorNote error={error} /><Link to="/shop" className="btn btn-ghost mt-4"><ArrowLeft size={15} /> Back to the shop</Link></div>;
  if (!data || !product) return <NotFound />;

  const saved = wishlist.has(product.id);
  const out = (variant?.stock ?? 0) <= 0;
  const warranty = product.condition === "new" ? `${shop.afterSales.newWarrantyMonths} month warranty` : product.warrantyText || `${shop.afterSales.usedWarrantyDays} day shop warranty`;

  return (
    <div className="wrap py-6">
      <nav className="mb-5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--muted)]" aria-label="Breadcrumb">
        <Link to="/" className="hover:text-[var(--ink)]">Home</Link><span>/</span>
        <Link to={`/${product.category.slug}`} className="hover:text-[var(--ink)]">{product.category.name}</Link><span>/</span>
        <span className="text-[var(--ink)]">{product.name}</span>
      </nav>

      <div className="grid gap-8 lg:grid-cols-[1.05fr_0.95fr] lg:gap-12">
        <div>
          <div className="relative overflow-hidden rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)]">
            <div className="absolute left-3 top-3 z-10 flex flex-col gap-1.5">
              <ConditionTag condition={product.condition} grade={product.grade} />
              {product.badge ? <span className="chip">{product.badge}</span> : null}
            </div>
            {product.images.length ? (
              <img src={product.images[image]?.url} alt={product.images[image]?.alt ?? product.name}
                className="mx-auto aspect-[4/3] max-h-[18rem] w-full object-contain p-3 sm:max-h-[24rem] sm:p-6 lg:max-h-[26rem]" />
            ) : (
              <div className="grid aspect-[4/3] max-h-[18rem] place-items-center text-sm text-[var(--muted)] sm:max-h-[24rem]">No photo yet</div>
            )}
          </div>
          {product.images.length > 1 ? (
            <div className="mt-2 flex gap-2 overflow-x-auto no-scrollbar">
              {product.images.map((photo, index) => (
                <button type="button" key={photo.id} onClick={() => setImage(index)} aria-label={`Photo ${index + 1}`} aria-current={image === index}
                  className={cx("size-14 shrink-0 overflow-hidden rounded-[calc(var(--radius)*0.45)] border bg-[var(--card)] p-1 sm:size-16", image === index ? "border-[var(--ink)]" : "border-[var(--line)]")}>
                  <img src={photo.url} alt="" className="size-full object-contain" />
                </button>
              ))}
            </div>
          ) : null}

          <section className="mt-6">
            <h2 className="mono mb-2 text-[var(--muted)]">Specifications</h2>
            <div className="divide-y divide-[var(--line)] rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)]">
              {groups.map(([group, specs]) => (
                <div key={group} className="p-4">
                  <p className="text-sm font-semibold">{group}</p>
                  <dl className="mt-2 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
                    {specs.map((spec) => (
                      <div key={spec.label} className="flex justify-between gap-3 border-b border-dashed border-[var(--line)] py-1 last:border-0">
                        <dt className="text-[var(--muted)]">{spec.label}</dt>
                        <dd className="text-right font-medium">{spec.value}{spec.unit ? ` ${spec.unit}` : ""}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
              {!groups.length ? <p className="p-4 text-sm text-[var(--muted)]">The shop has not added detailed specifications for this item yet. Ask us and we will send them.</p> : null}
            </div>
          </section>
        </div>

        <div>
          <p className="mono text-[var(--brand)]">{product.brand?.name ?? product.category.name} · SKU {variant?.sku ?? "—"}</p>
          <h1 className="display mt-2 text-3xl sm:text-[2.6rem]">{product.name}</h1>
          {product.summary ? <p className="mt-2 text-[var(--muted)]">{product.summary}</p> : null}
          <div className="mt-3 flex flex-wrap items-center gap-3">
            {product.rating.count ? <Stars value={product.rating.average} count={product.rating.count} /> : <span className="text-xs text-[var(--muted)]">No reviews yet</span>}
            <span className="text-xs text-[var(--muted)]">{product.soldCount} sold</span>
            <span className={cx("text-xs font-semibold", out ? "text-[var(--danger)]" : "text-[var(--ok)]")}>{out ? "Out of stock" : product.stock <= 3 ? `Only ${product.stock} left` : "In stock"}</span>
          </div>

          <div className="mt-5 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <Price minor={variant?.price ?? product.price} compareAt={variant?.compareAt ?? product.compareAt} symbol={shop.currency.symbol} decimals={shop.currency.decimals} className="text-2xl" />
              {variant?.onSale && variant.saleEndsAt ? <span className="chip chip-brand">Offer ends {dateOnly(variant.saleEndsAt)}</span> : null}
            </div>
            {shop.tax.enabled ? <p className="mt-1 text-xs text-[var(--muted)]">{shop.tax.label} {shop.tax.percent}% {shop.tax.included ? "included" : "added at checkout"}.</p> : null}

            {product.variants.length > 1 ? (
              <div className="mt-4">
                <p className="field-label">Configuration</p>
                <div className="flex flex-wrap gap-2">
                  {product.variants.map((option) => (
                    <button key={option.id} type="button" onClick={() => { setVariantId(option.id); setQuantity(1); }} disabled={option.stock <= 0}
                      className={cx("rounded-[calc(var(--radius)*0.55)] border px-3 py-2 text-left text-sm", variant?.id === option.id ? "border-[var(--ink)] bg-[var(--soft)]" : "border-[var(--line-strong)] bg-[var(--card)] hover:border-[var(--ink)]", option.stock <= 0 && "opacity-50")}>
                      <span className="block font-semibold">{option.name}</span>
                      <span className="block text-xs text-[var(--muted)]">{option.stock > 0 ? money(option.price, shop.currency.symbol) : "Sold out"}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Quantity value={quantity} max={Math.max(1, variant?.stock ?? 1)} onChange={setQuantity} />
              <Button size="lg" className="flex-1" disabled={out} loading={busy === "cart"} onClick={() => void add()}>
                <ShoppingBag size={16} /> {out ? "Sold out" : "Add to cart"}
              </Button>
              <Button size="lg" variant="ink" disabled={out} loading={busy === "buy"} onClick={() => void add("checkout")}>Buy now</Button>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-4 text-xs">
              <button type="button" onClick={() => void wishlist.toggle(product.id, product.name, product.slug)} className="inline-flex items-center gap-1.5 font-semibold hover:text-[var(--brand)]">
                {saved ? <Check size={14} /> : null}{saved ? "Saved to wishlist" : "Save for later"}
              </button>
              <Link to={`/compare?add=${product.slug}`} className="inline-flex items-center gap-1.5 font-semibold hover:text-[var(--brand)]"><Copy size={13} /> Compare</Link>
              {shop.payments.codEnabled ? <span className="text-[var(--muted)]">Pay the courier when the parcel arrives</span> : null}
            </div>
          </div>

          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <div className="flex items-start gap-2 rounded-[calc(var(--radius)*0.7)] border border-[var(--line)] bg-[var(--card)] p-3"><ShieldCheck size={16} className="mt-0.5 text-[var(--brand)]" /><div><p className="text-xs font-semibold">{warranty}</p><p className="text-[0.7rem] text-[var(--muted)]">Claims are handled by this shop, not a call centre.</p></div></div>
            <div className="flex items-start gap-2 rounded-[calc(var(--radius)*0.7)] border border-[var(--line)] bg-[var(--card)] p-3"><Truck size={16} className="mt-0.5 text-[var(--brand)]" /><div><p className="text-xs font-semibold">Delivery {shop.delivery.estimate.minDays}–{shop.delivery.estimate.maxDays} days</p><p className="text-[0.7rem] text-[var(--muted)]">Fee shown at checkout for your district.</p></div></div>
            <div className="flex items-start gap-2 rounded-[calc(var(--radius)*0.7)] border border-[var(--line)] bg-[var(--card)] p-3"><RefreshCcw size={16} className="mt-0.5 text-[var(--brand)]" /><div><p className="text-xs font-semibold">{shop.afterSales.returnWindowDays}-day returns</p><p className="text-[0.7rem] text-[var(--muted)]">Unused, with the box and accessories.</p></div></div>
            <div className="flex items-start gap-2 rounded-[calc(var(--radius)*0.7)] border border-[var(--line)] bg-[var(--card)] p-3"><Box size={16} className="mt-0.5 text-[var(--brand)]" /><div><p className="text-xs font-semibold">{product.accessoriesIncluded || (product.hasOriginalBox ? "Original box included" : "Box contents")}</p><p className="text-[0.7rem] text-[var(--muted)]">{product.hasOriginalBox ? "The original packing comes with it." : "Ask us for the exact box contents."}</p></div></div>
          </div>

          {product.condition === "used" ? (
            <section className="mt-4 rounded-[var(--radius)] border border-[var(--ink)] bg-[var(--ink)] p-4 text-[var(--canvas)]">
              <p className="mono text-[var(--accent)]">Pre-owned · Grade {product.grade?.toUpperCase() || "B"}</p>
              <p className="mt-1 text-sm text-[var(--canvas)]/75">This is a used device. It is not new, and it is priced as used.</p>
              <dl className="mt-3 space-y-2 text-sm">
                {product.batteryHealth ? <div className="flex items-start gap-2"><BatteryCharging size={15} className="mt-0.5 text-[var(--accent)]" /><div><dt className="font-semibold">Battery health {product.batteryHealth}%</dt><dd className="text-xs text-[var(--canvas)]/65">Measured in the shop before listing.</dd></div></div> : null}
                <div className="flex items-start gap-2"><Wrench size={15} className="mt-0.5 text-[var(--accent)]" /><div><dt className="font-semibold">{product.repairHistory ? "Repair history" : "No repairs by us"}</dt><dd className="text-xs text-[var(--canvas)]/65">{product.repairHistory || "Nothing has been replaced since we took it in."}</dd></div></div>
                <div className="flex items-start gap-2"><Box size={15} className="mt-0.5 text-[var(--accent)]" /><div><dt className="font-semibold">Condition notes</dt><dd className="text-xs text-[var(--canvas)]/65">{product.conditionNotes || "No cosmetic notes were recorded."}</dd></div></div>
              </dl>
            </section>
          ) : null}

          {product.description ? (
            <section className="mt-6">
              <h2 className="mono mb-2 text-[var(--muted)]">About this product</h2>
              <div className="prose-shop max-w-none whitespace-pre-line text-sm">{product.description}</div>
            </section>
          ) : null}
        </div>
      </div>

      <section className="mt-12 border-t border-[var(--line)] pt-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="display text-2xl">Reviews from verified buyers</h2>
          {user ? <Link to="/account/reviews" className="text-sm font-semibold hover:text-[var(--brand)]">Review an item you received</Link> : null}
        </div>
        {data.reviews.length ? (
          <div className="mt-4 grid gap-4 lg:grid-cols-[240px_1fr]">
            <div className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4">
              <p className="display text-4xl">{product.rating.average.toFixed(1)}</p>
              <Stars value={product.rating.average} count={product.rating.count} />
              <ul className="mt-3 space-y-1.5 text-xs">
                {[5, 4, 3, 2, 1].map((star) => {
                  const count = product.rating.distribution[String(star)] ?? 0;
                  const width = product.rating.count ? (count / product.rating.count) * 100 : 0;
                  return (
                    <li key={star} className="flex items-center gap-2">
                      <span className="w-3 tabular-nums">{star}</span>
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--soft)]"><span className="block h-full bg-[var(--ink)]" style={{ width: `${width}%` }} /></span>
                      <span className="w-5 text-right tabular-nums text-[var(--muted)]">{count}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {data.reviews.map((review) => (
                <figure key={review.id} className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4">
                  <div className="flex items-center justify-between"><Stars value={review.rating} /><span className="text-xs text-[var(--muted)]">{dateOnly(review.created_at)}</span></div>
                  {review.title ? <p className="mt-2 text-sm font-semibold">{review.title}</p> : null}
                  <blockquote className="mt-1 text-sm leading-relaxed">{review.body}</blockquote>
                  {review.images.length ? <div className="mt-2 flex gap-1.5">{review.images.map((src) => <img key={src} src={src} alt="" className="size-14 rounded object-cover" />)}</div> : null}
                  <figcaption className="mt-3 text-xs text-[var(--muted)]"><span className="font-semibold text-[var(--ink)]">{review.author}</span> · verified buyer</figcaption>
                </figure>
              ))}
            </div>
          </div>
        ) : (
          <div className="mt-4"><Empty title="No published reviews yet" body="Only a delivered order can be reviewed, and every review is read by our team before it appears." /></div>
        )}
      </section>

      {product.related.length ? (
        <section className="mt-12">
          <h2 className="display mb-4 text-2xl">Others in {product.category.name}</h2>
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-3 lg:grid-cols-4">
            {product.related.slice(0, 4).map((related) => <ProductCard key={related.id} product={related} compact />)}
          </div>
        </section>
      ) : null}

      <div className="mt-10">
        <Link to={`/${product.category.slug}`} className="inline-flex items-center gap-1.5 text-sm font-semibold hover:text-[var(--brand)]"><ArrowLeft size={15} /> All {product.category.name.toLowerCase()}</Link>
      </div>
      {!user ? <div className="mt-4"><Alert tone="info">You can order as a guest. An account makes tracking, returns and reviews easier.</Alert></div> : null}
    </div>
  );
}
