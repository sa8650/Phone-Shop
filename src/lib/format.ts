export const money = (minor: number, currency = "৳", decimals = 0): string => {
  const value = decimals > 0 ? minor / 100 : Math.round(minor / 100);
  return currency + new Intl.NumberFormat("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(value);
};
export const short = (minor: number, currency = "৳"): string => {
  const taka = minor / 100;
  if (taka >= 10_000_000) return `${currency}${(taka / 10_000_000).toFixed(1)}cr`;
  if (taka >= 100_000) return `${currency}${(taka / 100_000).toFixed(1)}lakh`;
  if (taka >= 1_000) return `${currency}${Math.round(taka / 1_000)}k`;
  return money(minor, currency);
};
export const dateTime = (ms: number | null | undefined): string =>
  ms ? new Date(ms).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
export const dateOnly = (ms: number | null | undefined): string =>
  ms ? new Date(ms).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—";
export const when = (ms: number | null | undefined): string => {
  if (!ms) return "—";
  const diff = Date.now() - ms;
  if (diff < 60_000) return "just now";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} min ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} h ago`;
  if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)} d ago`;
  return dateOnly(ms);
};
export const pct = (value: number): string => `${Math.round(value * 1000) / 10}%`;
export const initials = (name: string): string => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("");
export const slug = (value: string): string => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70);
export const trackingLabel = (status: string): string => status.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
