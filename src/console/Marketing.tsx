import { useState } from "react";
import { ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";
import { get, post, put, patch, del, fromMinor, toMinor } from "../lib/api";
import { useAsync } from "../lib/hooks";
import { useSession } from "../lib/session";
import { useToast } from "../lib/toast";
import { dateOnly, money } from "../lib/format";
import { ImageUploader, Button, Empty, ErrorNote, Field, Input, Loading, Modal, Pill, Select, Switch, Textarea } from "../components/ui";
import { ConsolePage } from "./shell";

const dateInput = (ms: number | null): string => (ms ? new Date(ms).toISOString().slice(0, 10) : "");
const dateValue = (value: string): number | null => (value ? new Date(`${value}T00:00:00`).getTime() : null);

// ------------------------------------------------------------------ coupons

interface CouponRow {
  id: string; code: string; description: string; kind: "percent" | "fixed"; percent_off: number | null; amount_off_minor: number | null;
  min_order_minor: number; max_discount_minor: number | null; starts_at: number | null; ends_at: number | null;
  usage_limit: number | null; per_customer_limit: number | null; used_count: number; is_active: number; created_at: number; discount_total: number;
}

export function CouponsPage() {
  const { data, error, loading, reload } = useAsync<{ coupons: CouponRow[]; categories: { id: string; name: string }[]; products: { id: string; name: string }[] }>((signal) => get("/admin/coupons", signal), []);
  const { push } = useToast();
  const [editing, setEditing] = useState<CouponRow | "new" | null>(null);
  return (
    <ConsolePage title="Coupons" intro="A coupon is checked again on the server at checkout, including its limits. The number here is the truth." actions={<Button size="sm" onClick={() => setEditing("new")}>New coupon</Button>}>
      <ErrorNote error={error} />
      {loading && !data ? <Loading rows={4} /> : data?.coupons.length ? (
        <div className="overflow-x-auto rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)]">
          <table className="table min-w-[720px]">
            <thead><tr><th>Code</th><th>Discount</th><th>Limits</th><th>Window</th><th>Used</th><th>Active</th><th /></tr></thead>
            <tbody>
              {data.coupons.map((coupon) => (
                <tr key={coupon.id}>
                  <td><p className="mono font-semibold">{coupon.code}</p><p className="text-[0.7rem] text-[var(--muted)]">{coupon.description}</p></td>
                  <td className="text-sm">{coupon.kind === "percent" ? `${coupon.percent_off}% off` : `${money(coupon.amount_off_minor ?? 0)} off`}{coupon.max_discount_minor ? <p className="text-[0.7rem] text-[var(--muted)]">Max {money(coupon.max_discount_minor)}</p> : null}</td>
                  <td className="text-xs">Min order {money(coupon.min_order_minor)}<p className="text-[var(--muted)]">{coupon.usage_limit ? `${coupon.usage_limit} total` : "No total limit"}{coupon.per_customer_limit ? ` · ${coupon.per_customer_limit}/customer` : ""}</p></td>
                  <td className="text-xs">{coupon.starts_at ? dateOnly(coupon.starts_at) : "Any time"} → {coupon.ends_at ? dateOnly(coupon.ends_at) : "No end"}</td>
                  <td className="text-xs">{coupon.used_count} uses<p className="text-[var(--muted)]">{money(coupon.discount_total)} given</p></td>
                  <td><Pill value={coupon.is_active ? "active" : "off"} /></td>
                  <td><div className="flex gap-2"><button type="button" className="text-xs link" onClick={() => setEditing(coupon)}>Edit</button><button type="button" className="text-xs text-[var(--muted)] hover:text-[var(--danger)]" onClick={async () => {
                    if (!confirm(`Remove ${coupon.code}?`)) return;
                    try { const result = await del<{ deactivated: boolean }>(`/admin/coupons/${coupon.id}`); push(result.deactivated ? "Coupon switched off because it has been used" : "Coupon deleted"); reload(); }
                    catch (err) { push(err instanceof Error ? err.message : "Could not remove it.", "error"); }
                  }}>Remove</button></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Empty title="No coupons yet" body="A coupon is optional. Only make one when there is something worth saying yes to." action={<Button onClick={() => setEditing("new")}>New coupon</Button>} />}
      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={editing === "new" ? "New coupon" : "Edit coupon"} wide>
        {editing && data ? <CouponForm coupon={editing === "new" ? null : editing} categories={data.categories} products={data.products} onDone={() => { setEditing(null); reload(); }} /> : null}
      </Modal>
    </ConsolePage>
  );
}

function CouponForm({ coupon, categories, products, onDone }: { coupon: CouponRow | null; categories: { id: string; name: string }[]; products: { id: string; name: string }[]; onDone: () => void }) {
  const { push } = useToast();
  const [form, setForm] = useState({
    code: coupon?.code ?? "", description: coupon?.description ?? "", kind: coupon?.kind ?? "percent",
    percentOff: coupon?.percent_off ? String(coupon.percent_off) : "", amountOff: coupon?.amount_off_minor ? fromMinor(coupon.amount_off_minor) : "",
    minOrder: fromMinor(coupon?.min_order_minor ?? 0), maxDiscount: coupon?.max_discount_minor ? fromMinor(coupon.max_discount_minor) : "",
    startsAt: dateInput(coupon?.starts_at ?? null), endsAt: dateInput(coupon?.ends_at ?? null),
    usageLimit: coupon?.usage_limit ? String(coupon.usage_limit) : "", perCustomerLimit: coupon?.per_customer_limit ? String(coupon.per_customer_limit) : "",
    isActive: coupon ? Boolean(coupon.is_active) : true,
  });
  const [productIds, setProductIds] = useState<string[]>([]);
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="Code" htmlFor="cp-code"><Input id="cp-code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase().replace(/\s+/g, "") })} /></Field>
        <Field label="Kind" htmlFor="cp-kind"><Select id="cp-kind" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as "percent" | "fixed" })}><option value="percent">Percentage off</option><option value="fixed">Fixed amount off</option></Select></Field>
        {form.kind === "percent" ? <Field label="Percent off" htmlFor="cp-percent"><Input id="cp-percent" inputMode="numeric" value={form.percentOff} onChange={(e) => setForm({ ...form, percentOff: e.target.value.replace(/[^\d]/g, "") })} /></Field>
          : <Field label="Amount off in taka" htmlFor="cp-amount"><Input id="cp-amount" inputMode="decimal" value={form.amountOff} onChange={(e) => setForm({ ...form, amountOff: e.target.value })} /></Field>}
        <Field label="Minimum order" optional htmlFor="cp-min"><Input id="cp-min" inputMode="decimal" value={form.minOrder} onChange={(e) => setForm({ ...form, minOrder: e.target.value })} /></Field>
        <Field label="Maximum discount" optional htmlFor="cp-max"><Input id="cp-max" inputMode="decimal" value={form.maxDiscount} onChange={(e) => setForm({ ...form, maxDiscount: e.target.value })} /></Field>
        <Field label="Total uses allowed" optional htmlFor="cp-uses"><Input id="cp-uses" inputMode="numeric" value={form.usageLimit} onChange={(e) => setForm({ ...form, usageLimit: e.target.value.replace(/[^\d]/g, "") })} /></Field>
        <Field label="Uses per customer" optional htmlFor="cp-per"><Input id="cp-per" inputMode="numeric" value={form.perCustomerLimit} onChange={(e) => setForm({ ...form, perCustomerLimit: e.target.value.replace(/[^\d]/g, "") })} /></Field>
        <Field label="Starts" optional htmlFor="cp-start"><Input id="cp-start" type="date" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} /></Field>
        <Field label="Ends" optional htmlFor="cp-end"><Input id="cp-end" type="date" value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} /></Field>
        <div className="sm:col-span-2"><Field label="Description" optional htmlFor="cp-desc"><Input id="cp-desc" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field></div>
      </div>
      <details className="rounded border border-[var(--line)] p-2 text-sm">
        <summary className="cursor-pointer text-xs font-semibold">Limit to products or categories (optional)</summary>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <div><p className="text-xs font-semibold">Categories</p><div className="mt-1 max-h-32 space-y-1 overflow-y-auto">{categories.map((cat) => <label key={cat.id} className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={categoryIds.includes(cat.id)} onChange={(e) => setCategoryIds(e.target.checked ? [...categoryIds, cat.id] : categoryIds.filter((id) => id !== cat.id))} className="accent-[var(--brand)]" />{cat.name}</label>)}</div></div>
          <div><p className="text-xs font-semibold">Products</p><div className="mt-1 max-h-32 space-y-1 overflow-y-auto">{products.map((product) => <label key={product.id} className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={productIds.includes(product.id)} onChange={(e) => setProductIds(e.target.checked ? [...productIds, product.id] : productIds.filter((id) => id !== product.id))} className="accent-[var(--brand)]" />{product.name}</label>)}</div></div>
        </div>
      </details>
      <Switch checked={form.isActive} onChange={(checked) => setForm({ ...form, isActive: checked })} label="Active now" />
      {error ? <ErrorNote error={new Error(error)} /> : null}
      <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onDone}>Cancel</Button><Button loading={busy} onClick={async () => {
        setBusy(true); setError(null);
        try {
          const payload = {
            ...form, percentOff: form.kind === "percent" && form.percentOff ? Number(form.percentOff) : null,
            amountOff: form.kind === "fixed" && form.amountOff ? toMinor(form.amountOff) : null,
            minOrder: form.minOrder ? toMinor(form.minOrder) : 0, maxDiscount: form.maxDiscount ? toMinor(form.maxDiscount) : null,
            startsAt: dateValue(form.startsAt), endsAt: dateValue(form.endsAt),
            usageLimit: form.usageLimit ? Number(form.usageLimit) : null, perCustomerLimit: form.perCustomerLimit ? Number(form.perCustomerLimit) : null,
            categoryIds, productIds,
          };
          if (coupon) await put(`/admin/coupons/${coupon.id}`, payload); else await post("/admin/coupons", payload);
          push("Coupon saved"); onDone();
        } catch (err) { setError(err instanceof Error ? err.message : "Could not save it."); }
        finally { setBusy(false); }
      }}>Save coupon</Button></div>
    </div>
  );
}

// ------------------------------------------------------------------ banners

interface BannerRow {
  id: string; placement: string; slot: string; eyebrow: string; title: string; subtitle: string; alt_text: string;
  link: string; cta_label: string; tone: string; position: number; is_active: number; starts_at: number | null; ends_at: number | null;
  image: string | null; image_asset_id: string | null; imageMobile: string | null; image_mobile_asset_id: string | null;
}

const BANNER_GROUPS = [
  { placement: "home_hero", slot: "", label: "Homepage carousel", hint: "Large slides on the left of the homepage hero. Arrows and dots appear automatically when there is more than one." },
  { placement: "home_strip", slot: "hero_side", label: "Homepage side banners", hint: "The two smaller cards stacked on the right of the hero. Only the first two active ones are shown." },
  { placement: "home_strip", slot: "offers", label: "Offers strip", hint: "Banners beside the offers section lower on the homepage." },
  { placement: "category", slot: "", label: "Category pages", hint: "Shown at the top of a category page." },
  { placement: "checkout", slot: "", label: "Checkout", hint: "A reassurance strip during checkout." },
] as const;

interface Announcement { enabled: boolean; text: string; link: string; tone: "ink" | "brand" | "accent"; position: number }
const BANNER_GROUPS_WITH_ANNOUNCEMENT = [...BANNER_GROUPS, { placement: "announcement", slot: "", label: "Announcement bar", hint: "One line above the header. Set its display order to place it between homepage sections." }] as const;

export function BannersPage() {
  const { data, error, loading, reload } = useAsync<{ banners: BannerRow[]; announcement: Announcement }>((signal) => get("/admin/banners", signal), []);
  const { push } = useToast();
  const [editing, setEditing] = useState<{ banner: BannerRow | null; placement: string; slot: string } | null>(null);
  const [preview, setPreview] = useState<BannerRow | null>(null);
  const { refresh: reloadSession } = useSession();
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  const [savingAnnouncement, setSavingAnnouncement] = useState(false);
  const note = announcement ?? data?.announcement ?? null;
  const saveAnnouncement = async (value: Announcement) => {
    setSavingAnnouncement(true);
    try {
      await put("/admin/banners/announcement", value);
      push("Announcement saved");
      setAnnouncement(null);
      await reloadSession();
      reload();
    } catch (err) { push(err instanceof Error ? err.message : "Could not save the announcement.", "error"); }
    finally { setSavingAnnouncement(false); }
  };

  const move = async (group: typeof BANNER_GROUPS[number], list: BannerRow[], index: number, direction: -1 | 1) => {
    const next = [...list];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target]!, next[index]!];
    try {
      await post("/admin/banners/reorder", { ids: next.map((banner) => banner.id), placement: group.placement, slot: group.slot });
      reload();
    } catch (err) { push(err instanceof Error ? err.message : "The order could not be saved.", "error"); }
  };

  return (
    <ConsolePage title="Banners" actions={<Button size="sm" onClick={() => setEditing({ banner: null, placement: "home_hero", slot: "" })}>New banner</Button>}>
      <ErrorNote error={error} />
      {loading && !data ? <Loading rows={4} /> : (
        <div className="space-y-5">
          {BANNER_GROUPS_WITH_ANNOUNCEMENT.map((group) => {
            if (group.placement === "announcement") return (
              <section key="announcement">
                <div className="mb-2 flex flex-wrap items-end justify-between gap-2 border-b border-[var(--line)] pb-2">
                  <div>
                    <h2 className="font-[var(--font-display)] text-base font-semibold">{group.label}</h2>
                  </div>
                  {note ? <Pill value={note.enabled && note.text ? "active" : "off"} /> : null}
                </div>
                {note ? (
                  <div className="card space-y-3 p-3">
                    <Switch checked={note.enabled} onChange={(checked) => setAnnouncement({ ...note, enabled: checked })} label="Active" />
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="sm:col-span-2"><Field label="Text" htmlFor="an-text" error={note.enabled && !note.text.trim() ? "Add the line shoppers will see, or switch the bar off." : undefined}><Input id="an-text" value={note.text} maxLength={160} onChange={(e) => setAnnouncement({ ...note, text: e.target.value })} /></Field></div>
                      <Field label="Link" optional htmlFor="an-link" hint="A shop path such as /shop, or a full https:// address."><Input id="an-link" value={note.link} onChange={(e) => setAnnouncement({ ...note, link: e.target.value })} /></Field>
                      <Field label="Tone" htmlFor="an-tone"><Select id="an-tone" value={note.tone} onChange={(e) => setAnnouncement({ ...note, tone: e.target.value as Announcement["tone"] })}><option value="ink">Ink</option><option value="brand">Brand</option><option value="accent">Accent</option></Select></Field>
                      <Field label="Display order" htmlFor="an-pos" hint="0 shows above the header; 1 or more shows after that many homepage sections."><Input id="an-pos" inputMode="numeric" value={String(note.position ?? 0)} onChange={(e) => setAnnouncement({ ...note, position: Number(e.target.value.replace(/[^\d]/g, "") || 0) })} /></Field>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button size="sm" loading={savingAnnouncement} disabled={note.enabled && !note.text.trim()} onClick={() => void saveAnnouncement(note)}>Save announcement</Button>
                      {announcement ? <Button size="sm" variant="ghost" onClick={() => { setAnnouncement(null); reload(); }}>Reset</Button> : null}
                    </div>
                  </div>
                ) : null}
              </section>
            );
            const groupList = (data?.banners ?? []).filter((banner) => banner.placement === group.placement && (group.placement !== "home_strip" || banner.slot === group.slot)).sort((a, b) => a.position - b.position);
            return (
              <section key={`${group.placement}-${group.slot}`}>
                <div className="mb-2 flex flex-wrap items-end justify-between gap-2 border-b border-[var(--line)] pb-2">
                  <div>
                    <h2 className="font-[var(--font-display)] text-base font-semibold">{group.label}</h2>
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => setEditing({ banner: null, placement: group.placement, slot: group.slot })}>Add here</Button>
                </div>
                {groupList.length ? (
                  <div className="space-y-2">
                    {groupList.map((banner, index) => (
                      <div key={banner.id} className="card flex flex-wrap items-center gap-3 p-2.5">
                        <div className="flex items-center gap-1.5">
                          <button type="button" onClick={() => void move(group, groupList, index, -1)} disabled={index === 0} aria-label="Move up" className="rounded p-1 text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] disabled:opacity-30"><ChevronUp size={14} /></button>
                          <button type="button" onClick={() => void move(group, groupList, index, 1)} disabled={index === groupList.length - 1} aria-label="Move down" className="rounded p-1 text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] disabled:opacity-30"><ChevronDown size={14} /></button>
                        </div>
                        {banner.image ? <img src={banner.image} alt="" className="h-12 w-20 rounded object-cover" /> : <div className="grid h-12 w-20 place-items-center rounded bg-[var(--soft)] text-[0.6rem] text-[var(--muted)]">No image</div>}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="truncate text-sm font-semibold">{banner.title || "Untitled banner"}</p>
                            <Pill value={banner.is_active ? "active" : "off"} />
                            {banner.imageMobile ? <span className="chip chip-brand">Mobile crop</span> : null}
                          </div>
                          <p className="truncate text-xs text-[var(--muted)]">{banner.eyebrow || "No eyebrow"} · {banner.subtitle || "No subtitle"}</p>
                          <p className="truncate text-[0.7rem] text-[var(--muted)]">{banner.link || "No link"} · {banner.starts_at ? dateOnly(banner.starts_at) : "Any time"} → {banner.ends_at ? dateOnly(banner.ends_at) : "No end"}</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <button type="button" className="link" onClick={() => setPreview(banner)}>Preview</button>
                          <button type="button" className="link" onClick={() => setEditing({ banner, placement: banner.placement, slot: banner.slot })}>Edit</button>
                          <button type="button" className="text-[var(--muted)] hover:text-[var(--danger)]" onClick={async () => {
                            if (!confirm(`Delete “${banner.title}”?`)) return;
                            try { await del(`/admin/banners/${banner.id}`); push("Banner deleted"); reload(); }
                            catch (err) { push(err instanceof Error ? err.message : "Could not delete it.", "error"); }
                          }}>Delete</button>
                          <Switch checked={Boolean(banner.is_active)} ariaLabel={`${banner.title || "Banner"} is live`} onChange={async (checked) => {
                            try { await patch(`/admin/banners/${banner.id}/active`, { isActive: checked }); push(checked ? "Banner is live" : "Banner hidden"); reload(); }
                            catch (err) { push(err instanceof Error ? err.message : "Could not change it.", "error"); }
                          }} />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : <p className="rounded-[calc(var(--radius)*0.7)] border border-dashed border-[var(--line)] px-3 py-3 text-xs text-[var(--muted)]">Nothing here yet. Only active banners in this group appear on the site.</p>}
              </section>
            );
          })}
        </div>
      )}

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={editing?.banner ? "Edit banner" : "New banner"} wide>
        {editing ? <BannerForm banner={editing.banner} placement={editing.placement} slot={editing.slot} onDone={() => { setEditing(null); reload(); }} /> : null}
      </Modal>

      <Modal open={Boolean(preview)} onClose={() => setPreview(null)} title="Banner preview" wide>
        {preview ? <BannerPreview banner={preview} /> : null}
      </Modal>
    </ConsolePage>
  );
}

function BannerPreview({ banner }: { banner: BannerRow }) {
  const overlay = (
    <>
      <span className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" aria-hidden />
      <span className="absolute inset-x-0 bottom-0 flex flex-col gap-1 p-4 text-white">
        {banner.eyebrow ? <span className="mono text-white/75">{banner.eyebrow}</span> : null}
        <span className="font-[var(--font-display)] text-2xl font-semibold leading-tight">{banner.title}</span>
        {banner.subtitle ? <span className="max-w-md text-xs text-white/80">{banner.subtitle}</span> : null}
        {banner.cta_label ? <span className="mt-1 w-fit rounded-full bg-[var(--accent)] px-3 py-1 text-xs font-bold text-[var(--ink)]">{banner.cta_label}</span> : null}
      </span>
    </>
  );
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div>
        <p className="field-label">Desktop</p>
        <div className="relative aspect-[16/9] overflow-hidden rounded-[var(--radius)] border border-[var(--line)] bg-[var(--ink)]">
          {banner.image ? <img src={banner.image} alt={banner.alt_text || banner.title} className="absolute inset-0 size-full object-cover" /> : null}
          {overlay}
        </div>
      </div>
      <div>
        <p className="field-label">Mobile</p>
        <div className="relative mx-auto aspect-[4/5] w-full max-w-[220px] overflow-hidden rounded-[calc(var(--radius)*1.4)] border-4 border-[var(--ink)] bg-[var(--soft)]">
          {banner.imageMobile || banner.image ? <img src={banner.imageMobile ?? banner.image ?? ""} alt={banner.alt_text || banner.title} className="absolute inset-0 size-full object-cover" /> : null}
          {overlay}
        </div>
        <p className="mt-2 text-center text-[0.7rem] text-[var(--muted)]">{banner.imageMobile ? "Uses the mobile crop" : "Falls back to the desktop image"}</p>
      </div>
      <p className="text-xs text-[var(--muted)] sm:col-span-2">{banner.is_active ? "Active now" : "Inactive, so this is only a preview"} · {banner.starts_at ? `Starts ${dateOnly(banner.starts_at)}` : "No start date"} · {banner.ends_at ? `Ends ${dateOnly(banner.ends_at)}` : "No end date"}</p>
    </div>
  );
}

function BannerForm({ banner, placement, slot, onDone }: { banner: BannerRow | null; placement: string; slot: string; onDone: () => void }) {
  const { push } = useToast();
  const [form, setForm] = useState({
    placement, slot, eyebrow: banner?.eyebrow ?? "", title: banner?.title ?? "", subtitle: banner?.subtitle ?? "",
    alt: banner?.alt_text ?? "", link: banner?.link ?? "", ctaLabel: banner?.cta_label ?? "", tone: banner?.tone ?? "ink",
    isActive: banner ? Boolean(banner.is_active) : true, startsAt: dateInput(banner?.starts_at ?? null), endsAt: dateInput(banner?.ends_at ?? null),
  });
  const [desktop, setDesktop] = useState<{ assetId: string; url: string; alt: string }[]>(banner?.image ? [{ assetId: banner.image_asset_id ?? "", url: banner.image, alt: banner.alt_text }] : []);
  const [mobile, setMobile] = useState<{ assetId: string; url: string; alt: string }[]>(banner?.imageMobile ? [{ assetId: banner.image_mobile_asset_id ?? "", url: banner.imageMobile, alt: banner.alt_text }] : []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const preview: BannerRow = {
    id: "preview", placement: form.placement, slot: form.slot, eyebrow: form.eyebrow, title: form.title, subtitle: form.subtitle,
    alt_text: form.alt, link: form.link, cta_label: form.ctaLabel, tone: form.tone, position: 0, is_active: form.isActive ? 1 : 0,
    starts_at: dateValue(form.startsAt), ends_at: dateValue(form.endsAt), image: desktop[0]?.url ?? null, image_asset_id: desktop[0]?.assetId ?? null,
    imageMobile: mobile[0]?.url ?? null, image_mobile_asset_id: mobile[0]?.assetId ?? null,
  };
  return (
    <div className="space-y-3">
      <div className="rounded-[calc(var(--radius)*0.7)] border border-[var(--line)] bg-[var(--soft)] p-2">
        <p className="mono mb-1.5 text-[var(--muted)]">Live preview</p>
        <BannerPreview banner={preview} />
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="Placement" htmlFor="bn-place"><Select id="bn-place" value={form.placement} onChange={(e) => setForm({ ...form, placement: e.target.value, slot: e.target.value === "home_strip" ? (form.slot || "hero_side") : "" })}><option value="home_hero">Homepage carousel</option><option value="home_strip">Homepage side / strip</option><option value="category">Category page</option><option value="checkout">Checkout</option></Select></Field>
        {form.placement === "home_strip" ? <Field label="Homepage slot" htmlFor="bn-slot" hint="Side banners sit beside the carousel."><Select id="bn-slot" value={form.slot || "hero_side"} onChange={(e) => setForm({ ...form, slot: e.target.value })}><option value="hero_side">Right of the hero</option><option value="offers">Offers strip</option></Select></Field> : <Field label="Tone" htmlFor="bn-tone" hint="Used when a banner has no image."><Select id="bn-tone" value={form.tone} onChange={(e) => setForm({ ...form, tone: e.target.value })}><option value="ink">Ink</option><option value="brand">Brand</option><option value="accent">Accent</option><option value="paper">Paper</option></Select></Field>}
        <Field label="Eyebrow" optional htmlFor="bn-eye"><Input id="bn-eye" value={form.eyebrow} onChange={(e) => setForm({ ...form, eyebrow: e.target.value })} /></Field>
        <Field label="Title" htmlFor="bn-title"><Input id="bn-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
        <div className="sm:col-span-2"><Field label="Subtitle" optional htmlFor="bn-sub"><Textarea id="bn-sub" value={form.subtitle} onChange={(e) => setForm({ ...form, subtitle: e.target.value })} rows={2} /></Field></div>
        <Field label="Link" optional htmlFor="bn-link" hint="Where the whole banner goes."><Input id="bn-link" value={form.link} onChange={(e) => setForm({ ...form, link: e.target.value })} placeholder="/shop" /></Field>
        <Field label="Button label" optional htmlFor="bn-cta"><Input id="bn-cta" value={form.ctaLabel} onChange={(e) => setForm({ ...form, ctaLabel: e.target.value })} placeholder="Shop now" /></Field>
        <Field label="Alt text" optional htmlFor="bn-alt" hint="Read by screen readers and search engines."><Input id="bn-alt" value={form.alt} onChange={(e) => setForm({ ...form, alt: e.target.value })} placeholder="Describes the image" /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Starts" optional htmlFor="bn-start"><Input id="bn-start" type="date" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} /></Field>
          <Field label="Ends" optional htmlFor="bn-end"><Input id="bn-end" type="date" value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} /></Field>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <ImageUploader purpose="banner" images={desktop} onChange={setDesktop} max={1} label="Desktop image" />
        <ImageUploader purpose="banner" images={mobile} onChange={setMobile} max={1} label="Mobile image (optional)" />
      </div>
      <Switch checked={form.isActive} onChange={(checked) => setForm({ ...form, isActive: checked })} label="Active now" />
      {error ? <ErrorNote error={new Error(error)} /> : null}
      <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onDone}>Cancel</Button><Button loading={busy} onClick={async () => {
        setBusy(true); setError(null);
        try {
          const payload = {
            ...form,
            placement: form.placement, slot: form.placement === "home_strip" ? (form.slot || "hero_side") : "",
            imageAssetId: desktop[0]?.assetId ?? "", imageMobileAssetId: mobile[0]?.assetId ?? "",
            startsAt: dateValue(form.startsAt), endsAt: dateValue(form.endsAt),
          };
          if (banner) await put(`/admin/banners/${banner.id}`, payload); else await post("/admin/banners", payload);
          push("Banner saved"); onDone();
        } catch (err) { setError(err instanceof Error ? err.message : "Could not save it."); }
        finally { setBusy(false); }
      }}>Save banner</Button></div>
    </div>
  );
}

// ----------------------------------------------------------------- homepage

interface SectionRow { id: string; key: string; label: string; heading: string; subheading: string; config: { limit?: number; items?: { title: string; body: string }[] }; position: number; is_enabled: number }

export function HomepagePage() {
  const { data, error, loading, reload } = useAsync<{ sections: SectionRow[] }>((signal) => get("/admin/homepage", signal), []);
  const { push } = useToast();
  const [sections, setSections] = useState<SectionRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error2, setError2] = useState<string | null>(null);
  const list = sections ?? data?.sections ?? [];
  return (
    <ConsolePage title="Homepage" actions={
      <><Button size="sm" variant="ghost" onClick={() => setSections(data?.sections ?? null)}>Reset</Button>
      <Button size="sm" loading={busy} onClick={async () => {
        setBusy(true); setError2(null);
        try {
          await put("/admin/homepage", { sections: list.map((section, index) => ({ id: section.id, heading: section.heading, subheading: section.subheading, isEnabled: Boolean(section.is_enabled), position: index, limit: Number(section.config.limit ?? 8), items: section.config.items ?? [] })) });
          push("Homepage saved"); reload();
        } catch (err) { setError2(err instanceof Error ? err.message : "Could not save the homepage."); }
        finally { setBusy(false); }
      }}>Save homepage</Button></>
    }>
      <ErrorNote error={error} />
      {error2 ? <div className="mb-3"><ErrorNote error={new Error(error2)} /></div> : null}
      {loading && !data ? <Loading rows={5} /> : (
        <div className="grid gap-3">
          <div className="space-y-2">
            {list.map((section, index) => (
              <section key={section.id} className="card p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2"><span className="mono text-[0.65rem] text-[var(--muted)]">{String(index + 1).padStart(2, "0")}</span><p className="text-sm font-semibold">{section.label}</p><span className="mono text-[0.6rem] text-[var(--muted)]">{section.key}</span></div>
                  <div className="flex items-center gap-2">
                    <Switch checked={Boolean(section.is_enabled)} onChange={(checked) => setSections(list.map((item) => item.id === section.id ? { ...item, is_enabled: checked ? 1 : 0 } : item))} label="On" />
                    <button type="button" className="text-[var(--muted)] disabled:opacity-30" disabled={index === 0} onClick={() => setSections(swap(list, index, index - 1))}>↑</button>
                    <button type="button" className="text-[var(--muted)] disabled:opacity-30" disabled={index === list.length - 1} onClick={() => setSections(swap(list, index, index + 1))}>↓</button>
                  </div>
                </div>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <Field label="Heading" optional htmlFor={`h-${section.id}`}><Input id={`h-${section.id}`} value={section.heading} onChange={(e) => setSections(list.map((item) => item.id === section.id ? { ...item, heading: e.target.value } : item))} /></Field>
                  <Field label="Subheading" optional htmlFor={`s-${section.id}`}><Input id={`s-${section.id}`} value={section.subheading} onChange={(e) => setSections(list.map((item) => item.id === section.id ? { ...item, subheading: e.target.value } : item))} /></Field>
                </div>
                {["featured", "new_arrivals", "used_devices", "best_sellers", "offers", "recommended"].includes(section.key) ? (
                  <div className="mt-2 max-w-[10rem]"><Field label="How many to show" htmlFor={`l-${section.id}`}><Input id={`l-${section.id}`} inputMode="numeric" value={String(section.config.limit ?? 8)} onChange={(e) => setSections(list.map((item) => item.id === section.id ? { ...item, config: { ...item.config, limit: Number(e.target.value.replace(/[^\d]/g, "") || 1) } } : item))} /></Field></div>
                ) : null}
                {section.key === "benefits" ? (
                  <div className="mt-2 space-y-1.5">
                    <p className="text-xs font-semibold">Points</p>
                    {(section.config.items ?? []).map((item, itemIndex) => (
                      <div key={itemIndex} className="flex gap-1.5">
                        <Input placeholder="Title" value={item.title} onChange={(e) => setSections(list.map((entry) => entry.id === section.id ? { ...entry, config: { ...entry.config, items: (entry.config.items ?? []).map((old, i) => i === itemIndex ? { ...old, title: e.target.value } : old) } } : entry))} />
                        <Input placeholder="Body" value={item.body} onChange={(e) => setSections(list.map((entry) => entry.id === section.id ? { ...entry, config: { ...entry.config, items: (entry.config.items ?? []).map((old, i) => i === itemIndex ? { ...old, body: e.target.value } : old) } } : entry))} />
                        <button type="button" className="text-[var(--danger)]" onClick={() => setSections(list.map((entry) => entry.id === section.id ? { ...entry, config: { ...entry.config, items: (entry.config.items ?? []).filter((_, i) => i !== itemIndex) } } : entry))}><Trash2 size={14} /></button>
                      </div>
                    ))}
                    {(section.config.items ?? []).length < 8 ? <Button size="sm" variant="ghost" onClick={() => setSections(list.map((entry) => entry.id === section.id ? { ...entry, config: { ...entry.config, items: [...(entry.config.items ?? []), { title: "", body: "" }] } } : entry))}><Plus size={13} /> Add a point</Button> : null}
                  </div>
                ) : null}
              </section>
            ))}
          </div>
        </div>
      )}
    </ConsolePage>
  );
}

/** Swaps two rows without ever leaving a hole, even with strict index checks. */
function swap(list: SectionRow[], a: number, b: number): SectionRow[] {
  const first = list[a];
  const second = list[b];
  if (!first || !second) return list;
  const next = [...list];
  next[a] = second;
  next[b] = first;
  return next;
}
