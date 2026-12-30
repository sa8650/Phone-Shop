import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { Check, Info, X } from "lucide-react";

type Tone = "ok" | "error" | "info";
interface Toast { id: number; message: string; tone: Tone }
const ToastContext = createContext<{ push: (message: string, tone?: Tone) => void } | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((message: string, tone: Tone = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((list) => [...list.slice(-2), { id, message, tone }]);
    window.setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 4200);
  }, []);
  const value = useMemo(() => ({ push }), [push]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-3 bottom-3 z-[60] flex flex-col items-center gap-2 sm:inset-x-auto sm:right-5 sm:bottom-5 sm:items-end" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className="pointer-events-auto flex w-full max-w-sm items-start gap-2.5 rounded-[calc(var(--radius)*0.8)] border border-[var(--line-strong)] bg-[var(--ink)] px-4 py-3 text-sm text-[var(--canvas)] shadow-xl">
            {toast.tone === "ok" ? <Check size={16} className="mt-0.5 shrink-0 text-[var(--accent)]" /> : toast.tone === "error" ? <X size={16} className="mt-0.5 shrink-0 text-[#ff8b8b]" /> : <Info size={16} className="mt-0.5 shrink-0" />}
            <span className="flex-1">{toast.message}</span>
            <button type="button" onClick={() => setToasts((list) => list.filter((t) => t.id !== toast.id))} aria-label="Dismiss" className="text-[var(--canvas)]/60 hover:text-[var(--canvas)]"><X size={14} /></button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const value = useContext(ToastContext);
  if (!value) throw new Error("useToast must be used inside ToastProvider");
  return value;
}
