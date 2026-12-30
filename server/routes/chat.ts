import { Hono } from "hono";
import { z } from "zod";
import { hasPermission } from "../../shared/domain";
import type { AppEnv, Ctx } from "../env";
import { newId, randomToken, keyedHash, safeEqualText } from "../lib/crypto";
import { badRequest, conflict, forbidden, notFound } from "../lib/errors";
import { limit } from "../lib/ratelimit";
import { notifyStaffStmt, notifyStmt } from "../lib/notify";
import { readBody } from "../lib/validate";
import type { Db } from "../lib/db";

export const chat = new Hono<AppEnv>();

export interface ConversationRow {
  id: string; token_hash: string | null; user_id: string | null; guest_name: string; guest_email: string;
  subject: string; status: "open" | "pending" | "closed"; staff_unread: number; customer_unread: number;
  last_message_at: number; created_at: number; updated_at: number;
}
interface MessageRow { id: string; conversation_id: string; sender: "customer" | "staff"; body: string; created_at: number; read_at: number | null }

const TOKEN_HEADER = "x-chat-token";

export async function newGuestToken(c: Ctx): Promise<{ token: string; hash: string }> {
  const token = randomToken();
  return { token, hash: await keyedHash(c.env, "chat", token) };
}

async function conversationAccess(c: Ctx, id: string, staff = false): Promise<ConversationRow> {
  const row = await c.var.db.one<ConversationRow>("SELECT * FROM conversations WHERE id = ?", id);
  if (!row) throw notFound("That conversation");
  if (staff) return row;
  if (row.user_id && c.var.user?.id === row.user_id) return row;
  const token = c.req.header(TOKEN_HEADER) ?? "";
  if (token && row.token_hash) {
    const hash = await keyedHash(c.env, "chat", token);
    if (safeEqualText(hash, row.token_hash)) return row;
  }
  throw notFound("That conversation");
}

const messageView = (row: MessageRow) => ({ id: row.id, sender: row.sender, body: row.body, createdAt: row.created_at, readAt: row.read_at });
const conversationView = (row: ConversationRow, name: string, email: string) => ({
  id: row.id, subject: row.subject, status: row.status, guestName: row.guest_name, guestEmail: row.guest_email,
  name, email, unread: row.customer_unread, lastMessageAt: row.last_message_at, createdAt: row.created_at,
});

async function messagesFor(db: Db, id: string, after = 0): Promise<MessageRow[]> {
  return db.all<MessageRow>("SELECT * FROM conversation_messages WHERE conversation_id = ? AND created_at >= ? ORDER BY created_at, rowid LIMIT 200", id, after);
}

async function displayName(db: Db, row: ConversationRow): Promise<{ name: string; email: string }> {
  if (row.user_id) {
    const user = await db.one<{ full_name: string; email: string }>("SELECT full_name, email FROM users WHERE id = ?", row.user_id);
    if (user) return { name: user.full_name || "Customer", email: user.email };
  }
  return { name: row.guest_name || "Guest", email: row.guest_email };
}

/** A signed-in customer sees every thread they own; a guest sees the thread their token unlocks. */
chat.get("/chat", async (c) => {
  if (c.var.user) {
    const rows = await c.var.db.all<ConversationRow>("SELECT * FROM conversations WHERE user_id = ? ORDER BY last_message_at DESC LIMIT 20", c.var.user.id);
    const items = [];
    for (const row of rows) items.push(conversationView(row, c.var.user.fullName || "You", c.var.user.email));
    return c.json({ conversations: items, signedIn: true });
  }
  const token = c.req.header(TOKEN_HEADER) ?? "";
  const id = c.req.query("conversation") ?? "";
  if (!token || !id) return c.json({ conversations: [], signedIn: false });
  let row: ConversationRow | null = null;
  try { row = await conversationAccess(c, id); } catch { row = null; }
  if (!row) return c.json({ conversations: [], signedIn: false });
  return c.json({ conversations: [conversationView(row, row.guest_name || "Guest", row.guest_email)], signedIn: false });
});

chat.post("/chat", async (c) => {
  const input = await readBody(c, z.object({
    name: z.string().trim().max(80).optional().default(""),
    email: z.union([z.literal(""), z.string().trim().email("Enter a valid email address.").max(160)]).optional().default(""),
    subject: z.string().trim().max(120).optional().default(""),
    message: z.string({ error: "Write a message." }).trim().min(2, "Write a message.").max(2000, "Keep the message under 2000 characters."),
  }));
  const guest = !c.var.user;
  const name = c.var.user?.fullName ?? input.name;
  const email = c.var.user?.email ?? input.email.toLowerCase();
  if (guest && !name.trim() && !email) throw badRequest("Add your name or email so we can reply.", "CHAT_IDENTITY", { fields: { name: "Tell us who you are." } });
  await limit(c, "chat", c.var.user?.id ?? email ?? c.var.ipHash);
  const now = Date.now();
  const id = newId("cnv");
  const guestToken = guest ? await newGuestToken(c) : null;
  const subject = input.subject || input.message.slice(0, 60);
  await c.var.db.batch([
    c.var.db.stmt(
      `INSERT INTO conversations (id, token_hash, user_id, guest_name, guest_email, subject, status, staff_unread, customer_unread, last_message_at, created_at, updated_at)
       VALUES (?,?,?,?,?,?,'open',1,0,?,?,?)`,
      id, guestToken?.hash ?? null, c.var.user?.id ?? null, guest ? name : "", guest ? email : "", subject, now, now, now,
    ),
    c.var.db.stmt("INSERT INTO conversation_messages (id, conversation_id, sender, sender_user_id, body, created_at) VALUES (?,?,'customer',?,?,?)",
      newId("msg"), id, c.var.user?.id ?? null, input.message, now),
    notifyStaffStmt(c.var.db, "messages.manage", {
      kind: "chat_new", title: `New chat: ${name || email || "Guest"}`,
      body: input.message.slice(0, 140), link: "/console/chats",
    }),
  ]);
  const row = (await c.var.db.one<ConversationRow>("SELECT * FROM conversations WHERE id = ?", id))!;
  return c.json({ ok: true, conversation: conversationView(row, name || "Guest", email), token: guestToken?.token ?? null }, 201);
});

chat.get("/chat/:id", async (c) => {
  const row = await conversationAccess(c, c.req.param("id"));
  const after = Number(c.req.query("after") ?? 0) || 0;
  const messages = await messagesFor(c.var.db, row.id, after);
  // Reading the thread — including a poll while it is open — clears the customer badge.
  if (row.customer_unread) {
    await c.var.db.batch([
      c.var.db.stmt("UPDATE conversations SET customer_unread = 0, updated_at = ? WHERE id = ?", Date.now(), row.id),
      c.var.db.stmt("UPDATE conversation_messages SET read_at = ? WHERE conversation_id = ? AND sender = 'staff' AND read_at IS NULL", Date.now(), row.id),
    ]);
  }
  return c.json({ conversation: conversationView(row, row.guest_name || "You", row.guest_email), messages: messages.map(messageView) });
});

chat.post("/chat/:id/messages", async (c) => {
  const row = await conversationAccess(c, c.req.param("id"));
  if (row.status === "closed") throw conflict("This conversation was closed. Start a new one to keep talking.", "CHAT_CLOSED");
  const input = await readBody(c, z.object({ message: z.string({ error: "Write a message." }).trim().min(1, "Write a message.").max(2000) }));
  await limit(c, "chat_message", row.id);
  const now = Date.now();
  await c.var.db.batch([
    c.var.db.stmt("INSERT INTO conversation_messages (id, conversation_id, sender, sender_user_id, body, created_at) VALUES (?,?,'customer',?,?,?)",
      newId("msg"), row.id, c.var.user?.id ?? null, input.message, now),
    c.var.db.stmt("UPDATE conversations SET status = CASE WHEN status = 'pending' THEN 'open' ELSE status END, staff_unread = staff_unread + 1, last_message_at = ?, updated_at = ? WHERE id = ?", now, now, row.id),
    notifyStaffStmt(c.var.db, "messages.manage", { kind: "chat_reply", title: `New reply: ${row.subject}`, body: input.message.slice(0, 140), link: "/console/chats" }),
  ]);
  return c.json({ ok: true, messages: (await messagesFor(c.var.db, row.id, now - 1)).map(messageView) });
});

chat.post("/chat/:id/close", async (c) => {
  const row = await conversationAccess(c, c.req.param("id"));
  await c.var.db.run("UPDATE conversations SET status = 'closed', updated_at = ? WHERE id = ?", Date.now(), row.id);
  return c.json({ ok: true });
});

// ----------------------------------------------------------------- console inbox

export const adminChats = new Hono<AppEnv>();

const canManageChats = (c: Ctx): boolean => Boolean(c.var.user && hasPermission(c.var.user.permissions, "messages.manage"));

adminChats.get("/conversations", async (c) => {
  if (!canManageChats(c)) throw forbidden("You do not have access to chats.", "FORBIDDEN");
  const status = c.req.query("status") ?? "";
  const q = (c.req.query("q") ?? "").trim();
  const clauses: string[] = [];
  const params: string[] = [];
  if (status === "open" || status === "pending" || status === "closed") { clauses.push("c.status = ?"); params.push(status); }
  if (q) { clauses.push("(c.subject LIKE ? OR c.guest_name LIKE ? OR c.guest_email LIKE ? OR u.full_name LIKE ? OR u.email LIKE ?)"); params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`); }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const rows = await c.var.db.all<ConversationRow & { user_name: string | null; user_email: string | null }>(
    `SELECT c.*, u.full_name user_name, u.email user_email FROM conversations c LEFT JOIN users u ON u.id = c.user_id
     ${where} ORDER BY c.last_message_at DESC LIMIT 100`, ...params);
  return c.json({
    conversations: rows.map((row) => ({
      id: row.id, subject: row.subject, status: row.status, name: row.user_name || row.guest_name || "Guest",
      email: row.user_email || row.guest_email, unread: row.staff_unread, lastMessageAt: row.last_message_at, createdAt: row.created_at,
    })),
  });
});

adminChats.get("/conversations/:id", async (c) => {
  if (!canManageChats(c)) throw forbidden("You do not have access to chats.", "FORBIDDEN");
  const row = await conversationAccess(c, c.req.param("id"), true);
  const after = Number(c.req.query("after") ?? 0) || 0;
  const messages = await messagesFor(c.var.db, row.id, after);
  // Reading the thread — including a poll while it is open — clears the staff badge.
  if (row.staff_unread) {
    await c.var.db.batch([
      c.var.db.stmt("UPDATE conversations SET staff_unread = 0, updated_at = ? WHERE id = ?", Date.now(), row.id),
      c.var.db.stmt("UPDATE conversation_messages SET read_at = ? WHERE conversation_id = ? AND sender = 'customer' AND read_at IS NULL", Date.now(), row.id),
    ]);
  }
  const who = await displayName(c.var.db, row);
  return c.json({ conversation: { ...conversationView(row, who.name, who.email), guestName: row.guest_name, guestEmail: row.guest_email, userId: row.user_id, unread: row.staff_unread }, messages: messages.map(messageView) });
});

adminChats.post("/conversations/:id/messages", async (c) => {
  if (!canManageChats(c)) throw forbidden("You do not have access to chats.", "FORBIDDEN");
  const user = c.var.user!;
  const row = await conversationAccess(c, c.req.param("id"), true);
  if (row.status === "closed") throw conflict("Reopen the conversation before replying.", "CHAT_CLOSED");
  const input = await readBody(c, z.object({ message: z.string({ error: "Write a reply." }).trim().min(1, "Write a reply.").max(2000) }));
  const now = Date.now();
  await c.var.db.batch([
    c.var.db.stmt("INSERT INTO conversation_messages (id, conversation_id, sender, sender_user_id, body, created_at) VALUES (?,?,'staff',?,?,?)",
      newId("msg"), row.id, user.id, input.message, now),
    c.var.db.stmt("UPDATE conversations SET status = 'pending', customer_unread = customer_unread + 1, last_message_at = ?, updated_at = ? WHERE id = ?", now, now, row.id),
    ...(row.user_id ? [notifyStmt(c.var.db, row.user_id, "customer", { kind: "chat_reply", title: `New reply from the shop`, body: input.message.slice(0, 140), link: "/" })] : []),
  ]);
  return c.json({ ok: true, messages: (await messagesFor(c.var.db, row.id, now - 1)).map(messageView) });
});

adminChats.patch("/conversations/:id", async (c) => {
  if (!canManageChats(c)) throw forbidden("You do not have access to chats.", "FORBIDDEN");
  const row = await conversationAccess(c, c.req.param("id"), true);
  const input = await readBody(c, z.object({ status: z.enum(["open", "pending", "closed"]) }));
  await c.var.db.run("UPDATE conversations SET status = ?, updated_at = ? WHERE id = ?", input.status, Date.now(), row.id);
  return c.json({ ok: true, status: input.status });
});
