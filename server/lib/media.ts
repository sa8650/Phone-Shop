import { hasPermission } from "../../shared/domain";
import type { Bindings, Ctx } from "../env";
import { newId, randomCode } from "./crypto";
import { AppError, badRequest } from "./errors";
import { requireUser } from "./session";

export type ImageMime = "image/jpeg" | "image/png" | "image/webp";
export type DocMime = ImageMime | "application/pdf";
const EXT: Record<DocMime, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };

/** Trusts file contents, never the browser-supplied type. SVG is not accepted because it can carry script. */
export function sniff(bytes: Uint8Array): { mime: DocMime; width: number; height: number } | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ascii = (at: number, n: number) => String.fromCharCode(...bytes.subarray(at, at + n));
  if (bytes.length > 24 && view.getUint32(0) === 0x89504e47) return { mime: "image/png", width: view.getUint32(16), height: view.getUint32(20) };
  if (bytes.length > 30 && ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") {
    const kind = ascii(12, 4);
    if (kind === "VP8X") return { mime: "image/webp", width: 1 + (view.getUint32(24, true) & 0xffffff), height: 1 + (view.getUint32(26, true) >>> 8) };
    if (kind === "VP8L") {
      const b = view.getUint32(21, true);
      return { mime: "image/webp", width: 1 + (b & 0x3fff), height: 1 + ((b >> 14) & 0x3fff) };
    }
    if (kind === "VP8 ") return { mime: "image/webp", width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff };
    return null;
  }
  if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    for (let i = 2; i + 9 < bytes.length; ) {
      if (bytes[i] !== 0xff) return null;
      const marker = bytes[i + 1]!;
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { mime: "image/jpeg", height: view.getUint16(i + 5), width: view.getUint16(i + 7) };
      i += 2 + view.getUint16(i + 2);
    }
    return null;
  }
  if (bytes.length > 5 && ascii(0, 5) === "%PDF-") return { mime: "application/pdf", width: 0, height: 0 };
  return null;
}

export async function readUpload(file: unknown, maxBytes: number, allowPdf = false): Promise<{ bytes: Uint8Array<ArrayBuffer>; mime: DocMime; width: number; height: number; name: string }> {
  if (!(file instanceof File) || file.size === 0) throw badRequest("Choose a file to upload.", "FILE_MISSING");
  if (file.size > maxBytes) throw new AppError(413, "FILE_TOO_LARGE", `The file must be smaller than ${Math.round(maxBytes / 1_048_576)} MB.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const info = sniff(bytes);
  if (!info || (info.mime === "application/pdf" && !allowPdf)) throw new AppError(415, "FILE_TYPE", allowPdf ? "Upload a JPG, PNG, WebP or PDF file." : "Upload a JPG, PNG or WebP image.");
  if (info.mime !== "application/pdf" && (info.width < 16 || info.height < 16 || info.width > 8000 || info.height > 8000)) throw badRequest("Images must be between 16 and 8000 pixels on each side.", "IMAGE_DIMENSIONS");
  const name = file.name.replace(/[^\w.\- ]+/g, "_").slice(-80) || "file";
  return { bytes, ...info, name };
}

/**
 * One bucket holds everything, so the first part of the key decides who may read a file.
 * Only these folders are served at /media. Payment proofs and return evidence are private
 * and leave the bucket only after a permission check.
 */
const PUBLIC_FOLDERS = ["product", "banner", "brand", "branding", "review"] as const;
export type UploadPurpose = (typeof PUBLIC_FOLDERS)[number] | "payment_proof" | "evidence";
const isPublic = (folder: string): boolean => (PUBLIC_FOLDERS as readonly string[]).includes(folder);

const MAX_BYTES: Record<UploadPurpose, number> = {
  product: 8 * 1_048_576, banner: 8 * 1_048_576, brand: 2 * 1_048_576, branding: 2 * 1_048_576,
  review: 4 * 1_048_576, payment_proof: 4 * 1_048_576, evidence: 4 * 1_048_576,
};

/** Who may create each kind of asset. Every check is repeated on the server, never trusted from the browser. */
export function authorizeUpload(c: Ctx, purpose: UploadPurpose): void {
  const user = requireUser(c);
  const staff = Boolean(user.permissions?.length);
  const allowed =
    (purpose === "product" && hasPermission(user.permissions, "products.manage")) ||
    (purpose === "banner" && (hasPermission(user.permissions, "promotions.manage") || hasPermission(user.permissions, "homepage.manage"))) ||
    (purpose === "brand" && hasPermission(user.permissions, "catalog.manage")) ||
    (purpose === "branding" && hasPermission(user.permissions, "settings.site")) ||
    purpose === "review" ||
    ((purpose === "payment_proof" || purpose === "evidence") && (staff || user.emailVerified));
  if (!allowed) throw new AppError(403, "FORBIDDEN", "You cannot upload this kind of file.");
}

export interface StoredAsset { id: string; url: string | null; mime: string; width: number; height: number }

export async function storeAsset(c: Ctx, purpose: UploadPurpose, file: unknown): Promise<StoredAsset> {
  const user = requireUser(c);
  const isPrivate = !isPublic(purpose);
  const main = await readUpload(file, MAX_BYTES[purpose], isPrivate);
  const id = newId("med");
  // Random keys: a filename never decides where a file lands, and an old key is never reused.
  const key = `${purpose}/${new Date().toISOString().slice(0, 7)}/${randomCode(26).toLowerCase()}.${EXT[main.mime]}`;
  await c.env.STORAGE.put(key, main.bytes, { httpMetadata: { contentType: main.mime } });
  await c.var.db.run(
    "INSERT INTO media_assets (id, uploaded_by, purpose, bucket, object_key, thumb_key, mime, byte_size, width, height, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    id, user.id, purpose, isPrivate ? "private" : "public", key, null, main.mime, main.bytes.length, main.width, main.height, Date.now(),
  );
  return { id, url: isPrivate ? null : `/media/${key}`, mime: main.mime, width: main.width, height: main.height };
}

/** Confirms every asset id was uploaded for one of these uses, so an id from another feature cannot be attached. */
export async function assertAssets(c: Ctx, ids: (string | null | undefined)[], purposes: UploadPurpose[]): Promise<void> {
  const wanted = [...new Set(ids.filter((v): v is string => Boolean(v)))];
  if (!wanted.length) return;
  const rows = await c.var.db.all<{ id: string; purpose: string }>(
    `SELECT id, purpose FROM media_assets WHERE id IN (${wanted.map(() => "?").join(",")})`, ...wanted,
  );
  const found = new Set(rows.filter((r) => purposes.includes(r.purpose as UploadPurpose)).map((r) => r.id));
  if (wanted.some((id) => !found.has(id))) throw badRequest("One of the images is not available. Upload it again.", "MEDIA_UNKNOWN");
}

export const isPublicKey = (key: string): boolean => {
  const folder = key.split("/")[0] ?? "";
  return isPublic(folder) && /^[a-z_]+\/[\w./-]+$/.test(key) && !key.includes("..");
};

export async function servePublicMedia(env: Bindings, request: Request, key: string): Promise<Response> {
  if (!isPublicKey(key)) return new Response("Not found", { status: 404 });
  const object = await env.STORAGE.get(key, { onlyIf: request.headers });
  if (!object) return new Response("Not found", { status: 404 });
  const headers = new Headers({ etag: object.httpEtag, "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" });
  object.writeHttpMetadata(headers);
  return "body" in object && object.body ? new Response(object.body, { headers }) : new Response(null, { status: 304, headers });
}

/**
 * Every table that can point at a media asset. An uploaded file is removed from the bucket only
 * when none of these point at it any more, so an image shared by two records (or kept on an old
 * order) is never deleted under a live reference.
 */
const ASSET_REFERENCES: [string, string][] = [
  ["brands", "logo_asset_id"],
  ["products", "primary_image_id"],
  ["product_images", "asset_id"],
  ["product_variants", "image_asset_id"],
  ["banners", "image_asset_id"],
  ["order_items", "image_asset_id"],
  ["payments", "proof_asset_id"],
  ["return_requests", "evidence_asset_id"],
  ["review_images", "asset_id"],
];
export const referencedClause = ASSET_REFERENCES.map(([table, column]) => `EXISTS (SELECT 1 FROM ${table} WHERE ${table}.${column} = media_assets.id)`).join(" OR ");

/** Deletes the given assets (row first, then the stored object) once nothing references them. */
export async function deleteUnusedAssets(c: Ctx, assetIds: Iterable<string | null | undefined>): Promise<number> {
  const { db } = c.var;
  const ids = [...new Set([...assetIds].filter((v): v is string => Boolean(v)))];
  let removed = 0;
  for (const id of ids) {
    const asset = await db.one<{ object_key: string; thumb_key: string | null }>("SELECT object_key, thumb_key FROM media_assets WHERE id = ?", id);
    if (!asset) continue;
    await db.run(`DELETE FROM media_assets WHERE id = ? AND NOT (${referencedClause})`, id);
    if (await db.one("SELECT 1 FROM media_assets WHERE id = ?", id)) continue;
    removed += 1;
    const keys = [asset.object_key, asset.thumb_key].filter((v): v is string => Boolean(v));
    try { await c.env.STORAGE.delete(keys); }
    catch (err) { console.error("Could not delete unused image objects", keys, err); }
  }
  return removed;
}

/** Removes uploads that were never attached to anything (abandoned forms) once they are old enough. */
export async function sweepUnusedAssets(c: Ctx, olderThan: number, limit = 100): Promise<number> {
  const candidates = await c.var.db.all<{ id: string }>(
    `SELECT id FROM media_assets WHERE created_at < ? AND NOT (${referencedClause}) ORDER BY created_at LIMIT ?`, olderThan, limit);
  return deleteUnusedAssets(c, candidates.map((x) => x.id));
}

export const mediaUrl = (key: string | null | undefined): string | null => (key ? `/media/${key}` : null);

/** A private file, read only through a route that has already checked who is asking. */
export async function readPrivateAsset(c: Ctx, id: string): Promise<{ body: ReadableStream; mime: string }> {
  const asset = await c.var.db.one<{ object_key: string; mime: string; bucket: string }>("SELECT object_key, mime, bucket FROM media_assets WHERE id = ?", id);
  if (!asset) throw new AppError(404, "NOT_FOUND", "That file was not found.");
  const object = await c.env.STORAGE.get(asset.object_key);
  if (!object?.body) throw new AppError(404, "NOT_FOUND", "That file was not found.");
  return { body: object.body, mime: asset.mime };
}
