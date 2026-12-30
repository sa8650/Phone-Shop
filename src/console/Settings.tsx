import { useEffect, useState } from "react";
import { Link } from "react-router";
import { get, put, post, del } from "../lib/api";
import { useAsync } from "../lib/hooks";
import { useSession } from "../lib/session";
import { useToast } from "../lib/toast";
import { money, dateOnly, dateTime } from "../lib/format";
import { ImageUploader, Alert, Button, ErrorNote, Field, Input, Loading, Modal, Select, Switch, Textarea, cx } from "../components/ui";
import { ConsolePage } from "./shell";
import { DEFAULT_SITE_SETTINGS, type ShopSettings, type SiteSettings } from "../../shared/settings";

type Tab = "identity" | "appearance" | "navigation" | "seo" | "email" | "general" | "business" | "pricing" | "payments" | "delivery" | "inventory" | "orders" | "afterSales" | "policyNotes" | "zones";

const TABS: { id: Tab; label: string; group: "site" | "shop" | "delivery" }[] = [
  { id: "identity", label: "Identity", group: "site" }, { id: "appearance", label: "Colours & layout", group: "site" },
  { id: "navigation", label: "Navigation", group: "site" }, { id: "seo", label: "Search & SEO", group: "site" },
  { id: "email", label: "Email", group: "site" }, { id: "general", label: "Opening hours & mode", group: "site" },
  { id: "business", label: "Business details", group: "shop" }, { id: "pricing", label: "Pricing & tax", group: "shop" },
  { id: "payments", label: "Payments", group: "shop" }, { id: "delivery", label: "Delivery", group: "shop" },
  { id: "inventory", label: "Inventory", group: "shop" }, { id: "orders", label: "Orders & invoices", group: "shop" },
  { id: "afterSales", label: "Warranty & returns", group: "shop" }, { id: "policyNotes", label: "Short policy notes", group: "shop" },
  { id: "zones", label: "Delivery zones", group: "delivery" },
];

interface SitePayload { site: SiteSettings; email: { provider: string; sender: string; message: string }; brandEmailMissing: boolean }
interface ShopPayload { shop: ShopSettings; zones: ZoneRow[]; pendingMigrations: string[] }
interface ZoneRow { id: string; name: string; division: string; district: string; fee_minor: number; free_over_minor: number | null; min_days: number; max_days: number; instructions: string; position: number; is_active: number }

/** The shipped title is a default, not a value the administrator chose; show it as a placeholder. */
const shippedTitle = (value: string): string =>
  value.trim() === DEFAULT_SITE_SETTINGS.seo.defaultTitle ? "" : value;

export function SettingsPage() {
  const [tab, setTab] = useState<Tab>("identity");
  const site = useAsync<SitePayload>((signal) => get("/admin/settings/site", signal), []);
  const shop = useAsync<ShopPayload>((signal) => get("/admin/settings/shop", signal), []);
  const { push } = useToast();
  // Saving a name, logo or colour must update this console and the tab immediately, not on reload.
  const { refresh: refreshSession } = useSession();
  const [siteDraft, setSiteDraft] = useState<SiteSettings | null>(null);
  const [shopDraft, setShopDraft] = useState<ShopSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (site.data && !siteDraft) setSiteDraft(site.data.site); }, [site.data, siteDraft]);
  useEffect(() => { if (shop.data && !shopDraft) setShopDraft(shop.data.shop); }, [shop.data, shopDraft]);

  const saveSite = async (sections: (keyof SiteSettings)[]) => {
    if (!siteDraft) return;
    setBusy(true); setError(null);
    try {
      await put("/admin/settings/site", Object.fromEntries(sections.map((section) => [section, siteDraft[section]])));
      push("Site settings saved"); site.reload(); await refreshSession();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not save the settings."); }
    finally { setBusy(false); }
  };
  const saveShop = async (sections: (keyof ShopSettings)[]) => {
    if (!shopDraft) return;
    setBusy(true); setError(null);
    try {
      await put("/admin/settings/shop", Object.fromEntries(sections.map((section) => [section, shopDraft[section]])));
      push("Shop settings saved"); shop.reload(); await refreshSession();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not save the settings."); }
    finally { setBusy(false); }
  };

  const activeTab = TABS.find((item) => item.id === tab)!;
  const saveCurrent = () => {
    if (activeTab.group === "site") return saveSite([tab as keyof SiteSettings]);
    if (activeTab.group === "shop") return saveShop([tab as keyof ShopSettings]);
  };

  return (
    <ConsolePage title="Settings" intro="Every change here is used by the shop on the next request. Nothing needs a deploy." actions={
      <>{tab !== "zones" ? <Button size="sm" loading={busy} onClick={() => void saveCurrent()}>Save this section</Button> : null}<Link to="/" className="btn btn-ghost btn-sm">View the shop</Link></>
    }>
      <div className="mb-4 flex flex-wrap gap-1">
        {TABS.map((item) => (
          <button key={item.id} className={cx("chip", tab === item.id ? "chip-ink" : "")} onClick={() => setTab(item.id)}>{item.label}</button>
        ))}
      </div>
      {error ? <div className="mb-3"><Alert tone="danger" title="Not saved">{error}</Alert></div> : null}
      {site.error ? <ErrorNote error={site.error} /> : null}
      {shop.error ? <ErrorNote error={shop.error} /> : null}
      {(site.loading && !siteDraft) || (shop.loading && !shopDraft) ? <Loading rows={5} /> : null}
      {siteDraft ? (
        <div className="max-w-3xl space-y-3">
          {tab === "identity" ? (
            <section className="card space-y-3 p-4">
              <h2 className="display text-lg">The shop's name</h2>
              <Field label="Shop name" htmlFor="id-name"><Input id="id-name" value={siteDraft.identity.siteName} onChange={(e) => setSiteDraft({ ...siteDraft, identity: { ...siteDraft.identity, siteName: e.target.value } })} /></Field>
              <Field label="Tagline" optional htmlFor="id-tag"><Input id="id-tag" value={siteDraft.identity.tagline} onChange={(e) => setSiteDraft({ ...siteDraft, identity: { ...siteDraft.identity, tagline: e.target.value } })} /></Field>
              <p className="text-xs text-[var(--muted)]">Logos are stored once and reused by the header, invoices and social previews.</p>
              <div className="grid gap-3 sm:grid-cols-3">
                <ImageUploader purpose="branding" images={siteDraft.identity.logoAssetId ? [{ assetId: siteDraft.identity.logoAssetId, url: `/api/media/asset/${siteDraft.identity.logoAssetId}`, alt: "Logo" }] : []} onChange={(images) => setSiteDraft({ ...siteDraft, identity: { ...siteDraft.identity, logoAssetId: images[0]?.assetId ?? "" } })} max={1} label="Logo" />
                <ImageUploader purpose="branding" images={siteDraft.identity.faviconAssetId ? [{ assetId: siteDraft.identity.faviconAssetId, url: `/api/media/asset/${siteDraft.identity.faviconAssetId}`, alt: "Favicon" }] : []} onChange={(images) => setSiteDraft({ ...siteDraft, identity: { ...siteDraft.identity, faviconAssetId: images[0]?.assetId ?? "" } })} max={1} label="Favicon" />
                <ImageUploader purpose="branding" images={siteDraft.identity.appIconAssetId ? [{ assetId: siteDraft.identity.appIconAssetId, url: `/api/media/asset/${siteDraft.identity.appIconAssetId}`, alt: "App icon" }] : []} onChange={(images) => setSiteDraft({ ...siteDraft, identity: { ...siteDraft.identity, appIconAssetId: images[0]?.assetId ?? "" } })} max={1} label="App icon" />
              </div>
            </section>
          ) : null}

          {tab === "appearance" ? (
            <section className="card space-y-3 p-4">
              <h2 className="display text-lg">Colours and shape</h2>
              <p className="text-xs text-[var(--muted)]">These flow into every page, invoice and email. The accent is used sparingly, which is what makes it work.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {(["brandColor", "accentColor", "inkColor", "paperColor"] as const).map((key) => (
                  <Field key={key} label={key === "brandColor" ? "Brand" : key === "accentColor" ? "Accent" : key === "inkColor" ? "Ink (text)" : "Paper (page)"} htmlFor={`ap-${key}`}>
                    <div className="flex gap-2"><Input id={`ap-${key}`} value={siteDraft.appearance[key]} onChange={(e) => setSiteDraft({ ...siteDraft, appearance: { ...siteDraft.appearance, [key]: e.target.value } })} /><input type="color" value={siteDraft.appearance[key]} onChange={(e) => setSiteDraft({ ...siteDraft, appearance: { ...siteDraft.appearance, [key]: e.target.value } })} className="h-9 w-12 rounded border border-[var(--line)]" aria-label={`Pick ${key}`} /></div>
                  </Field>
                ))}
                <Field label="Corner radius" htmlFor="ap-radius"><Input id="ap-radius" value={String(siteDraft.appearance.cornerRadius)} onChange={(e) => setSiteDraft({ ...siteDraft, appearance: { ...siteDraft.appearance, cornerRadius: Number(e.target.value.replace(/[^\d]/g, "") || 0) } })} /></Field>
                <Field label="Header layout" htmlFor="ap-header"><Select id="ap-header" value={siteDraft.appearance.headerLayout} onChange={(e) => setSiteDraft({ ...siteDraft, appearance: { ...siteDraft.appearance, headerLayout: e.target.value as "split" | "centered" } })}><option value="split">Split</option><option value="centered">Centered</option></Select></Field>
                <Field label="Footer tone" htmlFor="ap-footer"><Select id="ap-footer" value={siteDraft.appearance.footerTone} onChange={(e) => setSiteDraft({ ...siteDraft, appearance: { ...siteDraft.appearance, footerTone: e.target.value as "dark" | "light" } })}><option value="dark">Dark</option><option value="light">Light</option></Select></Field>
                <div className="flex items-end pb-2"><Switch checked={siteDraft.appearance.showConditionBadges} onChange={(checked) => setSiteDraft({ ...siteDraft, appearance: { ...siteDraft.appearance, showConditionBadges: checked } })} label="Show condition badges" /></div>
              </div>
            </section>
          ) : null}

          {tab === "navigation" ? (
            <section className="card space-y-3 p-4">
              <h2 className="display text-lg">Menus</h2>
              {(["header", "footer"] as const).map((where) => (
                <div key={where}>
                  <div className="flex items-center justify-between"><p className="text-sm font-semibold capitalize">{where} links</p><Button size="sm" variant="ghost" onClick={() => setSiteDraft({ ...siteDraft, navigation: { ...siteDraft.navigation, [where]: [...siteDraft.navigation[where], { label: "", href: "" }] } })}>Add link</Button></div>
                  <div className="mt-1 space-y-1.5">
                    {siteDraft.navigation[where].map((link, index) => (
                      <div key={index} className="flex gap-1.5">
                        <Input placeholder="Label" value={link.label} onChange={(e) => setSiteDraft({ ...siteDraft, navigation: { ...siteDraft.navigation, [where]: siteDraft.navigation[where].map((old, i) => i === index ? { ...old, label: e.target.value } : old) } })} />
                        <Input placeholder="/shop" value={link.href} onChange={(e) => setSiteDraft({ ...siteDraft, navigation: { ...siteDraft.navigation, [where]: siteDraft.navigation[where].map((old, i) => i === index ? { ...old, href: e.target.value } : old) } })} />
                        <button className="text-xs text-[var(--danger)]" onClick={() => setSiteDraft({ ...siteDraft, navigation: { ...siteDraft.navigation, [where]: siteDraft.navigation[where].filter((_, i) => i !== index) } })}>Remove</button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
              <h3 className="display pt-2 text-base">Announcement bar</h3>
              <Switch checked={siteDraft.navigation.announcement.enabled} onChange={(checked) => setSiteDraft({ ...siteDraft, navigation: { ...siteDraft.navigation, announcement: { ...siteDraft.navigation.announcement, enabled: checked } } })} label="Show the announcement bar" />
              <Field label="Text" htmlFor="nav-ann"><Input id="nav-ann" value={siteDraft.navigation.announcement.text} onChange={(e) => setSiteDraft({ ...siteDraft, navigation: { ...siteDraft.navigation, announcement: { ...siteDraft.navigation.announcement, text: e.target.value } } })} /></Field>
            </section>
          ) : null}

          {tab === "seo" ? (
            <section className="card space-y-3 p-4">
              <h2 className="display text-lg">How search engines see the shop</h2>
              <Field label="Default title" hint="Leave empty to use the shop name, so renaming the shop also renames the browser tab." htmlFor="seo-title"><Input id="seo-title" value={shippedTitle(siteDraft.seo.defaultTitle)} placeholder={siteDraft.identity.siteName || "Shop name"} onChange={(e) => setSiteDraft({ ...siteDraft, seo: { ...siteDraft.seo, defaultTitle: e.target.value } })} /></Field>
              <Field label="Default description" htmlFor="seo-desc"><Textarea id="seo-desc" value={siteDraft.seo.defaultDescription} onChange={(e) => setSiteDraft({ ...siteDraft, seo: { ...siteDraft.seo, defaultDescription: e.target.value } })} rows={3} /></Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Title suffix" optional hint="Defaults to the shop name." htmlFor="seo-suffix"><Input id="seo-suffix" value={siteDraft.seo.titleSuffix === "Voltra" ? "" : siteDraft.seo.titleSuffix} placeholder={siteDraft.identity.siteName || "Shop name"} onChange={(e) => setSiteDraft({ ...siteDraft, seo: { ...siteDraft.seo, titleSuffix: e.target.value } })} /></Field>
                <Field label="Organization name" optional htmlFor="seo-org"><Input id="seo-org" value={siteDraft.seo.organizationName} onChange={(e) => setSiteDraft({ ...siteDraft, seo: { ...siteDraft.seo, organizationName: e.target.value } })} /></Field>
                <Field label="X (Twitter) handle" optional htmlFor="seo-tw"><Input id="seo-tw" value={siteDraft.seo.twitterHandle} onChange={(e) => setSiteDraft({ ...siteDraft, seo: { ...siteDraft.seo, twitterHandle: e.target.value } })} /></Field>
                <Field label="Google verification" optional htmlFor="seo-gv"><Input id="seo-gv" value={siteDraft.seo.googleVerification} onChange={(e) => setSiteDraft({ ...siteDraft, seo: { ...siteDraft.seo, googleVerification: e.target.value } })} /></Field>
              </div>
              <Switch checked={siteDraft.seo.allowIndexing} onChange={(checked) => setSiteDraft({ ...siteDraft, seo: { ...siteDraft.seo, allowIndexing: checked } })} label="Allow search engines to index the shop" />
              <Switch checked={siteDraft.seo.sitemapEnabled} onChange={(checked) => setSiteDraft({ ...siteDraft, seo: { ...siteDraft.seo, sitemapEnabled: checked } })} label="Publish a sitemap" />
              <p className="text-xs text-[var(--muted)]">Turning indexing off is honest during a rebuild: robots.txt asks crawlers to stay away and the console stays closed to them either way.</p>
            </section>
          ) : null}

          {tab === "email" ? (
            <section className="card space-y-3 p-4">
              <h2 className="display text-lg">Email</h2>
              <Alert tone={site.data?.brandEmailMissing ? "warn" : "ok"}>{site.data?.email.message ?? "Checking the mail provider…"}</Alert>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Sender name" htmlFor="em-name"><Input id="em-name" value={siteDraft.email.senderName} onChange={(e) => setSiteDraft({ ...siteDraft, email: { ...siteDraft.email, senderName: e.target.value } })} /></Field>
                <Field label="Sender address" htmlFor="em-mail" hint="Must be verified in Brevo."><Input id="em-mail" type="email" value={siteDraft.email.senderEmail} onChange={(e) => setSiteDraft({ ...siteDraft, email: { ...siteDraft.email, senderEmail: e.target.value } })} /></Field>
              </div>
              <EmailTest />
              <EmailLog />
            </section>
          ) : null}

          {tab === "general" ? (
            <section className="card space-y-3 p-4">
              <h2 className="display text-lg">Opening hours and shop mode</h2>
              <Switch checked={siteDraft.general.maintenanceMode} onChange={(checked) => setSiteDraft({ ...siteDraft, general: { ...siteDraft.general, maintenanceMode: checked } })} label="Maintenance mode — the storefront shows a notice" />
              <Field label="Maintenance message" htmlFor="gen-mm"><Textarea id="gen-mm" value={siteDraft.general.maintenanceMessage} onChange={(e) => setSiteDraft({ ...siteDraft, general: { ...siteDraft.general, maintenanceMessage: e.target.value } })} rows={2} /></Field>
              <Switch checked={siteDraft.general.signupEnabled} onChange={(checked) => setSiteDraft({ ...siteDraft, general: { ...siteDraft.general, signupEnabled: checked } })} label="Allow new customer accounts" />
              <Switch checked={siteDraft.general.emailVerificationRequired} onChange={(checked) => setSiteDraft({ ...siteDraft, general: { ...siteDraft.general, emailVerificationRequired: checked } })} label="Require email verification" />
            </section>
          ) : null}
        </div>
      ) : null}

      {shopDraft ? (
        <div className="max-w-3xl space-y-3">
          {tab === "business" ? (
            <section className="card space-y-3 p-4">
              <h2 className="display text-lg">Business details</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {(["legalName", "phone", "supportEmail", "openingHours", "serviceHours", "tradeLicense", "binVat"] as const).map((key) => (
                  <Field key={key} label={key === "legalName" ? "Registered name" : key === "binVat" ? "BIN or VAT number" : key.charAt(0).toUpperCase() + key.slice(1).replace(/([A-Z])/g, " $1")} htmlFor={`biz-${key}`}><Input id={`biz-${key}`} value={shopDraft.business[key]} onChange={(e) => setShopDraft({ ...shopDraft, business: { ...shopDraft.business, [key]: e.target.value } })} /></Field>
                ))}
              </div>
              <Field label="Address" htmlFor="biz-address"><Textarea id="biz-address" value={shopDraft.business.address} onChange={(e) => setShopDraft({ ...shopDraft, business: { ...shopDraft.business, address: e.target.value } })} rows={2} /></Field>
              <p className="text-xs text-[var(--muted)]">These details appear on invoices and the contact page. Keep them exactly as they are on the trade licence.</p>
            </section>
          ) : null}

          {tab === "pricing" ? (
            <section className="card space-y-3 p-4">
              <h2 className="display text-lg">Money</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Currency symbol" htmlFor="pr-sym"><Input id="pr-sym" value={shopDraft.pricing.currencySymbol} onChange={(e) => setShopDraft({ ...shopDraft, pricing: { ...shopDraft.pricing, currencySymbol: e.target.value } })} /></Field>
                <Field label="Decimals" htmlFor="pr-dec"><Select id="pr-dec" value={String(shopDraft.pricing.decimals)} onChange={(e) => setShopDraft({ ...shopDraft, pricing: { ...shopDraft.pricing, decimals: Number(e.target.value) as 0 | 2 } })}><option value="0">No decimals</option><option value="2">Two decimals</option></Select></Field>
              </div>
              <Switch checked={shopDraft.pricing.taxEnabled} onChange={(checked) => setShopDraft({ ...shopDraft, pricing: { ...shopDraft.pricing, taxEnabled: checked } })} label="Charge tax" />
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Tax label" htmlFor="pr-label"><Input id="pr-label" value={shopDraft.pricing.taxLabel} onChange={(e) => setShopDraft({ ...shopDraft, pricing: { ...shopDraft.pricing, taxLabel: e.target.value } })} /></Field>
                <Field label="Tax percent" htmlFor="pr-percent"><Input id="pr-percent" value={String(shopDraft.pricing.taxPercent)} onChange={(e) => setShopDraft({ ...shopDraft, pricing: { ...shopDraft.pricing, taxPercent: Number(e.target.value.replace(/[^\d.]/g, "") || 0) } })} /></Field>
              </div>
              <Switch checked={shopDraft.pricing.taxIncluded} onChange={(checked) => setShopDraft({ ...shopDraft, pricing: { ...shopDraft.pricing, taxIncluded: checked } })} label="Prices already include tax" />
            </section>
          ) : null}

          {tab === "payments" ? (
            <section className="card space-y-3 p-4">
              <h2 className="display text-lg">Payment methods</h2>
              {(["cod", "bkash", "nagad", "rocket", "bank"] as const).map((method) => (
                <div key={method} className="rounded border border-[var(--line)] p-3">
                  <Switch checked={shopDraft.payments[method].enabled} onChange={(checked) => setShopDraft({ ...shopDraft, payments: { ...shopDraft.payments, [method]: { ...shopDraft.payments[method], enabled: checked } } })} label={method === "cod" ? "Cash on delivery" : method === "bank" ? "Bank transfer" : method.toUpperCase()} />
                  <div className="mt-2"><Field label="Instructions shown at checkout" htmlFor={`pay-${method}`}><Textarea id={`pay-${method}`} value={shopDraft.payments[method].instructions} onChange={(e) => setShopDraft({ ...shopDraft, payments: { ...shopDraft.payments, [method]: { ...shopDraft.payments[method], instructions: e.target.value } } })} rows={2} /></Field></div>
                  {method !== "cod" && method !== "bank" ? (
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <Field label="Account number" htmlFor={`acct-${method}`}><Input id={`acct-${method}`} value={shopDraft.payments[method].accountNumber} onChange={(e) => setShopDraft({ ...shopDraft, payments: { ...shopDraft.payments, [method]: { ...shopDraft.payments[method], accountNumber: e.target.value } } })} /></Field>
                      <Field label="Account type" htmlFor={`type-${method}`}><Select id={`type-${method}`} value={shopDraft.payments[method].accountType} onChange={(e) => setShopDraft({ ...shopDraft, payments: { ...shopDraft.payments, [method]: { ...shopDraft.payments[method], accountType: e.target.value as "Personal" | "Agent" | "Merchant" } } })}><option value="Personal">Personal</option><option value="Agent">Agent</option><option value="Merchant">Merchant</option></Select></Field>
                    </div>
                  ) : null}
                </div>
              ))}
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Advance mode" htmlFor="pay-advance"><Select id="pay-advance" value={shopDraft.payments.cod.advanceMode} onChange={(e) => setShopDraft({ ...shopDraft, payments: { ...shopDraft.payments, cod: { ...shopDraft.payments.cod, advanceMode: e.target.value as "none" | "delivery_charge" | "full" | "custom" } } })}><option value="none">No advance</option><option value="delivery_charge">Delivery charge only</option><option value="full">Full payment</option><option value="custom">A set amount</option></Select></Field>
                <Field label="Smallest advance share (%)" htmlFor="pay-partial"><Input id="pay-partial" value={String(shopDraft.payments.partialAdvanceMinPercent)} onChange={(e) => setShopDraft({ ...shopDraft, payments: { ...shopDraft.payments, partialAdvanceMinPercent: Number(e.target.value.replace(/[^\d]/g, "") || 1) } })} /></Field>
              </div>
              <Switch checked={shopDraft.payments.allowCustomerPaymentProof} onChange={(checked) => setShopDraft({ ...shopDraft, payments: { ...shopDraft.payments, allowCustomerPaymentProof: checked } })} label="Let customers upload a payment proof" />
            </section>
          ) : null}

          {tab === "delivery" ? (
            <section className="card space-y-3 p-4">
              <h2 className="display text-lg">Delivery</h2>
              <Switch checked={shopDraft.delivery.pickupEnabled} onChange={(checked) => setShopDraft({ ...shopDraft, delivery: { ...shopDraft.delivery, pickupEnabled: checked } })} label="Allow store pickup" />
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Pickup location" htmlFor="dl-loc"><Input id="dl-loc" value={shopDraft.delivery.pickupLocation} onChange={(e) => setShopDraft({ ...shopDraft, delivery: { ...shopDraft.delivery, pickupLocation: e.target.value } })} /></Field>
                <Field label="Pickup hours" htmlFor="dl-hours"><Input id="dl-hours" value={shopDraft.delivery.pickupHours} onChange={(e) => setShopDraft({ ...shopDraft, delivery: { ...shopDraft.delivery, pickupHours: e.target.value } })} /></Field>
                <Field label="Fastest delivery (days)" htmlFor="dl-min"><Input id="dl-min" value={String(shopDraft.delivery.estimateMinDays)} onChange={(e) => setShopDraft({ ...shopDraft, delivery: { ...shopDraft.delivery, estimateMinDays: Number(e.target.value.replace(/[^\d]/g, "") || 0) } })} /></Field>
                <Field label="Slowest delivery (days)" htmlFor="dl-max"><Input id="dl-max" value={String(shopDraft.delivery.estimateMaxDays)} onChange={(e) => setShopDraft({ ...shopDraft, delivery: { ...shopDraft.delivery, estimateMaxDays: Number(e.target.value.replace(/[^\d]/g, "") || 0) } })} /></Field>
              </div>
              <Field label="Courier instructions" optional htmlFor="dl-courier"><Textarea id="dl-courier" value={shopDraft.delivery.courierInstructions} onChange={(e) => setShopDraft({ ...shopDraft, delivery: { ...shopDraft.delivery, courierInstructions: e.target.value } })} rows={2} /></Field>
            </section>
          ) : null}

          {tab === "inventory" ? (
            <section className="card space-y-3 p-4">
              <h2 className="display text-lg">Inventory rules</h2>
              <Field label="Low stock threshold" htmlFor="inv-low"><Input id="inv-low" value={String(shopDraft.inventory.lowStockThreshold)} onChange={(e) => setShopDraft({ ...shopDraft, inventory: { ...shopDraft.inventory, lowStockThreshold: Number(e.target.value.replace(/[^\d]/g, "") || 0) } })} /></Field>
              <Switch checked={shopDraft.inventory.reserveOnOrder} onChange={(checked) => setShopDraft({ ...shopDraft, inventory: { ...shopDraft.inventory, reserveOnOrder: checked } })} label="Reserve stock when an order is placed" />
              <Switch checked={shopDraft.inventory.allowBackorder} onChange={(checked) => setShopDraft({ ...shopDraft, inventory: { ...shopDraft.inventory, allowBackorder: checked } })} label="Allow orders beyond available stock" />
              <Field label="Out-of-stock products" htmlFor="inv-oos"><Select id="inv-oos" value={shopDraft.inventory.outOfStockBehavior} onChange={(e) => setShopDraft({ ...shopDraft, inventory: { ...shopDraft.inventory, outOfStockBehavior: e.target.value as "show" | "hide" } })}><option value="show">Show them, marked out of stock</option><option value="hide">Hide them</option></Select></Field>
            </section>
          ) : null}

          {tab === "orders" ? (
            <section className="card space-y-3 p-4">
              <h2 className="display text-lg">Orders and invoices</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Order prefix" htmlFor="or-prefix"><Input id="or-prefix" value={shopDraft.orders.orderPrefix} onChange={(e) => setShopDraft({ ...shopDraft, orders: { ...shopDraft.orders, orderPrefix: e.target.value.toUpperCase() } })} /></Field>
                <Field label="Invoice prefix" htmlFor="or-inv"><Input id="or-inv" value={shopDraft.orders.invoicePrefix} onChange={(e) => setShopDraft({ ...shopDraft, orders: { ...shopDraft.orders, invoicePrefix: e.target.value.toUpperCase() } })} /></Field>
                <Field label="Next invoice number" htmlFor="or-next"><Input id="or-next" value={String(shopDraft.orders.nextInvoiceNumber)} onChange={(e) => setShopDraft({ ...shopDraft, orders: { ...shopDraft.orders, nextInvoiceNumber: Number(e.target.value.replace(/[^\d]/g, "") || 1) } })} /></Field>
              </div>
              <Field label="Invoice note" htmlFor="or-note"><Textarea id="or-note" value={shopDraft.orders.invoiceNote} onChange={(e) => setShopDraft({ ...shopDraft, orders: { ...shopDraft.orders, invoiceNote: e.target.value } })} rows={2} /></Field>
              <Field label="Packing slip note" htmlFor="or-slip"><Input id="or-slip" value={shopDraft.orders.packingSlipNote} onChange={(e) => setShopDraft({ ...shopDraft, orders: { ...shopDraft.orders, packingSlipNote: e.target.value } })} /></Field>
              <Switch checked={shopDraft.orders.allowCustomerCancel} onChange={(checked) => setShopDraft({ ...shopDraft, orders: { ...shopDraft.orders, allowCustomerCancel: checked } })} label="Allow customers to cancel before dispatch" />
            </section>
          ) : null}

          {tab === "afterSales" ? (
            <section className="card space-y-3 p-4">
              <h2 className="display text-lg">Warranty and returns</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="New product warranty (months)" htmlFor="as-new"><Input id="as-new" value={String(shopDraft.afterSales.newWarrantyMonths)} onChange={(e) => setShopDraft({ ...shopDraft, afterSales: { ...shopDraft.afterSales, newWarrantyMonths: Number(e.target.value.replace(/[^\d]/g, "") || 0) } })} /></Field>
                <Field label="Used device warranty (days)" htmlFor="as-used"><Input id="as-used" value={String(shopDraft.afterSales.usedWarrantyDays)} onChange={(e) => setShopDraft({ ...shopDraft, afterSales: { ...shopDraft.afterSales, usedWarrantyDays: Number(e.target.value.replace(/[^\d]/g, "") || 0) } })} /></Field>
                <Field label="Accessory warranty (days)" htmlFor="as-acc"><Input id="as-acc" value={String(shopDraft.afterSales.accessoryWarrantyDays)} onChange={(e) => setShopDraft({ ...shopDraft, afterSales: { ...shopDraft.afterSales, accessoryWarrantyDays: Number(e.target.value.replace(/[^\d]/g, "") || 0) } })} /></Field>
                <Field label="Return window (days)" htmlFor="as-ret"><Input id="as-ret" value={String(shopDraft.afterSales.returnWindowDays)} onChange={(e) => setShopDraft({ ...shopDraft, afterSales: { ...shopDraft.afterSales, returnWindowDays: Number(e.target.value.replace(/[^\d]/g, "") || 0) } })} /></Field>
                <Field label="Replacement within (days)" htmlFor="as-rep"><Input id="as-rep" value={String(shopDraft.afterSales.replacementWithinDays)} onChange={(e) => setShopDraft({ ...shopDraft, afterSales: { ...shopDraft.afterSales, replacementWithinDays: Number(e.target.value.replace(/[^\d]/g, "") || 0) } })} /></Field>
              </div>
              <Switch checked={shopDraft.afterSales.allowChangeOfMind} onChange={(checked) => setShopDraft({ ...shopDraft, afterSales: { ...shopDraft.afterSales, allowChangeOfMind: checked } })} label="Accept returns when the customer simply changed their mind" />
              <Field label="Refund method" htmlFor="as-method"><Textarea id="as-method" value={shopDraft.afterSales.refundMethod} onChange={(e) => setShopDraft({ ...shopDraft, afterSales: { ...shopDraft.afterSales, refundMethod: e.target.value } })} rows={2} /></Field>
              <Field label="How to make a warranty claim" htmlFor="as-claim"><Textarea id="as-claim" value={shopDraft.afterSales.warrantyClaimInstructions} onChange={(e) => setShopDraft({ ...shopDraft, afterSales: { ...shopDraft.afterSales, warrantyClaimInstructions: e.target.value } })} rows={3} /></Field>
            </section>
          ) : null}

          {tab === "policyNotes" ? (
            <section className="card space-y-3 p-4">
              <h2 className="display text-lg">Short policy notes</h2>
              <p className="text-xs text-[var(--muted)]">These appear on product pages and at checkout. The long versions live in Pages.</p>
              {(["delivery", "payment", "warranty", "returns", "service"] as const).map((key) => (
                <Field key={key} label={key.charAt(0).toUpperCase() + key.slice(1)} htmlFor={`pn-${key}`}><Textarea id={`pn-${key}`} value={shopDraft.policyNotes[key]} onChange={(e) => setShopDraft({ ...shopDraft, policyNotes: { ...shopDraft.policyNotes, [key]: e.target.value } })} rows={2} /></Field>
              ))}
            </section>
          ) : null}
        </div>
      ) : null}

      {tab === "zones" && shop.data ? <ZonesEditor zones={shop.data.zones} onChanged={shop.reload} /> : null}
    </ConsolePage>
  );
}

function EmailTest() {
  const { push } = useToast();
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="rounded border border-[var(--line)] p-3">
      <p className="text-sm font-semibold">Send a test email</p>
      <p className="text-xs text-[var(--muted)]">One real message through Brevo. If it does not arrive, the problem is the sender address, not the code.</p>
      <div className="mt-2 flex gap-2"><Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="Leave empty to send to yourself" /><Button size="sm" loading={busy} onClick={async () => {
        setBusy(true);
        try { const result = await post<{ to: string }>("/admin/settings/email/test", { to }); push(`Test sent to ${result.to}`); }
        catch (err) { push(err instanceof Error ? err.message : "The test failed.", "error"); }
        finally { setBusy(false); }
      }}>Send</Button></div>
    </div>
  );
}

function EmailLog() {
  const { data } = useAsync<{ logs: { id: string; to_email: string; template: string; subject: string; status: string; error: string; created_at: number }[] }>((signal) => get("/admin/email-log", signal), []);
  if (!data?.logs.length) return null;
  return (
    <div className="rounded border border-[var(--line)] p-3">
      <p className="text-sm font-semibold">Recent emails</p>
      <ul className="mt-1 divide-y divide-[var(--line)] text-xs">
        {data.logs.slice(0, 10).map((log) => (
          <li key={log.id} className="flex items-center justify-between gap-2 py-1.5"><div className="min-w-0"><p className="truncate">{log.subject}</p><p className="text-[var(--muted)]">{log.to_email} · {log.template} · {dateTime(log.created_at)}</p>{log.error ? <p className="text-[var(--danger)]">{log.error}</p> : null}</div><span className={cx("chip", log.status === "sent" ? "" : "chip-danger")}>{log.status}</span></li>
        ))}
      </ul>
    </div>
  );
}

function ZonesEditor({ zones, onChanged }: { zones: ZoneRow[]; onChanged: () => void }) {
  const { push } = useToast();
  const [editing, setEditing] = useState<ZoneRow | "new" | null>(null);
  return (
    <div className="max-w-3xl space-y-2">
      {!zones.length ? <Alert tone="warn" title="No delivery zones yet">Checkout cannot take a courier order until at least one zone exists. Add "Dhaka city" and "Everywhere else", or set the shop to pickup only.</Alert> : null}
      <div className="flex items-center justify-between"><p className="text-sm text-[var(--muted)]">The fee and estimate the customer sees is chosen by district, then by these zones in order.</p><Button size="sm" onClick={() => setEditing("new")}>New zone</Button></div>
      {zones.map((zone) => (
        <div key={zone.id} className="card flex flex-wrap items-center justify-between gap-2 p-3">
          <div><p className="text-sm font-semibold">{zone.name} {zone.is_active ? "" : <span className="text-xs text-[var(--muted)]">· off</span>}</p><p className="text-xs text-[var(--muted)]">{zone.district || "Any district"} · {money(zone.fee_minor)} · {zone.min_days}–{zone.max_days} days{zone.free_over_minor ? ` · free over ${money(zone.free_over_minor)}` : ""}</p></div>
          <div className="flex gap-2 text-xs"><button className="link" onClick={() => setEditing(zone)}>Edit</button><button className="text-[var(--muted)] hover:text-[var(--danger)]" onClick={async () => { if (!confirm(`Delete ${zone.name}?`)) return; try { await del(`/admin/zones/${zone.id}`); push("Zone deleted"); onChanged(); } catch (err) { push(err instanceof Error ? err.message : "Could not delete it.", "error"); } }}>Delete</button></div>
        </div>
      ))}
      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={editing === "new" ? "New delivery zone" : "Edit zone"}>{editing ? <ZoneForm zone={editing === "new" ? null : editing} onDone={() => { setEditing(null); onChanged(); }} /> : null}</Modal>
    </div>
  );
}

function ZoneForm({ zone, onDone }: { zone: ZoneRow | null; onDone: () => void }) {
  const { push } = useToast();
  const [form, setForm] = useState({
    name: zone?.name ?? "", district: zone?.district ?? "", fee: String((zone?.fee_minor ?? 0) / 100),
    freeOver: zone?.free_over_minor ? String(zone.free_over_minor / 100) : "", minDays: zone?.min_days ?? 1, maxDays: zone?.max_days ?? 3,
    instructions: zone?.instructions ?? "", position: zone?.position ?? 0, isActive: zone ? Boolean(zone.is_active) : true,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="Name" htmlFor="z-name"><Input id="z-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Dhaka city" /></Field>
        <Field label="District" optional htmlFor="z-district" hint="Empty means everywhere else."><Input id="z-district" value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })} /></Field>
        <Field label="Fee in taka" htmlFor="z-fee"><Input id="z-fee" value={form.fee} onChange={(e) => setForm({ ...form, fee: e.target.value })} inputMode="decimal" /></Field>
        <Field label="Free over" optional htmlFor="z-free"><Input id="z-free" value={form.freeOver} onChange={(e) => setForm({ ...form, freeOver: e.target.value })} inputMode="decimal" /></Field>
        <Field label="Fastest (days)" htmlFor="z-min"><Input id="z-min" value={String(form.minDays)} onChange={(e) => setForm({ ...form, minDays: Number(e.target.value.replace(/[^\d]/g, "") || 0) })} /></Field>
        <Field label="Slowest (days)" htmlFor="z-max"><Input id="z-max" value={String(form.maxDays)} onChange={(e) => setForm({ ...form, maxDays: Number(e.target.value.replace(/[^\d]/g, "") || 0) })} /></Field>
      </div>
      <Field label="Note shown at checkout" optional htmlFor="z-note"><Input id="z-note" value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} /></Field>
      <Switch checked={form.isActive} onChange={(checked) => setForm({ ...form, isActive: checked })} label="Active" />
      {error ? <ErrorNote error={new Error(error)} /> : null}
      <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onDone}>Cancel</Button><Button loading={busy} onClick={async () => {
        setBusy(true); setError(null);
        try {
          const payload = { name: form.name, district: form.district, fee: Math.round(Number(form.fee || 0) * 100), freeOver: form.freeOver ? Math.round(Number(form.freeOver) * 100) : null, minDays: form.minDays, maxDays: form.maxDays, instructions: form.instructions, position: form.position, isActive: form.isActive };
          if (zone) await put(`/admin/zones/${zone.id}`, payload); else await post("/admin/zones", payload);
          push("Zone saved"); onDone();
        } catch (err) { setError(err instanceof Error ? err.message : "Could not save it."); }
        finally { setBusy(false); }
      }}>Save zone</Button></div>
    </div>
  );
}

/** Health lives here because it reads every other part of the shop. */
export function HealthPage() {
  const { data, error, loading } = useAsync<{ checks: { key: string; label: string; state: string; detail: string }[]; pendingMigrations: string[]; production: boolean; counts: Record<string, number>; config: { key: string; state: string; message: string; required: boolean }[] }>((signal) => get("/admin/health", signal), []);
  return (
    <ConsolePage title="Health" intro="What the server can actually reach right now, and what still needs setting up.">
      <ErrorNote error={error} />
      {loading && !data ? <Loading rows={5} /> : !data ? null : (
        <div className="grid gap-3 lg:grid-cols-2">
          <section className="card p-4">
            <h2 className="display text-lg">Checks</h2>
            <ul className="mt-2 space-y-2">
              {data.checks.map((check) => (
                <li key={check.key} className="flex items-start gap-2">
                  <span className={cx("mt-1 size-2 shrink-0 rounded-full", check.state === "ready" ? "bg-[var(--ok)]" : check.state === "missing" ? "bg-[var(--warn)]" : "bg-[var(--danger)]")} />
                  <div><p className="text-sm font-semibold">{check.label}</p><p className="text-xs text-[var(--muted)]">{check.detail}</p></div>
                </li>
              ))}
            </ul>
          </section>
          <section className="card p-4">
            <h2 className="display text-lg">Configuration</h2>
            <ul className="mt-2 space-y-2 text-xs">
              {data.config.map((item) => <li key={item.key}><span className="mono font-semibold">{item.key}</span> <span className={cx("ml-1", item.state === "ready" ? "text-[var(--ok)]" : item.required ? "text-[var(--danger)]" : "text-[var(--muted)]")}>{item.state}</span><p className="text-[var(--muted)]">{item.message}</p></li>)}
            </ul>
            <h3 className="display mt-4 text-base">Data</h3>
            <ul className="mt-1 grid grid-cols-2 gap-1 text-xs">
              {Object.entries(data.counts).map(([key, value]) => <li key={key} className="flex justify-between border-b border-[var(--line)] py-1"><span className="text-[var(--muted)]">{key}</span><span className="tabular-nums">{value}</span></li>)}
            </ul>
            <p className="mt-3 text-xs text-[var(--muted)]">Environment: {data.production ? "production" : "development"} · last checked {dateOnly(Date.now())}</p>
          </section>
        </div>
      )}
    </ConsolePage>
  );
}

/** The audit log is deliberately boring: who did what, and when. */
export function AuditPage() {
  const [page, setPage] = useState(1);
  const { data, error, loading } = useAsync<{ items: { id: string; actor_label: string; action: string; target_type: string; target_id: string; summary: string; created_at: number }[]; total: number; pages: number; page: number }>((signal) => get(`/admin/audit?page=${page}`, signal), [page]);
  return (
    <ConsolePage title="Audit log" intro="Everything that changes money, stock or people is recorded here. It cannot be edited from the console.">
      <ErrorNote error={error} />
      {loading && !data ? <Loading rows={6} /> : (
        <>
          <ul className="divide-y divide-[var(--line)] rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)]">
            {data?.items.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 p-2.5 text-xs">
                <div className="min-w-0"><p className="font-semibold">{entry.summary}</p><p className="text-[var(--muted)]"><span className="mono">{entry.action}</span> · {entry.target_type} {entry.target_id} · {entry.actor_label}</p></div>
                <span className="shrink-0 text-[var(--muted)]">{dateTime(entry.created_at)}</span>
              </li>
            ))}
            {!data?.items.length ? <li className="p-3 text-sm text-[var(--muted)]">Nothing recorded yet.</li> : null}
          </ul>
          {data ? <div className="mt-3 flex items-center justify-between text-xs text-[var(--muted)]"><span>{data.total} entries</span><div className="flex gap-2"><Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button><Button size="sm" variant="ghost" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Next</Button></div></div> : null}
        </>
      )}
    </ConsolePage>
  );
}
