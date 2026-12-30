import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { del, get, post } from "./api";
import { useSession } from "./session";
import { useToast } from "./toast";

const KEY = "voltra:wishlist";
interface SavedItem { id: string; slug: string }
interface WishlistValue {
  ids: Set<string>; slugs: string[];
  toggle: (productId: string, name?: string, slug?: string) => Promise<void>;
  has: (productId: string) => boolean;
}
const WishlistContext = createContext<WishlistValue | null>(null);

const readGuest = (): SavedItem[] => {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.map((entry) => (typeof entry === "string" ? { id: entry, slug: "" } : entry as SavedItem)).filter((entry) => entry.id);
  } catch { return []; }
};
const writeGuest = (items: SavedItem[]): void => {
  try { localStorage.setItem(KEY, JSON.stringify(items)); } catch { /* blocked storage */ }
};

export function WishlistProvider({ children }: { children: ReactNode }) {
  const { user, refresh } = useSession();
  const { push } = useToast();
  const [saved, setSaved] = useState<SavedItem[]>(readGuest);
  const ids = useMemo(() => new Set(saved.map((item) => item.id)), [saved]);

  const userId = user?.id ?? "";

  // Keyed by the account id, never the session object: refreshing the session makes a new object,
  // and depending on that would re-run this effect forever.
  useEffect(() => {
    if (!userId) { setSaved(readGuest()); return; }
    let cancelled = false;
    (async () => {
      const guest = readGuest();
      if (guest.length) {
        await post("/wishlist/merge", { productIds: guest.map((item) => item.id) }).catch(() => undefined);
        writeGuest([]);
      }
      const remote = await get<{ items: { product_id: string; slug: string }[] }>("/wishlist").catch(() => ({ items: [] }));
      if (cancelled) return;
      setSaved(remote.items.map((item) => ({ id: item.product_id, slug: item.slug })));
      if (guest.length) void refresh();
    })();
    return () => { cancelled = true; };
  }, [userId, refresh]);

  const toggle = useCallback(async (productId: string, name?: string, productSlug?: string) => {
    const isSaved = ids.has(productId);
    const previous = saved;
    setSaved((current) => (isSaved ? current.filter((item) => item.id !== productId) : [...current, { id: productId, slug: productSlug ?? "" }]));
    try {
      if (user) {
        if (isSaved) await del(`/wishlist/${productId}`); else await post("/wishlist", { productId });
        void refresh();
      } else {
        writeGuest(isSaved ? previous.filter((item) => item.id !== productId) : [...previous, { id: productId, slug: productSlug ?? "" }]);
      }
      push(isSaved ? `Removed${name ? ` ${name}` : ""} from your wishlist` : `Saved${name ? ` ${name}` : ""} for later`);
    } catch (err) {
      setSaved(previous);
      push(err instanceof Error ? err.message : "The wishlist could not be changed.", "error");
    }
  }, [ids, saved, user, push, refresh]);

  const value = useMemo<WishlistValue>(() => ({
    ids, slugs: saved.map((item) => item.slug).filter(Boolean), toggle, has: (id: string) => ids.has(id),
  }), [ids, saved, toggle]);
  return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>;
}

export function useWishlist(): WishlistValue {
  const value = useContext(WishlistContext);
  if (!value) throw new Error("useWishlist must be used inside WishlistProvider");
  return value;
}
