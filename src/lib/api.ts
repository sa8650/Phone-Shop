let csrf = "guest";
export const setCsrf = (token: string): void => { csrf = token || "guest"; };

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly fields: Record<string, string> = {}, readonly details: Record<string, unknown> = {}) {
    super(message);
    this.name = "ApiError";
  }
}

interface Options { method?: string; body?: unknown; signal?: AbortSignal; headers?: Record<string, string> }

/** One request helper for the whole app: same-origin cookies, CSRF header, JSON in and out. */
export async function api<T>(path: string, options: Options = {}): Promise<T> {
  const method = options.method ?? (options.body === undefined ? "GET" : "POST");
  const headers: Record<string, string> = { accept: "application/json", ...options.headers };
  if (options.body !== undefined) headers["content-type"] = "application/json";
  if (method !== "GET" && method !== "HEAD") headers["x-csrf-token"] = csrf;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method, headers, credentials: "same-origin", signal: options.signal,
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    throw new ApiError(0, "OFFLINE", "We could not reach the shop. Check your connection and try again.");
  }
  const type = res.headers.get("content-type") ?? "";
  const payload: unknown = type.includes("application/json") ? await res.json().catch(() => null) : await res.text();
  if (!res.ok) {
    const body = payload as { error?: { code?: string; message?: string; details?: { fields?: Record<string, string> } } } | null;
    throw new ApiError(res.status, body?.error?.code ?? "ERROR", body?.error?.message ?? `The request failed (${res.status}).`, body?.error?.details?.fields ?? {}, body?.error?.details ?? {});
  }
  return payload as T;
}

export const get = <T>(path: string, signal?: AbortSignal): Promise<T> => api<T>(path, { signal });
export const post = <T>(path: string, body: unknown = {}): Promise<T> => api<T>(path, { method: "POST", body });
export const put = <T>(path: string, body: unknown = {}): Promise<T> => api<T>(path, { method: "PUT", body });
export const patch = <T>(path: string, body: unknown = {}): Promise<T> => api<T>(path, { method: "PATCH", body });
export const del = <T>(path: string): Promise<T> => api<T>(path, { method: "DELETE" });

export interface UploadedAsset { id: string; url: string | null; mime: string; width: number; height: number }

/** Uploads one image for one purpose. The server decides the size, type and permissions. */
export async function uploadImage(purpose: string, file: File): Promise<UploadedAsset> {
  const form = new FormData();
  form.set("purpose", purpose);
  form.set("file", file);
  const res = await fetch("/api/uploads", { method: "POST", body: form, credentials: "same-origin", headers: { "x-csrf-token": csrf } });
  const payload = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, payload?.error?.code ?? "UPLOAD", payload?.error?.message ?? "The upload failed.");
  return payload as UploadedAsset;
}

/** Turns "1,250" or "1250.50" into poisha, the only money format the database stores. */
export const toMinor = (value: string): number => {
  const clean = value.replace(/[^\d.]/g, "");
  if (!clean) return 0;
  return Math.round(Number(clean) * 100);
};
export const fromMinor = (minor: number | null | undefined): string => (minor == null ? "" : String(Math.round(minor) / 100));
