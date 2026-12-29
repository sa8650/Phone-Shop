import { Hono } from "hono";
import type { AppEnv } from "../env";
import { badRequest, notFound } from "../lib/errors";
import { limit } from "../lib/ratelimit";
import { authorizeUpload, readPrivateAsset, servePublicMedia, storeAsset, type UploadPurpose } from "../lib/media";
import { hasPermission } from "../../shared/domain";
import { requireStaff } from "../lib/session";

export const uploads = new Hono<AppEnv>();

const PURPOSES = ["product", "banner", "brand", "branding", "review", "payment_proof", "evidence"] as const;

/** One endpoint for every image. The purpose decides who may upload and whether the file is public. */
uploads.post("/uploads", async (c) => {
  const body = await c.req.parseBody().catch(() => null);
  if (!body) throw badRequest("Choose a file to upload.", "FILE_MISSING");
  const purpose = String(body.purpose ?? "") as UploadPurpose;
  if (!PURPOSES.includes(purpose)) throw badRequest("Choose what the file is for.", "PURPOSE");
  authorizeUpload(c, purpose);
  await limit(c, "upload", c.var.user?.id);
  const asset = await storeAsset(c, purpose, body.file);
  return c.json(asset, 201);
});

/** Public assets are served by id for the logo, favicon and stored images referenced from settings. */
uploads.get("/media/asset/:id", async (c) => {
  const asset = await c.var.db.one<{ object_key: string; bucket: string }>("SELECT object_key, bucket FROM media_assets WHERE id = ?", c.req.param("id"));
  if (!asset || asset.bucket !== "public") throw notFound("That file");
  return servePublicMedia(c.env, c.req.raw, asset.object_key);
});

/** Private evidence and payment proofs leave the bucket only for staff who may see orders. */
uploads.get("/admin/media/:id", async (c) => {
  const user = requireStaff(c);
  if (!hasPermission(user.permissions, "orders.view") && !hasPermission(user.permissions, "messages.manage")) {
    throw notFound("That file");
  }
  const { body, mime } = await readPrivateAsset(c, c.req.param("id"));
  return new Response(body, { headers: { "content-type": mime, "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
});
