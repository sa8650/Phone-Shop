import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../env";
import { newId } from "../lib/crypto";
import { background, sendEmail, templates } from "../lib/email";
import { notifyStaffStmt } from "../lib/notify";
import { limit } from "../lib/ratelimit";
import { email as emailField, optionalPhone, readBody, text } from "../lib/validate";
import { getSettings } from "../lib/settings";

export const interaction = new Hono<AppEnv>();

/** The public contact form. It always stores the message; email is a notification, never the record. */
interaction.post("/contact", async (c) => {
  const input = await readBody(c, z.object({
    name: text("Your name", 2, 100),
    email: emailField,
    phone: optionalPhone,
    orderNumber: z.string().trim().max(40).optional().default(""),
    topic: z.enum(["general", "order", "payment", "warranty", "return", "product"]).optional().default("general"),
    subject: text("Subject", 3, 120),
    message: text("Message", 20, 3000),
  }));
  await limit(c, "message", input.email);
  const now = Date.now();
  const id = newId("msg");
  await c.var.db.batch([
    c.var.db.stmt(
      "INSERT INTO contact_messages (id, user_id, name, email, phone, order_number, topic, subject, message, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,'new',?,?)",
      id, c.var.user?.id ?? null, input.name, input.email, input.phone, input.orderNumber, input.topic, input.subject, input.message, now, now,
    ),
    notifyStaffStmt(c.var.db, "messages.manage", { kind: "message_new", title: `Message: ${input.subject}`, body: input.message.slice(0, 120), link: "/console/messages" }),
  ]);
  const { site } = await getSettings(c.var.db);
  background(c, async () => {
    await sendEmail(c, { to: input.email, template: templates.contactReceived(input.name, input.subject) });
    if (site.email.senderEmail) {
      // A copy for the team, so a message is not only visible in the console.
      await sendEmail(c, { to: site.email.senderEmail, template: templates.contactReply(input.name, input.subject, input.message) });
    }
  });
  return c.json({ ok: true, id, message: "Thank you. Our team replies during service hours." });
});

interaction.post("/newsletter", async (c) => {
  const input = await readBody(c, z.object({ email: emailField, consent: z.literal(true, { error: "Confirm that you want the newsletter." }) }));
  await limit(c, "newsletter", input.email);
  const now = Date.now();
  await c.var.db.run(
    `INSERT INTO newsletter_subscribers (id, email, status, source, created_at, updated_at) VALUES (?,?,'subscribed','footer',?,?)
     ON CONFLICT (email) DO UPDATE SET status = 'subscribed', updated_at = excluded.updated_at`,
    newId("nws"), input.email, now, now,
  );
  return c.json({ ok: true, message: "You are on the list. Ask us any time and we will take you off." });
});

interaction.get("/reviews/latest", async (c) => {
  const rows = await c.var.db.all<{ id: string; rating: number; body: string; author: string; product: string; slug: string; created_at: number }>(
    `SELECT r.id, r.rating, r.body, u.full_name author, p.name product, p.slug, r.created_at
     FROM reviews r JOIN users u ON u.id = r.user_id JOIN products p ON p.id = r.product_id
     WHERE r.status = 'approved' AND p.status = 'published' ORDER BY r.created_at DESC LIMIT 12`);
  return c.json({ reviews: rows });
});

interaction.get("/notices", async (c) => {
  const { site } = await getSettings(c.var.db);
  return c.json({ announcement: site.navigation.announcement, maintenance: site.general });
});

