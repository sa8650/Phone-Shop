import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Check, GitCompareArrows, X } from "lucide-react";
import { get } from "../lib/api";
import { useAsync, useDocumentTitle } from "../lib/hooks";
import { useSession } from "../lib/session";
import { money } from "../lib/format";
import { Button, Empty, ErrorNote, Loading, Pill } from "../components/ui";

const KEY = "voltra:compare";
const MAX = 4;

interface Compared {
  id: string; slug: string; name: string; image: string | null; price: number | null; condition: string;
  category: string | null; brand: string | null; rating: number | null; stock: number | null;
  values: Record<string, string>;
}
interface CompareData { products: Compared[]; specs: { key: string; label: string; unit: string }[] }

function readList(): string[] {
  try { const raw = localStorage.getItem(KEY); const parsed = raw ? (JSON.parse(raw) as unknown) : []; return Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === "string").slice(0, MAX) : []; } catch { return []; }
}
function writeList(slugs: string[]): void { try { localStorage.setItem(KEY, JSON.stringify(slugs.slice(0, MAX))); } catch { /* storage blocked */ } }

export function ComparePage() {
  const [params, setParams] = useSearchParams();
  const { site } = useSession();
  const [slugs, setSlugs] = useState<string[]>(readList);
  useDocumentTitle(`Compare products | ${site.seo.titleSuffix || site.name}`);

  // ?add=slug or ?slugs=a,b,c comes from product pages and other links.
  useEffect(() => {
    const add = params.get("add");
    const explicit = params.get("slugs");
    if (!add && !explicit) return;
    const next = add
      ? (slugs.includes(add) ? slugs : [...slugs, add].slice(0, MAX))
      : explicit!.split(",").map((s) => s.trim()).filter(Boolean).slice(0, MAX);
    setSlugs(next); writeList(next); setParams({}, { replace: true });
  }, [params, slugs, setParams]);

  const key = slugs.join(",");
  const { data, error, loading } = useAsync<CompareData>(
    (signal) => (key ? get(`/compare?slugs=${encodeURIComponent(key)}`, signal) : Promise.resolve({ products: [], specs: [] })), [key]);

  const products = data?.products ?? [];
  const specs = data?.specs ?? [];
  const rows = useMemo(() => {
    const common: { label: string; values: (string | null)[] }[] = [
      { label: "Price", values: products.map((p) => (p.price === null ? null : money(p.price))) },
      { label: "Condition", values: products.map((p) => p.condition) },
      { label: "Brand", values: products.map((p) => p.brand) },
      { label: "Rating", values: products.map((p) => (p.rating ? `${p.rating.toFixed(1)} / 5` : null)) },
      { label: "Availability", values: products.map((p) => (p.stock === 0 ? "Out of stock" : p.stock === null ? null : `${p.stock} in stock`)) },
    ];
    return [...common, ...specs.map((spec) => ({ label: spec.unit ? `${spec.label} (${spec.unit})` : spec.label, values: products.map((p) => p.values[spec.key] ?? null) }))];
  }, [products, specs]);

  const remove = (slug: string) => { const next = slugs.filter((s) => s !== slug); setSlugs(next); writeList(next); };
  const clear = () => { setSlugs([]); writeList([]); };

  return (
    <div className="wrap py-10">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--line)] pb-4">
        <div>
          <p className="mono text-[var(--brand)]">Side by side</p>
          <h1 className="display mt-1 text-4xl">Compare</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">Up to {MAX} devices side by side. Rows where the answers differ are shaded, so you can scan them.</p>
        </div>
        <div className="flex gap-2">
          {slugs.length ? <Button variant="ghost" size="sm" onClick={clear}>Clear all</Button> : null}
          <Link to="/shop" className="btn btn-ink btn-sm">Add another</Link>
        </div>
      </div>

      <div className="mt-6">
        <ErrorNote error={error} />
        {loading && !data ? <Loading rows={5} /> : !products.length ? (
          <Empty icon={<GitCompareArrows size={22} />} title="Nothing to compare yet" body="Open any product and choose Compare, or pick up to four items from your wishlist." action={<Link to="/shop" className="btn btn-primary">Find something</Link>} />
        ) : (
          <div className="overflow-x-auto">
            <table className="table min-w-[640px]">
              <thead>
                <tr>
                  <th className="w-40 bg-[var(--card)]">Product</th>
                  {products.map((product) => (
                    <th key={product.id} className="min-w-[180px] align-top">
                      <div className="relative">
                        <button type="button" className="absolute right-0 top-0 rounded p-1 text-[var(--muted)] hover:text-[var(--danger)]" aria-label={`Remove ${product.name}`} onClick={() => remove(product.slug)}><X size={14} /></button>
                        <Link to={`/products/${product.slug}`}>
                          {product.image ? <img src={product.image} alt="" className="mb-2 aspect-square w-full rounded object-cover" /> : null}
                          <span className="block pr-4 text-sm font-semibold">{product.name}</span>
                        </Link>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const values = row.values.map((value) => value ?? "—");
                  const differs = new Set(values).size > 1;
                  return (
                    <tr key={row.label}>
                      <th scope="row" className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">{row.label}</th>
                      {values.map((value, index) => (
                        <td key={index} className={differs ? "bg-[color-mix(in_srgb,var(--brand)_6%,transparent)] text-sm font-medium" : "text-sm"}>
                          {differs && value !== "—" ? <Check size={12} className="mr-1 inline text-[var(--brand)]" /> : null}{value}
                        </td>
                      ))}
                    </tr>
                  );
                })}
                <tr>
                  <th scope="row" />
                  {products.map((product) => (
                    <td key={product.id}>
                      <div className="flex flex-col gap-1.5">
                        <Link to={`/products/${product.slug}`} className="btn btn-primary btn-sm">View details</Link>
                        <div className="flex justify-center gap-1 text-[0.65rem]"><Pill value={product.condition} /><Pill value={product.stock === 0 ? "out_of_stock" : "in_stock"} /></div>
                      </div>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
            <p className="mt-3 text-xs text-[var(--muted)]">Shaded cells are where the devices differ. Specs are the same ones written on each product page.</p>
          </div>
        )}
      </div>
    </div>
  );
}
