import { Link } from "react-router";
import { Heart, ImageOff } from "lucide-react";
import { money } from "../lib/format";
import type { ProductCardData } from "../lib/types";
import { useWishlist } from "../lib/wishlist";
import { ConditionTag, Price, Stars, cx } from "./ui";

export function ProductThumb({ src, alt, className }: { src: string | null; alt: string; className?: string }) {
  if (!src) return <div className={cx("grid place-items-center bg-[var(--soft)] text-[var(--muted)]", className)}><ImageOff size={22} aria-hidden /><span className="sr-only">No photo yet</span></div>;
  return <img src={src} alt={alt} loading="lazy" decoding="async" className={cx("bg-[var(--soft)] object-cover", className)} />;
}

export function ProductCard({ product, compact }: { product: ProductCardData; compact?: boolean }) {
  const wishlist = useWishlist();
  const saved = wishlist.has(product.id);
  const out = product.stock <= 0;
  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-[var(--radius)] border border-[var(--line)] bg-white transition-shadow hover:shadow-[0_18px_40px_-28px_rgba(13,16,20,0.45)]">
      <Link to={`/products/${product.slug}`} className="relative block overflow-hidden" aria-label={product.name}>
        <div className={cx("relative", compact ? "aspect-square" : "aspect-[4/5]")}>
          <ProductThumb src={product.image} alt={product.name} className="size-full transition-transform duration-500 group-hover:scale-[1.03]" />
          <div className="absolute left-2.5 top-2.5 flex flex-col items-start gap-1.5">
            <ConditionTag condition={product.condition} grade={product.grade} />
            {product.compareAt ? <span className="chip chip-brand">On offer</span> : product.badge ? <span className="chip">{product.badge}</span> : null}
          </div>
          {out ? <div className="absolute inset-0 grid place-items-center bg-[color-mix(in_srgb,var(--canvas)_72%,transparent)]"><span className="mono rounded-full bg-[var(--ink)] px-3 py-1 text-[var(--canvas)]">Sold out</span></div> : null}
        </div>
      </Link>
      <button type="button" onClick={() => void wishlist.toggle(product.id, product.name, product.slug)} aria-pressed={saved} aria-label={saved ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
        className={cx("absolute right-2.5 top-2.5 grid size-8 place-items-center rounded-full border text-[var(--ink)] backdrop-blur", saved ? "border-transparent bg-[var(--accent)]" : "border-[var(--line)] bg-white/90 hover:border-[var(--ink)]")}>
        <Heart size={14} className={saved ? "fill-[var(--ink)]" : ""} />
      </button>
      <div className="flex flex-1 flex-col gap-2 p-3.5">
        <p className="mono text-[var(--muted)]">{product.brand ?? product.category.name}</p>
        <h3 className="text-[0.94rem] font-semibold leading-snug">
          <Link to={`/products/${product.slug}`} className="hover:text-[var(--brand)]">{product.name}</Link>
        </h3>
        {!compact && product.summary ? <p className="line-clamp-2 text-xs text-[var(--muted)]">{product.summary}</p> : null}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
          <div>
            <Price minor={product.price} compareAt={product.compareAt} />
            {product.highPrice > product.price ? <p className="text-[0.7rem] text-[var(--muted)]">up to {money(product.highPrice)}</p> : null}
          </div>
          {product.rating.count ? <Stars value={product.rating.average} count={product.rating.count} /> : null}
        </div>
        {product.condition === "used" && product.batteryHealth ? <p className="text-[0.7rem] text-[var(--muted)]">Battery health {product.batteryHealth}%</p> : null}
        {!out && product.stock <= 3 ? <p className="text-[0.7rem] font-semibold text-[var(--warn)]">Only {product.stock} left</p> : null}
      </div>
    </article>
  );
}

export function ProductGrid({ products }: { products: ProductCardData[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
      {products.map((product) => <ProductCard key={product.id} product={product} />)}
    </div>
  );
}
