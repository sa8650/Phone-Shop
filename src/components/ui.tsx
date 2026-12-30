import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { Link } from "react-router";
import { AlertTriangle, Check, ChevronLeft, ChevronRight, Eye, EyeOff, Loader2, Minus, Plus, Search, Star, X } from "lucide-react";
import { ApiError, uploadImage } from "../lib/api";
import { money } from "../lib/format";
import { useScrollLock } from "../lib/hooks";

export const cx = (...parts: (string | false | null | undefined)[]): string => parts.filter(Boolean).join(" ");

type Variant = "primary" | "ink" | "accent" | "ghost" | "danger";
export function Button({ variant = "primary", size = "md", loading, className, children, type = "button", ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" | "lg"; loading?: boolean }) {
  return (
    <button type={type} {...rest} disabled={rest.disabled || loading} className={cx("btn", `btn-${variant}`, size !== "md" && `btn-${size}`, className)}>
      {loading ? <Loader2 size={15} className="animate-spin" aria-hidden /> : null}
      {children}
    </button>
  );
}
export function LinkButton({ to, variant = "primary", size = "md", className, children, ...rest }: { to: string; variant?: Variant; size?: "sm" | "md" | "lg"; className?: string; children: ReactNode } & Omit<React.ComponentProps<typeof Link>, "to" | "className" | "children">) {
  return <Link {...rest} to={to} className={cx("btn", `btn-${variant}`, size !== "md" && `btn-${size}`, className)}>{children}</Link>;
}

export function Field({ label, hint, error, htmlFor, children, optional }: { label: string; hint?: string; error?: string; htmlFor?: string; children: ReactNode; optional?: boolean }) {
  return (
    <label className="block" htmlFor={htmlFor}>
      <span className="field-label">{label}{optional ? <span className="font-normal text-[var(--muted)]"> · optional</span> : null}</span>
      {children}
      {error ? <span className="field-error">{error}</span> : hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  );
}
export const Input = (props: InputHTMLAttributes<HTMLInputElement>) => <input {...props} className={cx("input", props.className)} />;

/** A password field with a keyboard-reachable show/hide switch. */
export function PasswordInput({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  const [shown, setShown] = useState(false);
  return (
    <span className="relative block">
      <input {...props} type={shown ? "text" : "password"} className={cx("input pr-10", className)} />
      <button type="button" onClick={() => setShown((value) => !value)} aria-label={shown ? "Hide password" : "Show password"} aria-pressed={shown}
        className="absolute inset-y-0 right-0 grid w-10 place-items-center text-[var(--muted)] transition-colors hover:text-[var(--ink)]">
        {shown ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
      </button>
    </span>
  );
}
export const Select = (props: SelectHTMLAttributes<HTMLSelectElement>) => <select {...props} className={cx("select", props.className)} />;
export const Textarea = (props: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...props} className={cx("textarea", props.className)} />;

export function Checkbox({ checked, onChange, label, hint }: { checked: boolean; onChange: (checked: boolean) => void; label: ReactNode; hint?: string }) {
  const id = useId();
  return (
    <div className="flex items-start gap-2.5">
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-4 accent-[var(--brand)]" />
      <label htmlFor={id} className="text-sm leading-snug">{label}{hint ? <span className="mt-0.5 block text-xs text-[var(--muted)]">{hint}</span> : null}</label>
    </div>
  );
}

/** A switch always has an accessible name: the visible label, or an aria-label in dense rows. */
export function Switch({ checked, onChange, label, ariaLabel }: { checked: boolean; onChange: (v: boolean) => void; label?: string; ariaLabel?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={ariaLabel} onClick={() => onChange(!checked)} className="flex items-center gap-2.5 text-sm font-semibold">
      <span className={cx("relative h-6 w-11 rounded-full border transition-colors", checked ? "border-transparent bg-[var(--brand)]" : "border-[var(--line-strong)] bg-[var(--card)]")}>
        <span className={cx("absolute top-0.5 size-4.5 rounded-full transition-all", checked ? "left-[1.55rem] bg-[var(--card)]" : "left-0.5 bg-[var(--muted)]")} style={{ height: 18, width: 18 }} />
      </span>
      {label ? label : null}
    </button>
  );
}

export function Price({ minor, compareAt, symbol = "৳", decimals = 0, className }: { minor: number; compareAt?: number | null; symbol?: string; decimals?: number; className?: string }) {
  const saving = compareAt && compareAt > minor ? compareAt - minor : 0;
  return (
    <span className={cx("inline-flex flex-wrap items-baseline gap-x-2 gap-y-0.5", className)}>
      <span className="font-semibold tabular-nums">{money(minor, symbol, decimals)}</span>
      {saving ? (
        <>
          <span className="text-xs text-[var(--muted)] line-through tabular-nums">{money(compareAt!, symbol, decimals)}</span>
          <span className="text-[0.68rem] font-bold uppercase tracking-wide text-[var(--ok)]">save {money(saving, symbol, decimals)}</span>
        </>
      ) : null}
    </span>
  );
}

export function Stars({ value, count, size = 13 }: { value: number; count?: number; size?: number }) {
  return (
    <span className="inline-flex items-center gap-1" aria-label={`${value.toFixed(1)} out of 5`}>
      <span className="inline-flex" aria-hidden>
        {[1, 2, 3, 4, 5].map((i) => (
          <Star key={i} size={size} className={i <= Math.round(value) ? "fill-[var(--accent)] text-[var(--ink)]" : "text-[var(--line-strong)]"} strokeWidth={1.5} />
        ))}
      </span>
      <span className="text-xs text-[var(--muted)] tabular-nums">{value ? value.toFixed(1) : "—"}{count !== undefined ? ` (${count})` : ""}</span>
    </span>
  );
}

const TONES: Record<string, string> = {
  pending: "chip-warn", awaiting_payment: "chip-warn", payment_verification: "chip-warn", confirmed: "chip-brand", processing: "chip-brand",
  ready_to_ship: "chip-brand", shipped: "chip-brand", out_for_delivery: "chip-brand", delivered: "chip-ok", completed: "chip-ok",
  cancelled: "chip-danger", return_requested: "chip-warn", returned: "chip-warn", refunded: "chip-ok",
  paid: "chip-ok", unpaid: "chip-warn", cod_due: "chip", partially_paid: "chip-warn", refunded_payment: "chip-ok", failed: "chip-danger", awaiting_verification: "chip-warn",
  new: "chip-brand", open: "chip-warn", closed: "chip-ok", answered: "chip-ok", approved: "chip-ok", rejected: "chip-danger", verified: "chip-ok",
  ready: "chip-ok", problem: "chip-danger", missing: "chip-warn", active: "chip-ok", suspended: "chip-danger", archived: "chip", draft: "chip-warn", published: "chip-ok",
};
export function Pill({ value, label, tone }: { value?: string; label?: ReactNode; tone?: string }) {
  const key = tone ?? (value ? TONES[value] ?? "chip" : "chip");
  return <span className={cx("chip", key)}>{label ?? (value ? value.replace(/_/g, " ") : "")}</span>;
}

export function ConditionTag({ condition, grade, showGrade = true }: { condition: string; grade?: string; showGrade?: boolean }) {
  if (condition === "used") return <span className="chip chip-accent">{showGrade && grade ? `Used · Grade ${grade.toUpperCase()}` : "Certified pre-owned"}</span>;
  return <span className="chip chip-ink">New</span>;
}

export function Empty({ title, body, action, icon }: { title: string; body?: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-[var(--radius)] border border-dashed border-[var(--line-strong)] px-6 py-14 text-center">
      {icon ?? <Search size={22} className="text-[var(--muted)]" aria-hidden />}
      <div>
        <p className="font-[var(--font-display)] text-lg font-semibold">{title}</p>
        {body ? <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--muted)]">{body}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Loading({ rows = 3, className }: { rows?: number; className?: string }) {
  return (
    <div className={cx("space-y-3", className)} aria-busy="true" aria-live="polite">
      {Array.from({ length: rows }).map((_, i) => <div key={i} className="skeleton h-5" style={{ width: `${92 - i * 9}%` }} />)}
    </div>
  );
}

export function Alert({ tone = "warn", title, children, action }: { tone?: "warn" | "danger" | "info" | "ok"; title?: string; children?: ReactNode; action?: ReactNode }) {
  const map = {
    warn: "border-[color-mix(in_srgb,var(--warn)_35%,transparent)] bg-[color-mix(in_srgb,var(--warn)_8%,var(--card))] text-[var(--warn)]",
    danger: "border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[color-mix(in_srgb,var(--danger)_7%,var(--card))] text-[var(--danger)]",
    info: "border-[var(--line-strong)] bg-[var(--soft)] text-[var(--ink)]",
    ok: "border-[color-mix(in_srgb,var(--ok)_30%,transparent)] bg-[color-mix(in_srgb,var(--ok)_8%,var(--card))] text-[var(--ok)]",
  } as const;
  return (
    <div className={cx("flex items-start gap-2.5 rounded-[calc(var(--radius)*0.7)] border px-3.5 py-2.5 text-sm", map[tone])} role={tone === "danger" ? "alert" : "status"}>
      <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1 text-[var(--ink)]">
        {title ? <p className="font-semibold">{title}</p> : null}
        <div className={cx(title && "mt-0.5", "text-[var(--muted)]")}>{children}</div>
      </div>
      {action}
    </div>
  );
}

export const ErrorNote = ({ error }: { error: ApiError | Error | null }) =>
  error ? <Alert tone="danger">{error.message}</Alert> : null;

export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useScrollLock(open);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[color-mix(in_srgb,var(--ink)_55%,transparent)] p-0 sm:items-center sm:p-6" onClick={onClose} role="presentation">
      <div className={cx("card rise max-h-[92dvh] w-full overflow-y-auto overscroll-contain rounded-b-none p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:rounded-[var(--radius)] sm:p-5", wide ? "sm:max-w-3xl" : "sm:max-w-lg")} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 className="font-[var(--font-display)] text-xl font-semibold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-md p-1 text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)]"><X size={18} /></button>
        </div>
        {children}
        {footer ? <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-[var(--line)] pt-4">{footer}</div> : null}
      </div>
    </div>
  );
}

export function Pagination({ page, pages, onChange }: { page: number; pages: number; onChange: (page: number) => void }) {
  if (pages <= 1) return null;
  return (
    <nav className="flex items-center justify-between gap-3 pt-4" aria-label="Pagination">
      <Button variant="ghost" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}><ChevronLeft size={15} /> Previous</Button>
      <span className="mono text-[var(--muted)]">Page {page} of {pages}</span>
      <Button variant="ghost" size="sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>Next <ChevronRight size={15} /></Button>
    </nav>
  );
}

export function Quantity({ value, max, onChange, size = "md" }: { value: number; max: number; onChange: (next: number) => void; size?: "sm" | "md" }) {
  const dim = size === "sm" ? "size-7" : "size-9";
  return (
    <div className="inline-flex items-center rounded-full border border-[var(--line-strong)] bg-[var(--card)]">
      <button type="button" className={cx("grid place-items-center rounded-full text-[var(--ink)] disabled:opacity-40", dim)} onClick={() => onChange(Math.max(1, value - 1))} disabled={value <= 1} aria-label="One fewer"><Minus size={13} /></button>
      <span className="min-w-7 text-center text-sm tabular-nums" aria-live="polite">{value}</span>
      <button type="button" className={cx("grid place-items-center rounded-full text-[var(--ink)] disabled:opacity-40", dim)} onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label="One more"><Plus size={13} /></button>
    </div>
  );
}

export function ImageUploader({ purpose, images, onChange, max = 6, label = "Photos" }: {
  purpose: string; images: { assetId: string; url: string; alt: string }[];
  onChange: (images: { assetId: string; url: string; alt: string }[]) => void; max?: number; label?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pick = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true); setError(null);
    const next = [...images];
    try {
      for (const file of Array.from(files).slice(0, max - images.length)) {
        const asset = await uploadImage(purpose, file);
        next.push({ assetId: asset.id, url: asset.url ?? "", alt: "" });
      }
      onChange(next);
    } catch (err) { setError(err instanceof Error ? err.message : "The upload failed."); }
    finally { setBusy(false); if (input.current) input.current.value = ""; }
  };
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <span className="field-label mb-0">{label}</span>
        <span className="text-xs text-[var(--muted)]">{images.length} of {max}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {images.map((image, index) => (
          <div key={image.assetId + index} className="group relative size-24 overflow-hidden rounded-[calc(var(--radius)*0.5)] border border-[var(--line)] bg-[var(--card)]">
            <img src={image.url} alt={image.alt || `Photo ${index + 1}`} className="size-full object-cover" />
            <button type="button" onClick={() => onChange(images.filter((_, i) => i !== index))} className="absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-[var(--inverse-bg)] text-[var(--inverse-fg)] opacity-0 transition-opacity group-hover:opacity-100" aria-label="Remove photo"><X size={12} /></button>
            {index === 0 ? <span className="absolute bottom-0 left-0 right-0 bg-[var(--inverse-bg)] py-0.5 text-center text-[0.6rem] font-semibold uppercase tracking-wide text-[var(--inverse-fg)]">Main</span> : null}
          </div>
        ))}
        {images.length < max ? (
          <button type="button" onClick={() => input.current?.click()} disabled={busy} className="grid size-24 place-items-center rounded-[calc(var(--radius)*0.5)] border border-dashed border-[var(--line-strong)] text-xs font-semibold text-[var(--muted)] hover:border-[var(--brand)] hover:text-[var(--brand)]" aria-label="Add photo">
            {busy ? <Loader2 size={16} className="animate-spin" /> : <><Plus size={16} /><span className="mt-1">Add</span></>}
          </button>
        ) : null}
      </div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => void pick(e.target.files)} />
      {error ? <p className="field-error">{error}</p> : <p className="field-hint">JPG, PNG or WebP. The main photo is shown first everywhere.</p>}
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string; badge?: number }[]; value: T; onChange: (id: T) => void }) {
  return (
    <div className="scroll-x no-scrollbar -mx-1 flex gap-1 border-b border-[var(--line)] pb-px" role="tablist">
      {tabs.map((tab) => (
        <button type="button" key={tab.id} role="tab" aria-selected={value === tab.id} onClick={() => onChange(tab.id)}
          className={cx("relative shrink-0 px-3 py-2 text-sm font-semibold transition-colors", value === tab.id ? "text-[var(--ink)]" : "text-[var(--muted)] hover:text-[var(--ink)]")}>
          {tab.label}
          {tab.badge ? <span className="ml-1.5 rounded-full bg-[var(--soft)] px-1.5 py-0.5 text-[0.65rem] tabular-nums">{tab.badge}</span> : null}
          {value === tab.id ? <span className="absolute inset-x-2 -bottom-px h-0.5 rounded bg-[var(--brand)]" /> : null}
        </button>
      ))}
    </div>
  );
}

export function Copy({ value, label = "Copy" }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="mono inline-flex items-center gap-1 text-[var(--muted)] hover:text-[var(--brand)]" onClick={() => {
      void navigator.clipboard?.writeText(value).then(() => { setDone(true); window.setTimeout(() => setDone(false), 1500); });
    }}>
      {done ? <Check size={12} /> : null}{done ? "Copied" : label}
    </button>
  );
}

export function PageHeader({ title, intro, actions, eyebrow }: { title: string; intro?: string; actions?: ReactNode; eyebrow?: string }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow ? <p className="mono text-[var(--brand)]">{eyebrow}</p> : null}
        <h1 className="display mt-1 text-3xl sm:text-4xl">{title}</h1>
        {intro ? <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">{intro}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
