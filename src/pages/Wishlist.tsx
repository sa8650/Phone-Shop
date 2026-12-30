import { Link } from "react-router";
import { Heart, ShoppingBag, Trash2 } from "lucide-react";
import { get } from "../lib/api";
import { useAsync, useDocumentTitle } from "../lib/hooks";
import { useSession } from "../lib/session";
import { useWishlist } from "../lib/wishlist";
import { useToast } from "../lib/toast";
import { money } from "../lib/format";
import { Empty, ErrorNote, Loading, Pill } from "../components/ui";

interface SavedRow { product_id: string; name: string; slug: string; price: number | null; stock: number | null; condition: string; image: string | null; status: string }

export function WishlistPage() {
  const { user, site } = useSession();
  const wishlist = useWishlist();
  const { push } = useToast();
  useDocumentTitle(`Your wishlist | ${site.seo.titleSuffix || site.name}`);

  const remote = useAsync<{ items: SavedRow[]; guest: boolean }>((signal) => get("/wishlist", signal), [user?.id ?? "guest"]);
  const guest = useAsync<{ products: { id: string; slug: string; name: string; image: string | null; price: number | null; condition: string; stock: number | null; brand: string | null }[] }>(
    (signal) => (wishlist.slugs.length ? get(`/compare?slugs=${encodeURIComponent(wishlist.slugs.join(","))}`, signal) : Promise.resolve({ products: [] })),
    [wishlist.slugs.join(",")]);

  const loading = user ? remote.loading : guest.loading;
  const error = user ? remote.error : guest.error;

  return (
    <div className="wrap py-10">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--line)] pb-4">
        <div>
          <p className="mono text-[var(--brand)]">Kept for later</p>
          <h1 className="display mt-1 text-4xl">Wishlist</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">{user ? "Saved to your account, so it follows you between devices." : "Saved in this browser. Sign in and it moves to your account."}</p>
        </div>
        {!user ? <Link to="/login?next=/wishlist" className="btn btn-ghost btn-sm">Sign in to sync</Link> : null}
      </div>

      <div className="mt-6">
        <ErrorNote error={error} />
        {loading ? <Loading rows={4} /> : user ? (
          remote.data?.items.length ? (
            <ul className="space-y-2">
              {remote.data.items.map((item) => (
                <li key={item.product_id} className="flex flex-wrap items-center gap-3 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-3">
                  <Link to={`/products/${item.slug}`} className="shrink-0">
                    {item.image ? <img src={item.image} alt="" className="size-20 rounded-[calc(var(--radius)*0.6)] object-cover" /> : <div className="grid size-20 place-items-center rounded-[calc(var(--radius)*0.6)] bg-[var(--soft)] text-[var(--muted)]"><ShoppingBag size={20} /></div>}
                  </Link>
                  <div className="min-w-0 flex-1">
                    <Link to={`/products/${item.slug}`} className="text-sm font-semibold hover:text-[var(--brand)]">{item.name}</Link>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5"><Pill value={item.condition} /><Pill value={item.status} /></div>
                    <p className="mt-1 text-sm">{item.price === null ? "Price on request" : money(item.price)}</p>
                    {item.stock === 0 ? <p className="text-xs text-[var(--danger)]">Out of stock</p> : null}
                  </div>
                  <div className="flex items-center gap-2">
                    <Link to={`/products/${item.slug}`} className="btn btn-primary btn-sm">View</Link>
                    <button type="button" title="Remove" aria-label={`Remove ${item.name}`} className="rounded p-2 text-[var(--muted)] hover:text-[var(--danger)]" onClick={async () => {
                      try { await wishlist.toggle(item.product_id, item.name, item.slug); remote.reload(); } catch (err) { push(err instanceof Error ? err.message : "Could not remove it.", "error"); }
                    }}><Trash2 size={16} /></button>
                  </div>
                </li>
              ))}
            </ul>
          ) : <Empty title="Your wishlist is empty" body="Tap the heart on any product to keep it here." action={<Link to="/shop" className="btn btn-primary">Browse products</Link>} />
        ) : (
          guest.data?.products.length ? (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {guest.data.products.map((product) => (
                <li key={product.id} className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-3">
                  <Link to={`/products/${product.slug}`}>
                    {product.image ? <img src={product.image} alt="" className="aspect-[4/3] w-full rounded-[calc(var(--radius)*0.6)] object-cover" /> : null}
                    <p className="mt-2 text-sm font-semibold">{product.name}</p>
                  </Link>
                  <p className="mt-1 text-sm">{product.price === null ? "Price on request" : money(product.price)}</p>
                  <div className="mt-2 flex items-center justify-between">
                    <Pill value={product.condition} />
                    <button type="button" className="text-xs text-[var(--muted)] hover:text-[var(--danger)]" onClick={async () => { await wishlist.toggle(product.id, product.name, product.slug); guest.reload(); }}>Remove</button>
                  </div>
                </li>
              ))}
            </ul>
          ) : <Empty title="Your wishlist is empty" body="Tap the heart on any product and it will be waiting here." action={<Link to="/shop" className="btn btn-primary">Browse products</Link>} />
        )}
      </div>

      {wishlist.ids.size && (user ? remote.data?.items.length ?? 0 : guest.data?.products.length ?? 0) ? (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--soft)] p-4">
          <p className="flex items-center gap-2 text-sm"><Heart size={16} className="text-[var(--brand)]" /> Compare two to four saved devices side by side.</p>
          <Link to="/compare" className="btn btn-ink btn-sm">Open compare</Link>
        </div>
      ) : null}
    </div>
  );
}
