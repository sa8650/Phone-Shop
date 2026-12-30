import { useEffect, useRef, useState } from "react";
import { Check, Monitor, Moon, Sun } from "lucide-react";
import { THEME_OPTIONS, useTheme, type ThemePreference } from "../lib/theme";
import { cx } from "./ui";

const ICONS: Record<ThemePreference, React.ReactNode> = {
  light: <Sun size={16} aria-hidden />,
  dark: <Moon size={16} aria-hidden />,
  system: <Monitor size={16} aria-hidden />,
};

/** Three explicit choices for the mobile drawer, where there is room for labels. */
export function ThemeChoices({ tone = "light", className }: { tone?: "light" | "dark"; className?: string }) {
  const { preference, resolved, setPreference } = useTheme();
  return (
    <div className={cx("rounded-full border p-1", tone === "dark" ? "border-white/15 bg-white/5" : "border-[var(--line-strong)] bg-[var(--soft)]", className)}>
      <div role="radiogroup" aria-label="Colour theme" className="grid grid-cols-3 gap-1">
        {THEME_OPTIONS.map((option) => {
          const active = preference === option.id;
          return (
            <button
              key={option.id} type="button" role="radio" aria-checked={active}
              onClick={() => setPreference(option.id)}
              className={cx(
                "flex items-center justify-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-semibold transition-colors",
                active
                  ? tone === "dark" ? "bg-white text-black" : "bg-[var(--ink)] text-[var(--canvas)]"
                  : tone === "dark" ? "text-white/70 hover:bg-white/10" : "text-[var(--muted)] hover:bg-[var(--card)] hover:text-[var(--ink)]",
              )}
            >
              {ICONS[option.id]}{option.label}
            </button>
          );
        })}
      </div>
      <span className="sr-only" role="status">{`Theme: ${preference}, showing ${resolved}`}</span>
    </div>
  );
}

/** A compact menu for the desktop header and console chrome. */
export function ThemeMenu({ tone = "light" }: { tone?: "light" | "dark" }) {
  const { preference, resolved, setPreference } = useTheme();
  const [open, setOpen] = useState(false);
  const holder = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    const onClick = (event: MouseEvent) => {
      if (holder.current && !holder.current.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onClick);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("mousedown", onClick); };
  }, [open]);

  return (
    <div className="relative" ref={holder}>
      <button
        type="button" onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu" aria-expanded={open}
        aria-label={`Colour theme: ${preference}${preference === "system" ? ` (${resolved})` : ""}`}
        title={`Colour theme: ${preference}`}
        className={cx(
          "grid size-9 place-items-center rounded-full transition-colors",
          tone === "dark" ? "text-white/75 hover:bg-white/10 hover:text-white" : "text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)]",
        )}
      >
        {resolved === "dark" ? <Moon size={18} aria-hidden /> : <Sun size={18} aria-hidden />}
      </button>
      {open ? (
        <div role="menu" aria-label="Colour theme" className="absolute right-0 top-11 z-50 w-44 rounded-[calc(var(--radius)*0.7)] border border-[var(--line)] bg-[var(--card)] p-1 shadow-xl">
          {THEME_OPTIONS.map((option) => (
            <button
              key={option.id} type="button" role="menuitemradio" aria-checked={preference === option.id}
              onClick={() => { setPreference(option.id); setOpen(false); }}
              className={cx(
                "flex w-full items-center gap-2 rounded px-2.5 py-2 text-left text-sm",
                preference === option.id ? "bg-[var(--soft)] font-semibold text-[var(--ink)]" : "text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)]",
              )}
            >
              {ICONS[option.id]}<span className="flex-1">{option.label}</span>
              {preference === option.id ? <Check size={14} aria-hidden /> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
