import { Link } from "react-router";
import { Trash2 } from "lucide-react";
import { money } from "../lib/format";
import type { CartLine } from "../lib/types";
import { ProductThumb } from "./ProductCard";
import { ConditionTag, Quantity } from "./ui";

export function CartLineItem({ line, onQuantity, onRemove, busy }: { line: CartLine; onQuantity: (quantity: number) => void; onRemove: () => void; busy?: boolean }) {
  return (
    <div className="flex gap-3 border-b border-[var(--line)] py-4 first:pt-0 last:border-0">
      <Link to={`/products/${line.slug}`} className="shrink-0">
        <ProductThumb src={line.image} alt={line.name} className="size-20 rounded-[calc(var(--radius)*0.5)] sm:size-24" />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="mono text-[var(--muted)]">{line.brand ?? line.category.name}</p>
            <Link to={`/products/${line.slug}`} className="block truncate text-sm font-semibold hover:text-[var(--brand)] sm:text-[0.95rem]">{line.name}</Link>
            <p className="text-xs text-[var(--muted)]">{line.variantName} · {line.sku}</p>
          </div>
          <span className="text-sm font-semibold tabular-nums">{money(line.lineTotal)}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ConditionTag condition={line.condition} />
          {!line.available ? <span className="chip chip-danger">No longer available</span> : line.stock < line.quantity ? <span className="chip chip-warn">Only {line.stock} left</span> : null}
        </div>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
          <Quantity value={line.quantity} max={Math.max(1, line.stock)} onChange={onQuantity} size="sm" />
          <button type="button" onClick={onRemove} disabled={busy} className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--muted)] hover:text-[var(--danger)]">
            <Trash2 size={13} /> Remove
          </button>
        </div>
      </div>
    </div>
  );
}
