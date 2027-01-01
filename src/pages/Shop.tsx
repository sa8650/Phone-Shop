import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { SlidersHorizontal, X } from "lucide-react";
import { get } from "../lib/api";
import { useAsync, useDocumentTitle, useScrollLock } from "../lib/hooks";
import { useSession } from "../lib/session";
import type { ProductCardData, SpecFilter } from "../lib/types";
import { ProductGrid } from "../components/ProductCard";
import { BannerStrip, type PublicBanner } from "../components/BannerStrip";
import { Button, Empty, ErrorNote, Loading, Pagination, Select, cx } from "../components/ui";
import { CATEGORY_PATHS, SORT_OPTIONS } from "../lib/nav";

interface Facets {
  brands: { slug: string; name: string; n: number }[];
  price: { min: number; max: number };
  conditions: Record<string, number>;
  categories: { slug: string; name: string; n: number }[];
}
interface Listed {
  items: ProductCardData[]; total: number; page: number; pageSize: number; pages: number;
  facets: Facets; category: { slug: string; name: string; description: string; blurb: string } | null; specFilters: SpecFilter[]; categoryBanner?: PublicBanner | null;
}

export function ShopPage({ search: isSearch }: { search?: boolean }) {
  const location = useLocation();
  const [query, setQuery] = useSearchParams();
  const { shop, site } = useSession();
  const [filtersOpen, setFiltersOpen] = useState(false);
  useScrollLock(filtersOpen);

  const categorySlug = useMemo(() => {
    if (isSearch) return query.get("category") ?? "";
    // Derive the category from the URL pathname so /smartphones, /laptops, etc. work correctly
    const pathname = location.pathname.replace(/^\/|\/$/g, "");
    if (pathname && pathname in CATEGORY_PATHS) return pathname;
    return query.get("category") ?? "";
  }, [location.pathname, query, isSearch]);

  const path = useMemo(() => {
    const params = new URLSearchParams(query);
    if (categorySlug && !params.has("category")) params.set("category", categorySlug);
    return `/products?${params.toString()}`;
  }, [query, categorySlug]);
  // Scroll to top when the category changes so the user sees the new results
  const prevCategory = useRef(categorySlug);
  useEffect(() => {
    if (prevCategory.current !== categorySlug) {
      prevCategory.current = categorySlug;
      window.scrollTo({ top: 0 });
    }
  }, [categorySlug]);
  const { data, error, loading } = useAsync<Listed>((signal) => get<Listed>(path, signal), [path]);
  const title = isSearch ? (query.get("q") ? `Results for “${query.get("q")}”` : "Search") : data?.category?.name ?? "All products";
  useDocumentTitle(`${title} | ${site.name}`, data?.category?.description ?? undefined);

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(query);
    if (value === null || value === "") next.delete(key); else next.set(key, value);
    if (key !== "page") next.delete("page");
    if (key !== "category" && isSearch) next.delete("category");
    setQuery(next, { replace: true });
  };
  const toggleBrand = (slugValue: string) => {
    const current = new Set((query.get("brand") ?? "").split(",").filter(Boolean));
    if (current.has(slugValue)) current.delete(slugValue); else current.add(slugValue);
    setParam("brand", [...current].join(",") || null);
  };
  const specValue = (key: string) => query.get(`spec_${key}`) ?? "";
  const activeCount = ["brand", "condition", "inStock", "onSale", "minPrice", "maxPrice"].filter((k) => query.get(k)).length
    + [...query.keys()].filter((k) => k.startsWith("spec_")).length;

  const filters = (
    <div className="space-y-6">
      <div className="flex items-center justify-between lg:hidden">
        <p className="display text-lg">Filters</p>
        <button onClick={() => setFiltersOpen(false)} aria-label="Close filters" className="p-1"><X size={18} /></button>
      </div>
      <fieldset>
        <legend className="mono mb-2 text-[var(--muted)]">Category</legend>
        <ul className="space-y-1.5 text-sm">
          <li><Link to={isSearch ? `/search?${query.toString()}` : "/shop"} onClick={() => setFiltersOpen(false)} className={cx(!categorySlug ? "font-semibold" : "link-quiet")}>Every category</Link></li>
          {(data?.facets.categories ?? []).map((category) => (
            <li key={category.slug}>
              <Link to={(CATEGORY_PATHS[category.slug] ?? "/shop") + (isSearch && query.get("q") ? `?q=${encodeURIComponent(query.get("q")!)}` : "")} onClick={() => setFiltersOpen(false)}
                className={cx(categorySlug === category.slug ? "font-semibold" : "link-quiet")}>
                {category.name} <span className="text-xs text-[var(--muted)]">({category.n})</span>
              </Link>
            </li>
          ))}
        </ul>
      </fieldset>
      <fieldset>
        <legend className="mono mb-2 text-[var(--muted)]">Condition</legend>
        <div className="flex flex-wrap gap-1.5">
          {[{ id: "", label: "Any" }, { id: "new", label: "New" }, { id: "used", label: "Pre-owned" }].map((option) => (
            <button key={option.id || "any"} type="button" onClick={() => setParam("condition", option.id || null)}
              className={cx("chip", (query.get("condition") ?? "") === option.id && "chip-ink")}>
              {option.label}{option.id && data?.facets.conditions[option.id] !== undefined ? ` (${data.facets.conditions[option.id]})` : ""}
            </button>
          ))}
        </div>
      </fieldset>
      {data?.facets.brands.length ? (
        <fieldset>
          <legend className="mono mb-2 text-[var(--muted)]">Brand</legend>
          <ul className="max-h-60 space-y-1.5 overflow-auto pr-1 text-sm">
            {data.facets.brands.map((brand) => {
              const checked = (query.get("brand") ?? "").split(",").includes(brand.slug);
              return (
                <li key={brand.slug}>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input type="checkbox" checked={checked} onChange={() => toggleBrand(brand.slug)} className="size-3.5 accent-[var(--brand)]" />
                    <span className={checked ? "font-semibold" : ""}>{brand.name}</span>
                    <span className="ml-auto text-xs text-[var(--muted)]">{brand.n}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </fieldset>
      ) : null}
      <fieldset>
        <legend className="mono mb-2 text-[var(--muted)]">Price</legend>
        <div className="flex items-center gap-2">
          <input inputMode="numeric" placeholder={data?.facets.price.min ? String(data.facets.price.min / 100) : "from"} defaultValue={query.get("minPrice") ? String(Number(query.get("minPrice")) / 100) : ""}
            onBlur={(e) => setParam("minPrice", e.target.value ? String(Math.round(Number(e.target.value.replace(/[^\d]/g, "")) * 100)) : null)}
            aria-label="Lowest price in taka" className="input" />
          <span className="text-[var(--muted)]">–</span>
          <input inputMode="numeric" placeholder={data?.facets.price.max ? String(Math.ceil(data.facets.price.max / 100)) : "to"} defaultValue={query.get("maxPrice") ? String(Number(query.get("maxPrice")) / 100) : ""}
            onBlur={(e) => setParam("maxPrice", e.target.value ? String(Math.round(Number(e.target.value.replace(/[^\d]/g, "")) * 100)) : null)}
            aria-label="Highest price in taka" className="input" />
        </div>
        <p className="field-hint">Prices in taka. {data?.facets.price.max ? `The shelf runs up to ${shop.currency.symbol}${Math.ceil(data.facets.price.max / 100).toLocaleString("en-IN")}.` : ""}</p>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="mono mb-2 text-[var(--muted)]">Availability</legend>
        <label className="flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" checked={query.get("inStock") === "1"} onChange={(e) => setParam("inStock", e.target.checked ? "1" : null)} className="size-3.5 accent-[var(--brand)]" /> In stock only</label>
        <label className="flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" checked={query.get("onSale") === "1"} onChange={(e) => setParam("onSale", e.target.checked ? "1" : null)} className="size-3.5 accent-[var(--brand)]" /> Show only offers</label>
      </fieldset>
      {data?.specFilters?.length ? data.specFilters.map((field) => (
        <fieldset key={field.key}>
          <legend className="mono mb-2 text-[var(--muted)]">{field.label}</legend>
          <div className="flex flex-wrap gap-1.5">
            {field.values.slice(0, 8).map((value) => (
              <button key={value.value} type="button" onClick={() => setParam(`spec_${field.key}`, specValue(field.key) === value.value ? null : value.value)}
                className={cx("chip", specValue(field.key) === value.value && "chip-ink")}>{value.value}</button>
            ))}
          </div>
        </fieldset>
      )) : null}
      {activeCount ? <Button variant="ghost" size="sm" onClick={() => setQuery(isSearch ? { q: query.get("q") ?? "" } : {}, { replace: true })}>Clear {activeCount} filter{activeCount > 1 ? "s" : ""}</Button> : null}
    </div>
  );

  return (
    <div className="wrap py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-[var(--line)] pb-4">
        <div>
          <h1 className="display text-3xl sm:text-4xl">{title}</h1>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" className="lg:hidden" onClick={() => setFiltersOpen(true)}><SlidersHorizontal size={15} /> Filters{activeCount ? ` (${activeCount})` : ""}</Button>
          <label className="flex items-center gap-2 text-xs text-[var(--muted)]">
            <span className="hidden sm:inline">Sort</span>
            <Select value={query.get("sort") ?? "newest"} onChange={(e) => setParam("sort", e.target.value)} aria-label="Sort products" className="!w-auto">
              {SORT_OPTIONS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
            </Select>
          </label>
        </div>
      </div>

      {!isSearch && data?.category && data.categoryBanner ? <BannerStrip banner={data.categoryBanner} className="mb-5" /> : null}

      {isSearch ? (
        <form className="mb-5 flex gap-2" onSubmit={(e) => { e.preventDefault(); const value = new FormData(e.currentTarget).get("q"); setParam("q", String(value ?? "")); }}>
          <input name="q" defaultValue={query.get("q") ?? ""} placeholder="Search by model, brand or SKU" aria-label="Search" className="input max-w-md" />
          <Button type="submit">Search</Button>
        </form>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
        <aside className="hidden lg:block">
          <div className="sticky top-32">{filters}</div>
        </aside>
        <div>
          <div className="mb-3 flex items-center justify-between text-xs text-[var(--muted)]">
            <p>{loading && !data ? "Loading…" : `${data?.total ?? 0} ${data?.total === 1 ? "product" : "products"}`}</p>
            {activeCount ? <button className="link lg:hidden" onClick={() => setQuery({}, { replace: true })}>Clear filters</button> : null}
          </div>
          <ErrorNote error={error} />
          {loading && !data ? <Loading rows={6} /> : data?.items.length ? (
            <>
              <ProductGrid products={data.items} />
              <Pagination page={data.page} pages={data.pages} onChange={(page) => setParam("page", String(page))} />
            </>
          ) : (
            <Empty title="Nothing matches those filters" body="Loosen a filter, or tell us what you are looking for and we will check the next delivery."
              action={<div className="flex gap-2"><Button variant="ghost" onClick={() => setQuery({}, { replace: true })}>Clear filters</Button><Link to="/contact" className="btn btn-primary">Ask the shop</Link></div>} />
          )}
        </div>
      </div>

      {filtersOpen ? (
        <div className="fixed inset-0 z-50 flex bg-[color-mix(in_srgb,var(--ink)_45%,transparent)] lg:hidden" onClick={() => setFiltersOpen(false)} role="presentation">
          <div className="ml-auto h-full w-full max-w-sm overflow-y-auto overscroll-contain bg-[var(--canvas)] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Filters">
            {filters}
            <Button className="mt-6 w-full" onClick={() => setFiltersOpen(false)}>Show {data?.total ?? 0} products</Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
