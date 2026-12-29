import type { Ctx } from "../env";
import { newId } from "./crypto";
import type { Db } from "./db";

type Audience = "customer" | "staff";
interface Notice { kind: string; title: string; body?: string; link?: string }

export const notifyStmt = (db: Db, userId: string, audience: Audience, n: Notice): D1PreparedStatement =>
  db.stmt(
    "INSERT INTO notifications (id, user_id, audience, kind, title, body, link, created_at) VALUES (?,?,?,?,?,?,?,?)",
    newId("ntf"), userId, audience, n.kind, n.title.slice(0, 160), (n.body ?? "").slice(0, 400), n.link ?? "", Date.now(),
  );

/** One row per staff member whose role includes the permission. */
export const notifyStaffStmt = (db: Db, permission: string, n: Notice): D1PreparedStatement =>
  db.stmt(
    `INSERT INTO notifications (id, user_id, audience, kind, title, body, link, created_at)
     SELECT 'ntf_' || lower(hex(randomblob(11))), m.user_id, 'staff', ?, ?, ?, ?, ?
     FROM admin_members m JOIN admin_roles r ON r.id = m.role_id
     WHERE EXISTS (SELECT 1 FROM json_each(r.permissions) WHERE value IN ('*', ?))`,
    n.kind, n.title, n.body ?? "", n.link ?? "", Date.now(), permission,
  );

export const auditStmt = (c: Ctx, action: string, targetType: string, targetId: string, summary: string, metadata: Record<string, unknown> = {}): D1PreparedStatement =>
  c.var.db.stmt(
    "INSERT INTO audit_logs (id, actor_id, actor_label, action, target_type, target_id, summary, metadata, ip_hash, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
    newId("aud"), c.var.user?.id ?? null, c.var.user?.email ?? "system", action, targetType, targetId, summary.slice(0, 300), JSON.stringify(metadata), c.var.ipHash, Date.now(),
  );
