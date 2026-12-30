import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { ArrowLeft, PackagePlus, Plus, Trash2 } from "lucide-react";
import { get, post, put, patch, del, fromMinor, toMinor } from "../lib/api";
import { useAsync, useDebounced } from "../lib/hooks";
import { useSession } from "../lib/session";
import { useToast } from "../lib/toast";
import { dateTime, money } from "../lib/format";
import { ImageUploader, Alert, Button, Empty, ErrorNote, Field, Input, Loading, Modal, Pagination, Pill, Select, Switch, Textarea, cx } from "../components/ui";
import { ConsolePage } from "./shell";

// ------------------------------------------------------------------ products

interface AdminProductRow { id: string; name: string; slug: string; status: string; condition: string; total_stock: number; min_price_minor: number; category: string; brand: string | null; image: string | null; variants: number; updated_at: number }
interface ProductsData { items: AdminProductRow[]; total: number; page: number; pages: number; categories: { id: string; name: string; slug: string }[] }

export function ProductsPage() {
  const [params, setParams] = useSearchParams();
  const { user } = useSession();
  const [q, setQ] = useState("");
  const debounced = useDebounced(q, 300);
  const status = params.get("status") ?? "all";
  const category = params.get("category") ?? "";
  const stock = params.get("stock") ?? "";
  const page = Number(params.get("page") ?? 1);
  const query = new URLSearchParams({ page: String(page), ...(status !== "all" ? { status } : {}), ...(category ? { category } : {}), ...(stock ? { stock } : {}), ...(debounced ? { q: debounced } : {}) });
  const { data, error, loading } = useAsync<ProductsData>((signal) => get(`/admin/products?${query}`, signal), [status, category, stock, page, debounced]);
  const { push } = useToast();
  const navigate = useNavigate();
  const canManage = Boolean(user?.permissions?.some((p) => p === "*" || p === "products.manage"));
  return (
    <ConsolePage title="Products" intro="Every listing, draft and archived page on the shelf." actions={canManage ? <Link to="/console/products/new" className="btn btn-primary btn-sm"><PackagePlus size={14} /> New product</Link> : null}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex gap-1">{[["all", "All"], ["published", "Published"], ["draft", "Drafts"], ["archived", "Archived"]].map(([id, label]) => (
          <button type="button" key={id} className={cx("chip", status === id ? "chip-ink" : "")} onClick={() => setParams({ ...(category ? { category } : {}), ...(stock ? { stock } : {}), ...(id !== "all" ? { status: id } : {}) })}>{label}</button>
        ))}</div>
        <div className="ml-auto flex flex-wrap gap-2">
          <Select value={category} onChange={(e) => setParams({ ...(status !== "all" ? { status } : {}), ...(stock ? { stock } : {}), ...(e.target.value ? { category: e.target.value } : {}) })} className="w-auto">
            <option value="">Any category</option>{data?.categories.map((cat) => <option key={cat.id} value={cat.id}>{cat.name}</option>)}
          </Select>
          <Select value={stock} onChange={(e) => setParams({ ...(status !== "all" ? { status } : {}), ...(category ? { category } : {}), ...(e.target.value ? { stock: e.target.value } : {}) })} className="w-auto">
            <option value="">Any stock</option><option value="low">Low stock</option><option value="out">Out of stock</option>
          </Select>
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or SKU" className="w-56" />
        </div>
      </div>
      <ErrorNote error={error} />
      {loading && !data ? <Loading rows={6} /> : data?.items.length ? (
        <>
          <div className="overflow-x-auto rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)]">
            <table className="table min-w-[760px]">
              <thead><tr><th>Product</th><th>Category</th><th>Condition</th><th>Stock</th><th>Price</th><th>Status</th><th /></tr></thead>
              <tbody>
                {data.items.map((product) => (
                  <tr key={product.id}>
                    <td>
                      <div className="flex items-center gap-2">
                        {product.image ? <img src={product.image} alt="" className="size-9 rounded object-cover" /> : <div className="size-9 rounded bg-[var(--soft)]" />}
                        <div className="min-w-0"><Link to={`/console/products/${product.id}`} className="block truncate text-sm font-semibold hover:text-[var(--brand)]">{product.name}</Link><p className="mono truncate text-[0.65rem] text-[var(--muted)]">{product.slug}</p></div>
                      </div>
                    </td>
                    <td className="text-xs">{product.category}{product.brand ? ` · ${product.brand}` : ""}</td>
                    <td><Pill value={product.condition} /></td>
                    <td className={cx("text-sm tabular-nums", product.total_stock === 0 && "text-[var(--danger)]")}>{product.total_stock}</td>
                    <td className="text-sm tabular-nums">{money(product.min_price_minor)}</td>
                    <td><Pill value={product.status} /></td>
                    <td>
                      <div className="flex items-center gap-1.5">
                        <Link to={`/console/products/${product.id}`} className="text-xs font-semibold link">Edit</Link>
                        {canManage ? <button type="button" className="text-xs text-[var(--muted)] hover:text-[var(--danger)]" onClick={async () => {
                          if (!confirm(`Delete ${product.name}? Products on past orders are archived instead.`)) return;
                          try { const result = await del<{ archived: boolean; message?: string }>(`/admin/products/${product.id}`); push(result.archived ? result.message ?? "Archived" : "Product deleted"); navigate(0); }
                          catch (err) { push(err instanceof Error ? err.message : "Could not delete it.", "error"); }
                        }}>Delete</button> : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex items-center justify-between"><p className="text-xs text-[var(--muted)]">{data.total} product{data.total === 1 ? "" : "s"}</p><Pagination page={data.page} pages={data.pages} onChange={(next) => setParams({ ...(status !== "all" ? { status } : {}), page: String(next) })} /></div>
        </>
      ) : <Empty title="No products match" body="Clear the filters, or add the first product." action={canManage ? <Link to="/console/products/new" className="btn btn-primary">New product</Link> : undefined} />}
    </ConsolePage>
  );
}

interface VariantForm {
  id: string; name: string; sku: string; barcode: string; price: string; compareAt: string; salePrice: string; saleStart: string; saleEnd: string;
  stock: string; threshold: string; isActive: boolean;
}
interface SpecField { key: string; label: string; type: string; unit: string; options: string[]; group: string; isEnabled: boolean; isUsedOnly: boolean; help: string }
const blankVariant = (): VariantForm => ({ id: "", name: "Default", sku: "", barcode: "", price: "", compareAt: "", salePrice: "", saleStart: "", saleEnd: "", stock: "0", threshold: "", isActive: true });

const dateInput = (ms: number | null): string => (ms ? new Date(ms).toISOString().slice(0, 10) : "");
const dateValue = (value: string): number | null => (value ? new Date(`${value}T00:00:00`).getTime() : null);

export function ProductEditorPage() {
  const { id } = useParams();
  const creating = !id || id === "new";
  const { user } = useSession();
  const { push } = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: "", slug: "", categoryId: "", brandId: "", summary: "", description: "", condition: "new", conditionGrade: "", conditionNotes: "",
    repairHistory: "", accessoriesIncluded: "", warrantyText: "", batteryHealth: "", hasOriginalBox: false, isFeatured: false,
    isNewArrival: false, isBestSeller: false, badge: "", seoTitle: "", seoDescription: "", status: "draft",
  });
  const [images, setImages] = useState<{ assetId: string; url: string; alt: string }[]>([]);
  const [variants, setVariants] = useState<VariantForm[]>([blankVariant()]);
  const [specs, setSpecs] = useState<Record<string, string>>({});
  const [specFields, setSpecFields] = useState<SpecField[]>([]);
  const [brands, setBrands] = useState<{ id: string; name: string }[]>([]);
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const detail = useAsync<{ product: Record<string, unknown>; specFields: SpecField[]; categories: { id: string; name: string }[]; brands: { id: string; name: string }[] }>(
    (signal) => (creating ? Promise.reject(new Error("new")) : get(`/admin/products/${id}`, signal)), [id]);
  const catalog = useAsync<{ categories: { id: string; name: string; slug: string; is_active: number; specs: SpecField[] }[] }>((signal) => get<{ categories: { id: string; name: string; slug: string; is_active: number; specs: SpecField[] }[] }>("/admin/categories", signal).catch(() => ({ categories: [] })), []);
  const categoriesList = detail.data?.categories ?? catalog.data?.categories.filter((c) => c.is_active || c.id === form.categoryId).map((c) => ({ id: c.id, name: c.name })) ?? categories;

  useEffect(() => {
    if (!detail.data) return;
    const product = detail.data.product as Record<string, unknown>;
    setForm({
      name: String(product.name ?? ""), slug: String(product.slug ?? ""), categoryId: String(product.category_id ?? ""), brandId: String(product.brand_id ?? ""),
      summary: String(product.summary ?? ""), description: String(product.description ?? ""), condition: String(product.condition ?? "new"),
      conditionGrade: String(product.condition_grade ?? ""), conditionNotes: String(product.condition_notes ?? ""), repairHistory: String(product.repair_history ?? ""),
      accessoriesIncluded: String(product.accessories_included ?? ""), warrantyText: String(product.warranty_text ?? ""), batteryHealth: product.battery_health ? String(product.battery_health) : "",
      hasOriginalBox: Boolean(product.has_original_box), isFeatured: Boolean(product.is_featured), isNewArrival: Boolean(product.is_new_arrival),
      isBestSeller: Boolean(product.is_best_seller), badge: String(product.badge ?? ""), seoTitle: String(product.seo_title ?? ""),
      seoDescription: String(product.seo_description ?? ""), status: String(product.status ?? "draft"),
    });
    setImages((product.images as { asset_id: string; url: string; alt: string }[]).map((image) => ({ assetId: image.asset_id, url: image.url, alt: image.alt ?? "" })));
    setVariants((product.variants as Record<string, unknown>[]).map((variant) => ({
      id: String(variant.id), name: String(variant.name ?? ""), sku: String(variant.sku ?? ""), barcode: String(variant.barcode ?? ""),
      price: fromMinor(Number(variant.price_minor)), compareAt: variant.compare_at_minor ? fromMinor(Number(variant.compare_at_minor)) : "",
      salePrice: variant.sale_price_minor ? fromMinor(Number(variant.sale_price_minor)) : "",
      saleStart: dateInput(variant.sale_starts_at ? Number(variant.sale_starts_at) : null), saleEnd: dateInput(variant.sale_ends_at ? Number(variant.sale_ends_at) : null),
      stock: String(variant.stock ?? 0), threshold: variant.low_stock_threshold == null ? "" : String(variant.low_stock_threshold), isActive: Boolean(variant.is_active),
    })));
    setSpecs((product.specs as Record<string, string>) ?? {});
    setSpecFields(detail.data.specFields);
    setCategories(detail.data.categories);
    setBrands(detail.data.brands);
  }, [detail.data]);

  // The spec list depends on the category, so switching category updates the form immediately.
  useEffect(() => {
    if (!form.categoryId || creating) return;
    const category = catalog.data?.categories.find((cat) => cat.id === form.categoryId);
    if (category) setSpecFields(category.specs);
  }, [form.categoryId, catalog.data, creating]);

  const categorySpecs = catalog.data?.categories.find((cat) => cat.id === form.categoryId)?.specs ?? specFields;
  const active = categorySpecs.filter((field) => field.isEnabled !== false && (form.condition === "used" || !field.isUsedOnly));

  const save = async (nextStatus?: string) => {
    setBusy(true); setError(null);
    try {
      const payload = {
        ...form, status: nextStatus ?? form.status, slug: form.slug, brandId: form.brandId,
        batteryHealth: form.batteryHealth ? Number(form.batteryHealth) : null,
        images: images.map((image) => ({ assetId: image.assetId, alt: image.alt })),
        variants: variants.map((variant) => ({
          id: variant.id, name: variant.name, sku: variant.sku, barcode: variant.barcode, price: toMinor(variant.price),
          compareAt: variant.compareAt ? toMinor(variant.compareAt) : null, salePrice: variant.salePrice ? toMinor(variant.salePrice) : null,
          saleStartsAt: dateValue(variant.saleStart), saleEndsAt: dateValue(variant.saleEnd), stock: Number(variant.stock || 0),
          lowStockThreshold: variant.threshold ? Number(variant.threshold) : null, options: {}, isActive: variant.isActive,
        })),
        specs: Object.fromEntries(Object.entries(specs).filter(([, value]) => value.trim() !== "")),
      };
      if (creating) {
        const created = await post<{ id: string }>("/admin/products", payload);
        push(nextStatus === "published" ? "Product published" : "Product saved");
        navigate(`/console/products/${created.id}`, { replace: true });
      } else {
        await put(`/admin/products/${id}`, payload);
        push(nextStatus === "published" ? "Product published" : "Changes saved");
        detail.reload();
      }
    } catch (err) { setError(err instanceof Error ? err.message : "Could not save the product."); }
    finally { setBusy(false); }
  };

  const canPublish = Boolean(user?.permissions?.some((p) => p === "*" || p === "products.publish"));

  return (
    <ConsolePage title={creating ? "New product" : form.name || "Product"} eyebrow={creating ? "Catalogue" : form.status} intro="Prices and stock come from the variants. The list price is worked out for you." actions={
      <Link to="/console/products" className="btn btn-ghost btn-sm"><ArrowLeft size={14} /> Products</Link>
    }>
      <ErrorNote error={detail.error} />
      {detail.loading && !creating ? <Loading rows={6} /> : (
        <div className="grid gap-3 lg:grid-cols-[1.5fr_1fr]">
          <div className="space-y-3">
            <section className="card space-y-3 p-4">
              <h2 className="display text-lg">The basics</h2>
              <Field label="Name" htmlFor="p-name"><Input id="p-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Category" htmlFor="p-cat"><Select id="p-cat" value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}><option value="">Choose one</option>{categoriesList.map((cat) => <option key={cat.id} value={cat.id}>{cat.name}</option>)}</Select></Field>
                <Field label="Brand" optional htmlFor="p-brand"><Select id="p-brand" value={form.brandId} onChange={(e) => setForm({ ...form, brandId: e.target.value })}><option value="">No brand</option>{(detail.data?.brands ?? brands).map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}</Select></Field>
                <Field label="Condition" htmlFor="p-cond"><Select id="p-cond" value={form.condition} onChange={(e) => setForm({ ...form, condition: e.target.value })}><option value="new">New</option><option value="used">Used</option></Select></Field>
                {form.condition === "used" ? <Field label="Grade" htmlFor="p-grade"><Select id="p-grade" value={form.conditionGrade} onChange={(e) => setForm({ ...form, conditionGrade: e.target.value })}><option value="">Choose a grade</option><option value="a-plus">A+ — like new</option><option value="a">A — excellent</option><option value="b">B — good</option><option value="c">C — fair</option></Select></Field> : null}
              </div>
              <Field label="Summary" optional htmlFor="p-summary" hint="One line that appears on cards."><Input id="p-summary" value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} maxLength={300} /></Field>
              <Field label="Description" htmlFor="p-desc"><Textarea id="p-desc" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={6} /></Field>
              <Field label="Slug" optional htmlFor="p-slug" hint="Leave empty to build it from the name."><Input id="p-slug" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} /></Field>
            </section>

            {form.condition === "used" ? (
              <section className="card space-y-3 p-4">
                <h2 className="display text-lg">Honest used-device details</h2>
                <p className="text-xs text-[var(--muted)]">These appear in their own panel on the product page, so nobody is surprised after paying.</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Battery health %" htmlFor="p-battery"><Input id="p-battery" inputMode="numeric" value={form.batteryHealth} onChange={(e) => setForm({ ...form, batteryHealth: e.target.value.replace(/[^\d]/g, "").slice(0, 3) })} /></Field>
                  <Field label="Warranty text" optional htmlFor="p-warranty"><Input id="p-warranty" value={form.warrantyText} onChange={(e) => setForm({ ...form, warrantyText: e.target.value })} placeholder="30 days shop warranty" /></Field>
                </div>
                <Field label="What is included" optional htmlFor="p-accessories"><Input id="p-accessories" value={form.accessoriesIncluded} onChange={(e) => setForm({ ...form, accessoriesIncluded: e.target.value })} /></Field>
                <Field label="Repair history" optional htmlFor="p-repairs"><Textarea id="p-repairs" value={form.repairHistory} onChange={(e) => setForm({ ...form, repairHistory: e.target.value })} rows={2} /></Field>
                <Field label="Condition notes" optional htmlFor="p-notes"><Textarea id="p-notes" value={form.conditionNotes} onChange={(e) => setForm({ ...form, conditionNotes: e.target.value })} rows={3} /></Field>
                <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={form.hasOriginalBox} onChange={(e) => setForm({ ...form, hasOriginalBox: e.target.checked })} className="accent-[var(--brand)]" /> Original box included</label>
              </section>
            ) : null}

            <section className="card p-4">
              <div className="flex items-center justify-between"><h2 className="display text-lg">Variants</h2><Button size="sm" variant="ghost" onClick={() => setVariants([...variants, { ...blankVariant(), name: "" }])}><Plus size={14} /> Add</Button></div>
              <div className="mt-2 space-y-3">
                {variants.map((variant, index) => (
                  <div key={index} className="rounded border border-[var(--line)] p-3">
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      <Field label="Name" htmlFor={`v-name-${index}`}><Input id={`v-name-${index}`} value={variant.name} onChange={(e) => setVariants(variants.map((v, i) => i === index ? { ...v, name: e.target.value } : v))} /></Field>
                      <Field label="SKU" htmlFor={`v-sku-${index}`}><Input id={`v-sku-${index}`} value={variant.sku} onChange={(e) => setVariants(variants.map((v, i) => i === index ? { ...v, sku: e.target.value.toUpperCase() } : v))} /></Field>
                      <Field label="Price in taka" htmlFor={`v-price-${index}`}><Input id={`v-price-${index}`} inputMode="decimal" value={variant.price} onChange={(e) => setVariants(variants.map((v, i) => i === index ? { ...v, price: e.target.value } : v))} /></Field>
                      <Field label="Stock" htmlFor={`v-stock-${index}`}><Input id={`v-stock-${index}`} inputMode="numeric" value={variant.stock} onChange={(e) => setVariants(variants.map((v, i) => i === index ? { ...v, stock: e.target.value.replace(/[^\d]/g, "") } : v))} /></Field>
                      <Field label="Compare-at" optional htmlFor={`v-compare-${index}`}><Input id={`v-compare-${index}`} inputMode="decimal" value={variant.compareAt} onChange={(e) => setVariants(variants.map((v, i) => i === index ? { ...v, compareAt: e.target.value } : v))} /></Field>
                      <Field label="Sale price" optional htmlFor={`v-sale-${index}`}><Input id={`v-sale-${index}`} inputMode="decimal" value={variant.salePrice} onChange={(e) => setVariants(variants.map((v, i) => i === index ? { ...v, salePrice: e.target.value } : v))} /></Field>
                      <Field label="Sale starts" optional htmlFor={`v-start-${index}`}><Input id={`v-start-${index}`} type="date" value={variant.saleStart} onChange={(e) => setVariants(variants.map((v, i) => i === index ? { ...v, saleStart: e.target.value } : v))} /></Field>
                      <Field label="Sale ends" optional htmlFor={`v-end-${index}`}><Input id={`v-end-${index}`} type="date" value={variant.saleEnd} onChange={(e) => setVariants(variants.map((v, i) => i === index ? { ...v, saleEnd: e.target.value } : v))} /></Field>
                      <Field label="Low stock at" optional htmlFor={`v-threshold-${index}`}><Input id={`v-threshold-${index}`} inputMode="numeric" value={variant.threshold} onChange={(e) => setVariants(variants.map((v, i) => i === index ? { ...v, threshold: e.target.value.replace(/[^\d]/g, "") } : v))} /></Field>
                    </div>
                    <div className="mt-2 flex items-center justify-between">
                      <Switch checked={variant.isActive} onChange={(checked) => setVariants(variants.map((v, i) => i === index ? { ...v, isActive: checked } : v))} label="Available for sale" />
                      {variants.length > 1 ? <button type="button" className="text-xs text-[var(--muted)] hover:text-[var(--danger)]" onClick={() => setVariants(variants.filter((_, i) => i !== index))}>Remove variant</button> : null}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {active.length ? (
              <section className="card p-4">
                <h2 className="display text-lg">Specifications</h2>
                <p className="text-xs text-[var(--muted)]">Fields come from the category. Filterable fields also power the shop filters.</p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {active.map((field) => (
                    <Field key={field.key} label={field.unit ? `${field.label} (${field.unit})` : field.label} optional htmlFor={`s-${field.key}`} hint={field.help || undefined}>
                      {field.type === "select" ? <Select id={`s-${field.key}`} value={specs[field.key] ?? ""} onChange={(e) => setSpecs({ ...specs, [field.key]: e.target.value })}><option value="">Not stated</option>{field.options.map((option) => <option key={option} value={option}>{option}</option>)}</Select>
                        : field.type === "boolean" ? <Select id={`s-${field.key}`} value={specs[field.key] ?? ""} onChange={(e) => setSpecs({ ...specs, [field.key]: e.target.value })}><option value="">Not stated</option><option value="Yes">Yes</option><option value="No">No</option></Select>
                        : <Input id={`s-${field.key}`} value={specs[field.key] ?? ""} onChange={(e) => setSpecs({ ...specs, [field.key]: e.target.value })} inputMode={field.type === "number" ? "decimal" : undefined} />}
                    </Field>
                  ))}
                </div>
              </section>
            ) : null}
          </div>

          <div className="space-y-3">
            <section className="card p-4">
              <h2 className="display text-lg">Publishing</h2>
              <div className="mt-2 space-y-2 text-sm">
                <Field label="Status" htmlFor="p-status"><Select id="p-status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option value="draft">Draft</option><option value="published">Published</option><option value="archived">Archived</option></Select></Field>
                <Switch checked={form.isFeatured} onChange={(checked) => setForm({ ...form, isFeatured: checked })} label="Featured on the homepage" />
                <Switch checked={form.isNewArrival} onChange={(checked) => setForm({ ...form, isNewArrival: checked })} label="Show in new arrivals" />
                <Switch checked={form.isBestSeller} onChange={(checked) => setForm({ ...form, isBestSeller: checked })} label="Show in best sellers" />
                <Field label="Badge" optional htmlFor="p-badge"><Input id="p-badge" value={form.badge} onChange={(e) => setForm({ ...form, badge: e.target.value })} placeholder="e.g. Only 2 left" /></Field>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button loading={busy} onClick={() => save()}>Save</Button>
                {canPublish ? <Button variant="ink" loading={busy} onClick={() => save("published")}>Save and publish</Button> : null}
              </div>
              {!canPublish ? <p className="mt-2 text-xs text-[var(--muted)]">Your role can edit products but not publish them.</p> : null}
            </section>

            <section className="card p-4">
              <ImageUploader purpose="product" images={images} onChange={setImages} max={8} />
            </section>

            <section className="card space-y-2 p-4">
              <h2 className="display text-lg">Search result</h2>
              <Field label="SEO title" optional htmlFor="p-seo-title"><Input id="p-seo-title" value={form.seoTitle} onChange={(e) => setForm({ ...form, seoTitle: e.target.value })} maxLength={70} /></Field>
              <Field label="SEO description" optional htmlFor="p-seo-desc"><Textarea id="p-seo-desc" value={form.seoDescription} onChange={(e) => setForm({ ...form, seoDescription: e.target.value })} maxLength={170} rows={3} /></Field>
            </section>
            {error ? <Alert tone="danger" title="Could not save">{error}</Alert> : null}
          </div>
        </div>
      )}
    </ConsolePage>
  );
}

// ---------------------------------------------------------------- inventory

interface InventoryRow { id: string; product_id: string; product: string; variant: string; sku: string; stock: number; threshold: number; price_minor: number; status: string; state: "ok" | "low" | "out"; image: string | null }

export function InventoryPage() {
  const [paramState] = useSearchParams();
  const [filter, setFilter] = useState(paramState.get("state") ?? "all");
  const { data, error, loading, reload } = useAsync<{ items: InventoryRow[]; counts: { out: number; low: number } }>((signal) => get("/admin/inventory", signal), []);
  const { push } = useToast();
  const [adjusting, setAdjusting] = useState<InventoryRow | null>(null);
  const rows = (data?.items ?? []).filter((row) => filter === "all" || row.state === filter);
  return (
    <ConsolePage title="Inventory" intro="Stock is adjusted with a reason, so the movement log always explains the number." actions={
      <div className="flex gap-1">{([["all", "All"], ["low", `Low (${data?.counts.low ?? 0})`], ["out", `Out (${data?.counts.out ?? 0})`]] as [string, string][]).map(([id, label]) => (
        <button type="button" key={id} className={cx("chip", filter === id ? "chip-ink" : "")} onClick={() => setFilter(id)}>{label}</button>
      ))}</div>
    }>
      <ErrorNote error={error} />
      {loading && !data ? <Loading rows={6} /> : rows.length ? (
        <div className="overflow-x-auto rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)]">
          <table className="table min-w-[680px]">
            <thead><tr><th>Product</th><th>Variant</th><th>SKU</th><th>Stock</th><th>Price</th><th>Status</th><th /></tr></thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td><div className="flex items-center gap-2">{row.image ? <img src={row.image} alt="" className="size-8 rounded object-cover" /> : null}<Link to={`/console/products/${row.product_id}`} className="text-sm font-medium hover:text-[var(--brand)]">{row.product}</Link></div></td>
                  <td className="text-xs">{row.variant}</td>
                  <td className="mono text-xs">{row.sku}</td>
                  <td><span className={cx("chip", row.state === "out" ? "chip-danger" : row.state === "low" ? "chip-warn" : "")}>{row.stock} left</span></td>
                  <td className="text-sm tabular-nums">{money(row.price_minor)}</td>
                  <td><Pill value={row.status} /></td>
                  <td><Button size="sm" variant="ghost" onClick={() => setAdjusting(row)}>Adjust</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Empty title="Nothing in this view" body="Either every shelf is healthy, or no products exist yet." />}
      <Modal open={Boolean(adjusting)} onClose={() => setAdjusting(null)} title="Adjust stock">{adjusting ? <StockForm row={adjusting} onDone={() => { setAdjusting(null); reload(); push("Stock updated"); }} /> : null}</Modal>
    </ConsolePage>
  );
}

function StockForm({ row, onDone }: { row: InventoryRow; onDone: () => void }) {
  const [mode, setMode] = useState<"set" | "add">("set");
  const [value, setValue] = useState(String(row.stock));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      <p className="text-sm"><span className="font-semibold">{row.product}</span> · {row.variant} · <span className="mono text-xs">{row.sku}</span></p>
      <div className="flex gap-1">{[["set", "Set the count"], ["add", "Add or remove"]].map(([id, label]) => <button type="button" key={id} className={cx("chip", mode === id ? "chip-ink" : "")} onClick={() => setMode(id as "set" | "add")}>{label}</button>)}</div>
      <Field label={mode === "set" ? "New stock count" : "Change (use a minus to remove)"} htmlFor="stock-value"><Input id="stock-value" value={value} onChange={(e) => setValue(e.target.value.replace(/[^\d-]/g, ""))} inputMode="numeric" /></Field>
      <Field label="Reason" htmlFor="stock-reason" hint="Examples: new delivery, damaged in the shop, stock take correction."><Input id="stock-reason" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      {error ? <ErrorNote error={new Error(error)} /> : null}
      <Button loading={busy} onClick={async () => {
        setBusy(true); setError(null);
        try { await post(`/admin/variants/${row.id}/stock`, { mode, value: Number(value || 0), reason }); onDone(); }
        catch (err) { setError(err instanceof Error ? err.message : "Could not adjust the stock."); }
        finally { setBusy(false); }
      }}>Save the adjustment</Button>
    </div>
  );
}

// --------------------------------------------------------------- categories

interface CategoryRow { id: string; slug: string; name: string; blurb: string; description: string; seo_title: string; seo_description: string; position: number; is_active: number; products: number; specs: (SpecField & { position: number; isFilterable: boolean; isCustom: boolean })[] }

export function CategoriesPage() {
  const { data, error, loading, reload } = useAsync<{ categories: CategoryRow[] }>((signal) => get("/admin/categories", signal), []);
  const { push } = useToast();
  const [editing, setEditing] = useState<CategoryRow | null>(null);
  const [creating, setCreating] = useState(false);
  const [removing, setRemoving] = useState<CategoryRow | null>(null);
  return (
    <ConsolePage title="Categories" intro="Categories decide the spec fields, the shop filters and the URLs. Inactive categories disappear from the shop, the navigation and the new-product form; their products keep working." actions={<Button size="sm" onClick={() => setCreating(true)}><Plus size={14} /> New category</Button>}>
      <ErrorNote error={error} />
      {loading && !data ? <Loading rows={4} /> : data?.categories.length ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {data.categories.map((category) => (
            <div key={category.id} className="card p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0"><p className="truncate font-semibold">{category.name}</p><p className="mono text-[0.65rem] text-[var(--muted)]">/{category.slug} · {category.products} products</p></div>
                <Pill value={category.is_active ? "active" : "hidden"} />
              </div>
              <p className="mt-1 line-clamp-2 text-xs text-[var(--muted)]">{category.blurb || category.description || "No description yet."}</p>
              <p className="mt-1 text-xs text-[var(--muted)]">{category.specs.length} spec fields · {category.specs.filter((s) => s.isFilterable).length} filters</p>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <Button size="sm" variant="ghost" onClick={() => setEditing(category)}>Edit</Button>
                <button type="button" className="text-xs text-[var(--danger)] hover:underline" onClick={() => setRemoving(category)}>Delete</button>
                <span className="ml-auto"><Switch checked={Boolean(category.is_active)} label={category.is_active ? "Visible" : "Hidden"} onChange={async (checked) => {
                  try { await patch(`/admin/categories/${category.id}/status`, { isActive: checked }); push(checked ? "Category is visible" : "Category hidden from the shop"); reload(); }
                  catch (err) { push(err instanceof Error ? err.message : "Could not change it.", "error"); }
                }} /></span>
              </div>
            </div>
          ))}
        </div>
      ) : <Empty title="No categories yet" body="Add the first category before publishing products." action={<Button onClick={() => setCreating(true)}>New category</Button>} />}

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title="Edit category" wide>{editing ? <CategoryForm category={editing} onDone={() => { setEditing(null); reload(); }} /> : null}</Modal>
      <Modal open={creating} onClose={() => setCreating(false)} title="New category">{creating ? <NewCategoryForm onDone={() => { setCreating(false); reload(); }} /> : null}</Modal>
      <Modal open={Boolean(removing)} onClose={() => setRemoving(null)} title="Delete category">
        {removing ? <DeleteCategory category={removing} categories={data?.categories ?? []} onDone={() => { setRemoving(null); reload(); }} /> : null}
      </Modal>
    </ConsolePage>
  );
}

function NewCategoryForm({ onDone }: { onDone: () => void }) {
  const { push } = useToast();
  const [form, setForm] = useState({ name: "", blurb: "", description: "", position: 0, isActive: true });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  return (
    <div className="space-y-3">
      <Field label="Name" htmlFor="new-cat" error={fields.name} hint="The web address is made from this name and never changes."><Input id="new-cat" value={form.name} aria-invalid={Boolean(fields.name)} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Tablets" /></Field>
      <Field label="Short blurb" optional htmlFor="new-cat-blurb"><Input id="new-cat-blurb" value={form.blurb} onChange={(e) => setForm({ ...form, blurb: e.target.value })} /></Field>
      <Field label="Description" optional htmlFor="new-cat-desc"><Textarea id="new-cat-desc" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Order" htmlFor="new-cat-pos" hint="Lower numbers appear first."><Input id="new-cat-pos" value={form.position} inputMode="numeric" onChange={(e) => setForm({ ...form, position: Number(e.target.value.replace(/[^\d]/g, "") || 0) })} /></Field>
        <div className="flex items-end pb-1"><Switch checked={form.isActive} onChange={(checked) => setForm({ ...form, isActive: checked })} label="Visible in the shop" /></div>
      </div>
      {error ? <ErrorNote error={new Error(error)} /> : null}
      <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onDone}>Cancel</Button><Button loading={busy} onClick={async () => {
        setBusy(true); setError(null); setFields({});
        try {
          const result = await post<{ category: { id: string } }>("/admin/categories", form);
          push("Category created. Add spec fields from Edit."); void result; onDone();
        } catch (err) {
          if (err && typeof err === "object" && "fields" in err) setFields((err as { fields: Record<string, string> }).fields ?? {});
          setError(err instanceof Error ? err.message : "Could not create it.");
        } finally { setBusy(false); }
      }}>Create category</Button></div>
    </div>
  );
}

function DeleteCategory({ category, categories, onDone }: { category: CategoryRow; categories: CategoryRow[]; onDone: () => void }) {
  const { push } = useToast();
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const options = categories.filter((row) => row.id !== category.id);
  return (
    <div className="space-y-3">
      <p className="text-sm">{category.products > 0
        ? `${category.name} still has ${category.products} product${category.products === 1 ? "" : "s"}. Move them to another category first, or hide this category instead.`
        : `Delete ${category.name}? This cannot be undone.`}</p>
      {category.products > 0 ? (
        <Field label="Move products to" htmlFor="move-to" hint="The category itself and its spec fields are removed. The products stay published where they are moved.">
          <Select id="move-to" value={target} onChange={(e) => { setTarget(e.target.value); setError(null); }}>
            <option value="">Choose a category</option>
            {options.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
          </Select>
        </Field>
      ) : null}
      {category.products > 0 && !target ? <p className="field-hint">Pick a destination to enable the delete button.</p> : null}
      {error ? <ErrorNote error={new Error(error)} /> : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>Cancel</Button>
        <Button variant="danger" loading={busy} disabled={category.products > 0 && !target} onClick={async () => {
          setBusy(true); setError(null);
          try {
            const query = target ? `?reassignTo=${encodeURIComponent(target)}` : "";
            const result = await del<{ movedProducts: number }>(`/admin/categories/${category.id}${query}`);
            push(result.movedProducts ? `Category deleted, ${result.movedProducts} products moved` : "Category deleted");
            onDone();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not delete it.");
          } finally { setBusy(false); }
        }}>Delete category</Button>
      </div>
    </div>
  );
}

function CategoryForm({ category, onDone }: { category: CategoryRow; onDone: () => void }) {
  const { push } = useToast();
  const [form, setForm] = useState({ name: category.name, blurb: category.blurb, description: category.description, seoTitle: category.seo_title, seoDescription: category.seo_description, position: category.position, isActive: Boolean(category.is_active) });
  const [specs, setSpecs] = useState(category.specs.map((spec) => ({ ...spec, optionsText: spec.options.join(", "), isFilterable: Boolean(spec.isFilterable), isCustom: Boolean(spec.isCustom) })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="Name" htmlFor="c-name"><Input id="c-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="Position" htmlFor="c-pos"><Input id="c-pos" value={form.position} onChange={(e) => setForm({ ...form, position: Number(e.target.value.replace(/[^\d]/g, "") || 0) })} /></Field>
        <div className="sm:col-span-2"><Field label="Blurb" optional htmlFor="c-blurb"><Input id="c-blurb" value={form.blurb} onChange={(e) => setForm({ ...form, blurb: e.target.value })} /></Field></div>
        <div className="sm:col-span-2"><Field label="Description" optional htmlFor="c-desc"><Textarea id="c-desc" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} /></Field></div>
      </div>
      <div className="flex items-center justify-between"><p className="text-sm font-semibold">Spec fields</p><Button size="sm" variant="ghost" onClick={() => setSpecs([...specs, { key: "", label: "", type: "text", unit: "", group: "", help: "", position: specs.length, isEnabled: true, isUsedOnly: false, isCustom: true, isFilterable: false, options: [], optionsText: "" }])}><Plus size={13} /> Add field</Button></div>
      <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
        {specs.map((spec, index) => (
          <div key={index} className="rounded border border-[var(--line)] p-2">
            <div className="grid gap-1.5 sm:grid-cols-3">
              <Input placeholder="key" value={spec.key} onChange={(e) => setSpecs(specs.map((s, i) => i === index ? { ...s, key: e.target.value } : s))} />
              <Input placeholder="Label" value={spec.label} onChange={(e) => setSpecs(specs.map((s, i) => i === index ? { ...s, label: e.target.value } : s))} />
              <Select value={spec.type} onChange={(e) => setSpecs(specs.map((s, i) => i === index ? { ...s, type: e.target.value as SpecField["type"] } : s))}><option value="text">Text</option><option value="number">Number</option><option value="select">Select</option><option value="boolean">Yes or no</option></Select>
              <Input placeholder="Unit" value={spec.unit} onChange={(e) => setSpecs(specs.map((s, i) => i === index ? { ...s, unit: e.target.value } : s))} />
              <Input placeholder="Group" value={spec.group} onChange={(e) => setSpecs(specs.map((s, i) => i === index ? { ...s, group: e.target.value } : s))} />
              <Input placeholder="Options, comma separated" value={spec.optionsText} onChange={(e) => setSpecs(specs.map((s, i) => i === index ? { ...s, optionsText: e.target.value } : s))} />
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs">
              <label className="flex items-center gap-1"><input type="checkbox" checked={spec.isFilterable} onChange={(e) => setSpecs(specs.map((s, i) => i === index ? { ...s, isFilterable: e.target.checked } : s))} className="accent-[var(--brand)]" /> Filter</label>
              <label className="flex items-center gap-1"><input type="checkbox" checked={spec.isUsedOnly} onChange={(e) => setSpecs(specs.map((s, i) => i === index ? { ...s, isUsedOnly: e.target.checked } : s))} className="accent-[var(--brand)]" /> Used only</label>
              <label className="flex items-center gap-1"><input type="checkbox" checked={spec.isEnabled} onChange={(e) => setSpecs(specs.map((s, i) => i === index ? { ...s, isEnabled: e.target.checked } : s))} className="accent-[var(--brand)]" /> Enabled</label>
              <button type="button" className="ml-auto text-[var(--danger)]" onClick={() => setSpecs(specs.filter((_, i) => i !== index))}><Trash2 size={13} /></button>
            </div>
          </div>
        ))}
      </div>
      {error ? <ErrorNote error={new Error(error)} /> : null}
      <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onDone}>Cancel</Button><Button loading={busy} onClick={async () => {
        setBusy(true); setError(null);
        try {
          await put(`/admin/categories/${category.id}`, {
            ...form,
            specs: specs.map((spec, index) => ({ key: spec.key, label: spec.label, type: spec.type, unit: spec.unit, options: spec.optionsText.split(",").map((option) => option.trim()).filter(Boolean), group: spec.group, help: spec.help, position: index, isEnabled: spec.isEnabled, isFilterable: spec.isFilterable, isUsedOnly: spec.isUsedOnly, isCustom: spec.isCustom })),
          });
          push("Category saved"); onDone();
        } catch (err) { setError(err instanceof Error ? err.message : "Could not save it."); }
        finally { setBusy(false); }
      }}>Save category</Button></div>
    </div>
  );
}

// ------------------------------------------------------------------- brands

interface BrandRow { id: string; name: string; slug: string; description: string; position: number; is_active: number; products: number; logo: string | null }

export function BrandsPage() {
  const { data, error, loading, reload } = useAsync<{ brands: BrandRow[] }>((signal) => get("/admin/brands", signal), []);
  const { push } = useToast();
  const [editing, setEditing] = useState<BrandRow | "new" | null>(null);
  return (
    <ConsolePage title="Brands" intro="Brands power the brand filter and the brand strips on the homepage." actions={<Button size="sm" onClick={() => setEditing("new")}>New brand</Button>}>
      <ErrorNote error={error} />
      {loading && !data ? <Loading rows={3} /> : (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {data?.brands.map((brand) => (
            <li key={brand.id} className="card flex items-center gap-3 p-3">
              {brand.logo ? <img src={brand.logo} alt="" className="size-10 rounded object-contain" /> : <div className="grid size-10 place-items-center rounded bg-[var(--soft)] text-xs font-bold">{brand.name.slice(0, 2).toUpperCase()}</div>}
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{brand.name}</p><p className="text-xs text-[var(--muted)]">{brand.products} products {brand.is_active ? "" : "· hidden"}</p></div>
              <div className="flex flex-col gap-1 text-xs"><button type="button" className="link" onClick={() => setEditing(brand)}>Edit</button><button type="button" className="text-[var(--muted)] hover:text-[var(--danger)]" onClick={async () => {
                if (!confirm(`Delete ${brand.name}?`)) return;
                try { await del(`/admin/brands/${brand.id}`); push("Brand deleted"); reload(); } catch (err) { push(err instanceof Error ? err.message : "Could not delete it.", "error"); }
              }}>Delete</button></div>
            </li>
          ))}
        </ul>
      )}
      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={editing === "new" ? "New brand" : "Edit brand"}>{editing ? <BrandForm brand={editing === "new" ? null : editing} onDone={() => { setEditing(null); reload(); }} /> : null}</Modal>
    </ConsolePage>
  );
}

function BrandForm({ brand, onDone }: { brand: BrandRow | null; onDone: () => void }) {
  const { push } = useToast();
  const [form, setForm] = useState({ name: brand?.name ?? "", description: brand?.description ?? "", position: brand?.position ?? 0, isActive: brand ? Boolean(brand.is_active) : true });
  const [logo, setLogo] = useState<{ assetId: string; url: string; alt: string }[]>(brand?.logo ? [{ assetId: "", url: brand.logo, alt: brand.name }] : []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      <Field label="Name" htmlFor="b-name"><Input id="b-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
      <Field label="Description" optional htmlFor="b-desc"><Textarea id="b-desc" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Position" htmlFor="b-pos"><Input id="b-pos" value={form.position} onChange={(e) => setForm({ ...form, position: Number(e.target.value.replace(/[^\d]/g, "") || 0) })} /></Field>
        <div className="flex items-end pb-2"><Switch checked={form.isActive} onChange={(checked) => setForm({ ...form, isActive: checked })} label="Show in filters" /></div>
      </div>
      <ImageUploader purpose="brand" images={logo} onChange={setLogo} max={1} label="Logo" />
      {error ? <ErrorNote error={new Error(error)} /> : null}
      <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onDone}>Cancel</Button><Button loading={busy} onClick={async () => {
        setBusy(true); setError(null);
        try {
          const payload = { ...form, logoAssetId: logo[0]?.assetId ?? "" };
          if (brand) await put(`/admin/brands/${brand.id}`, payload); else await post("/admin/brands", payload);
          push("Brand saved"); onDone();
        } catch (err) { setError(err instanceof Error ? err.message : "Could not save it."); }
        finally { setBusy(false); }
      }}>Save brand</Button></div>
    </div>
  );
}

// ------------------------------------------------------------------ reviews

interface ReviewRow { id: string; rating: number; title: string; body: string; status: string; created_at: number; author: string; email: string; product: string; slug: string; order_number: string; images: string[] }

export function ReviewsPage() {
  const [status, setStatus] = useState("pending");
  const { data, error, loading, reload } = useAsync<{ reviews: ReviewRow[] }>((signal) => get(`/admin/reviews?status=${status}`, signal), [status]);
  const { push } = useToast();
  return (
    <ConsolePage title="Reviews" intro="Only verified buyers can review, and nothing appears on the shop until it is approved here." actions={
      <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-auto"><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="all">All</option></Select>
    }>
      <ErrorNote error={error} />
      {loading && !data ? <Loading rows={4} /> : data?.reviews.length ? (
        <ul className="space-y-2">
          {data.reviews.map((review) => (
            <li key={review.id} className="card p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div><Link to={`/products/${review.slug}`} className="text-sm font-semibold hover:text-[var(--brand)]">{review.product}</Link><p className="text-xs text-[var(--muted)]">{review.rating} of 5 · {review.author} ({review.email}) · order {review.order_number} · {dateTime(review.created_at)}</p></div>
                <Pill value={review.status} />
              </div>
              {review.title ? <p className="mt-1 text-sm font-semibold">{review.title}</p> : null}
              <p className="mt-1 text-sm">{review.body}</p>
              {review.images.length ? <div className="mt-2 flex gap-1.5">{review.images.map((image) => <a key={image} href={image} target="_blank" rel="noreferrer"><img src={image} alt="" className="size-14 rounded object-cover" /></a>)}</div> : null}
              {review.status === "pending" ? (
                <div className="mt-2 flex gap-2">
                  <Button size="sm" onClick={async () => { try { await post(`/admin/reviews/${review.id}/decision`, { status: "approved", note: "" }); push("Review published"); reload(); } catch (err) { push(err instanceof Error ? err.message : "Could not approve it.", "error"); } }}>Approve</Button>
                  <Button size="sm" variant="ghost" onClick={async () => { const note = window.prompt("Why is this review not published?"); if (!note) return; try { await post(`/admin/reviews/${review.id}/decision`, { status: "rejected", note }); push("Review rejected"); reload(); } catch (err) { push(err instanceof Error ? err.message : "Could not reject it.", "error"); } }}>Reject</Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : <Empty title="Nothing to moderate" body="Reviews arrive after a delivery, and a buyer can only review what they actually received." />}
    </ConsolePage>
  );
}
