import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv, Ctx } from "../../env";
import { newId } from "../../lib/crypto";
import { readBody, text } from "../../lib/validate";
import { conflict, notFound } from "../../lib/errors";
import { requirePermission } from "../../lib/session";
import { auditStmt } from "../../lib/notify";
import { PAYMENT_KINDS, PAYMENT_REQUIREMENTS, listPaymentMethods, type PaymentMethodRow } from "../../services/payments";

export const adminPayments = new Hono<AppEnv>();

const requirementField = z.array(z.enum(PAYMENT_REQUIREMENTS as [string, ...string[]])).max(3).optional().default([]);

const secretFree = z.string().trim().max(600).refine(
  (value) => !/seed phrase|private key|mnemonic|recovery phrase|secret key/i.test(value),
  "Payment details must never contain a private key, seed phrase or recovery phrase.",
);

const methodSchema = z.object({
  label: text("Method name", 2, 40),
  kind: z.enum(PAYMENT_KINDS as [string, ...string[]]).optional().default("custom"),
  instructions: secretFree.optional().default(""),
  accountNumber: secretFree.max(120).optional().default(""),
  accountName: secretFree.max(80).optional().default(""),
  bankName: secretFree.max(80).optional().default(""),
  network: secretFree.max(40).optional().default(""),
  requirements: requirementField,
  position: z.number().int().min(0).max(999).optional(),
  isActive: z.boolean().optional().default(true),
});

type MethodInput = z.infer<typeof methodSchema>;

const slugify = (value: string): string => value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || "method";

async function uniqueCode(c: Ctx, label: string, ignoreId = ""): Promise<string> {
  const base = slugify(label);
  let code = base;
  for (let attempt = 2; attempt < 50; attempt += 1) {
    const clash = await c.var.db.one<{ id: string }>("SELECT id FROM payment_methods WHERE code = ? AND id <> ?", code, ignoreId);
    if (!clash) return code;
    code = `${base}-${attempt}`;
  }
  return `${base}-${Date.now().toString(36)}`;
}

const view = (row: PaymentMethodRow) => ({
  id: row.id, code: row.code, label: row.label, kind: row.kind, instructions: row.instructions,
  accountNumber: row.account_number, accountName: row.account_name, bankName: row.bank_name, network: row.network,
  requirements: JSON.parse(row.requirements) as string[], position: row.position, isActive: Boolean(row.is_active),
  createdAt: row.created_at, updatedAt: row.updated_at,
});

adminPayments.get("/payment-methods", async (c) => {
  requirePermission(c, "settings.shop");
  const rows = await listPaymentMethods(c.var.db, { activeOnly: false });
  const usage = await c.var.db.all<{ method: string; total: number }>("SELECT method, COUNT(*) AS total FROM payments GROUP BY method");
  const used = new Map(usage.map((row) => [row.method, row.total]));
  return c.json({ methods: rows.map((row) => ({ ...view(row), hasPayments: (used.get(row.code) ?? 0) > 0 })) });
});

const writeMethod = async (c: Ctx, id: string, input: MethodInput, code: string, action: string) => {
  const now = Date.now();
  await c.var.db.run(
    `INSERT INTO payment_methods (id, code, label, kind, instructions, account_number, account_name, bank_name, network, requirements, position, is_active, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT (id) DO UPDATE SET label = excluded.label, kind = excluded.kind, instructions = excluded.instructions,
       account_number = excluded.account_number, account_name = excluded.account_name, bank_name = excluded.bank_name,
       network = excluded.network, requirements = excluded.requirements, position = excluded.position,
       is_active = excluded.is_active, updated_at = excluded.updated_at`,
    id, code, input.label, input.kind, input.instructions, input.accountNumber, input.accountName, input.bankName,
    input.network, JSON.stringify(input.requirements), input.position ?? 50, input.isActive ? 1 : 0, now, now,
  );
  await c.var.db.batch([auditStmt(c, action, "payment_method", id, `${input.label} ${action === "payment_methods.create" ? "added" : "updated"}`, {})]);
  return c.var.db.one<PaymentMethodRow>("SELECT * FROM payment_methods WHERE id = ?", id).then((row) => view(row!));
};

adminPayments.post("/payment-methods", async (c) => {
  requirePermission(c, "settings.shop");
  const input = await readBody(c, methodSchema);
  const code = await uniqueCode(c, input.label);
  return c.json({ ok: true, method: await writeMethod(c, newId("pm"), input, code, "payment_methods.create") }, 201);
});

adminPayments.put("/payment-methods/:id", async (c) => {
  requirePermission(c, "settings.shop");
  const existing = await c.var.db.one<PaymentMethodRow>("SELECT * FROM payment_methods WHERE id = ?", c.req.param("id"));
  if (!existing) throw notFound("That payment method no longer exists.");
  const input = await readBody(c, methodSchema);
  // The code stays stable so past payments keep pointing at the same method.
  return c.json({ ok: true, method: await writeMethod(c, existing.id, input, existing.code, "payment_methods.update") });
});

adminPayments.delete("/payment-methods/:id", async (c) => {
  requirePermission(c, "settings.shop");
  const existing = await c.var.db.one<PaymentMethodRow>("SELECT * FROM payment_methods WHERE id = ?", c.req.param("id"));
  if (!existing) throw notFound("That payment method no longer exists.");
  const used = await c.var.db.one<{ total: number }>("SELECT COUNT(*) AS total FROM payments WHERE method = ?", existing.code);
  if ((used?.total ?? 0) > 0) throw conflict("Payments already used this method. Deactivate it instead so old orders keep their label.", "METHOD_IN_USE");
  await c.var.db.batch([
    c.var.db.stmt("DELETE FROM payment_methods WHERE id = ?", existing.id),
    auditStmt(c, "payment_methods.delete", "payment_method", existing.id, `${existing.label} deleted`, {}),
  ]);
  return c.json({ ok: true });
});
