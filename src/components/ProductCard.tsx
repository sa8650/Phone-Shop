import { Link } from "react-router";
import { Heart, ImageOff } from "lucide-react";
import { money } from "../lib/format";
import type { ProductCardData } from "../lib/types";
import { useWishlist } from "../lib/wishlist";
import { ConditionTag, Price, Stars, cx } from "./ui";

/** Electronics photos look better whole than cropped, so every product image is contained. */
export function ProductThumb({ src, alt, className, sizes }: { src: string | null; alt: string; className?: string; sizes?: string }) {
  if (!src) return <div className={cx("grid place-items-center bg-[var(--soft)] text-[var(--muted)]", className)}><ImageOff size={20} aria-hidden /><span className="sr-only">No photo yet</span></div>;
  return <img src={src} alt={alt} loading="lazy" decoding="async" sizes={sizes} className={cx("bg-[var(--soft)] object-contain", className)} />;
}

/**
 * A compact card that keeps the picture secondary to the name, price and condition. Image height is
 * capped so a row of cards never turns into a wall of photos on a phone.
 */
export function ProductCard({ product, compact }: { product: ProductCardData; compact?: boolean }) {
  const wishlist = useWishlist();
  const saved = wishlist.has(product.id);
  const out = product.stock <= 0;
  return (
    <article className="group relative flex h-full min-w-0 flex-col overflow-hidden rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] transition-shadow hover:shadow-[0_18px_40px_-28px_rgba(13,16,20,0.45)]">
      <Link to={`/products/${product.slug}`} className="relative block overflow-hidden border-b border-[var(--line)]" aria-label={product.name}>
        <div className="relative grid h-28 place-items-center bg-[color-mix(in_srgb,var(--ink)_4%,var(--card))] p-2.5 sm:h-36 lg:h-40">
          <ProductThumb src={product.image} alt={product.name} sizes="(min-width: 1280px) 22vw, (min-width: 768px) 30vw, 45vw" className="size-full transition-transform duration-500 group-hover:scale-[1.04]" />
          <div className="absolute left-2 top-2 flex max-w-[calc(100%-2.5rem)] flex-col items-start gap-1">
            <ConditionTag condition={product.condition} grade={product.grade} />
            {product.compareAt ? <span className="chip chip-brand">On offer</span> : product.badge ? <span className="chip">{product.badge}</span> : null}
          </div>
          {out ? <div className="absolute inset-0 grid place-items-center bg-[color-mix(in_srgb,var(--canvas)_72%,transparent)]"><span className="mono rounded-full bg-[var(--ink)] px-3 py-1 text-[var(--canvas)]">Sold out</span></div> : null}
        </div>
      </Link>
      <button type="button" onClick={() => void wishlist.toggle(product.id, product.name, product.slug)} aria-pressed={saved} aria-label={saved ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
        className={cx("absolute right-2 top-2 grid size-9 place-items-center rounded-full border text-[var(--ink)] backdrop-blur sm:size-8", saved ? "border-transparent bg-[var(--accent)]" : "border-[var(--line)] bg-[color-mix(in_srgb,var(--card)_90%,transparent)] hover:border-[var(--ink)]")}>
        <Heart size={13} className={saved ? "fill-[var(--ink)]" : ""} />
      </button>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 p-2.5 sm:p-3.5">
        <p className="mono truncate text-[var(--muted)]">{product.brand ?? product.category.name}</p>
        <h3 className="line-clamp-2 text-[0.85rem] font-semibold leading-snug break-anywhere sm:text-[0.94rem]">
          <Link to={`/products/${product.slug}`} className="hover:text-[var(--brand)]">{product.name}</Link>
        </h3>
        {!compact && product.summary ? <p className="hidden line-clamp-2 text-xs text-[var(--muted)] sm:block">{product.summary}</p> : null}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-x-2 gap-y-1 pt-1">
          <div className="min-w-0">
            <Price minor={product.price} compareAt={product.compareAt} className="text-[0.95rem]" />
            {product.highPrice > product.price ? <p className="text-[0.68rem] text-[var(--muted)]">up to {money(product.highPrice)}</p> : null}
          </div>
          {product.rating.count ? <Stars value={product.rating.average} count={product.rating.count} size={11} /> : null}
        </div>
        {product.condition === "used" && product.batteryHealth ? <p className="hidden text-[0.68rem] text-[var(--muted)] sm:block">Battery health {product.batteryHealth}%</p> : null}
        {!out && product.stock <= 3 ? <p className="text-[0.68rem] font-semibold text-[var(--warn)]">Only {product.stock} left</p> : null}
      </div>
    </article>
  );
}

export function ProductGrid({ products }: { products: ProductCardData[] }) {
  return (
    <div className="grid grid-cols-2 items-stretch gap-2.5 sm:gap-3 md:grid-cols-3 xl:grid-cols-4">
      {products.map((product) => <ProductCard key={product.id} product={product} />)}
    </div>
  );
}
