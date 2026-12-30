import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv, Ctx } from "../env";
import { inspectConfig, isProduction } from "../env";
import { decoyHash, hashPassword, needsRehash, newId, safeEqualText, verifyPassword } from "../lib/crypto";
import { AppError, badRequest, conflict, forbidden, unauthorized } from "../lib/errors";
import { auditStmt } from "../lib/notify";
import { limit } from "../lib/ratelimit";
import { clearSessionCookie, createSession, csrfToken, loadUser, requireUser } from "../lib/session";
import { getSettings, saveSettings } from "../lib/settings";
import { email as emailField, optionalPhone, otp as otpField, password as passwordField, readBody, text } from "../lib/validate";
import { mergeGuestCart } from "../services/cart";
import { issueOtp, verifyOtp } from "../services/otp";
import { publicSettings, sessionCounts } from "../services/presentation";
import { background, sendEmail, templates } from "../lib/email";

export const auth = new Hono<AppEnv>();

type UserRow = { id: string; email: string; full_name: string; phone: string | null; password_hash: string; email_verified_at: number | null; status: string; preferred_district: string | null };

const registerSchema = z.object({
  fullName: text("Full name", 2, 100),
  email: emailField,
  password: passwordField,
  phone: optionalPhone,
  acceptTerms: z.literal(true, { error: "Accept the terms to create an account." }),
  marketingOptIn: z.boolean().optional().default(false),
});

/** The payload the browser starts from: who is signed in, the site's public settings and the CSRF token. */
export async function sessionPayload(c: Ctx) {
  const [settings, counts] = await Promise.all([publicSettings(c), sessionCounts(c)]);
  return {
    user: c.var.user
      ? {
        id: c.var.user.id, email: c.var.user.email, fullName: c.var.user.fullName, phone: c.var.user.phone,
        permissions: c.var.user.permissions ?? [], roleName: c.var.user.roleName, preferredDistrict: c.var.user.preferredDistrict,
      }
      : null,
    csrfToken: c.var.user ? await csrfToken(c, c.var.user.sessionId) : "guest",
    ...settings,
    counts,
  };
}

auth.get("/session", async (c) => c.json(await sessionPayload(c)));

auth.post("/register", async (c) => {
  const { site } = await getSettings(c.var.db);
  if (!site.general.signupEnabled) throw forbidden("New accounts are closed right now. You can still order as a guest.", "SIGNUP_CLOSED");
  const input = await readBody(c, registerSchema);
  await limit(c, "register", input.email);
  const existing = await c.var.db.one<UserRow>("SELECT * FROM users WHERE email = ?", input.email);
  if (existing) {
    // The same answer either way, so this form cannot be used to discover who has an account.
    if (!existing.email_verified_at) {
      await limit(c, "otp_send", input.email);
      await issueOtp(c, { id: existing.id, email: existing.email, fullName: existing.full_name }, "verify_email");
    }
    return c.json({ ok: true, email: input.email, next: "verify", message: "If that address can be used, a code is on its way." });
  }
  const now = Date.now();
  const userId = newId("usr");
  const verifyRequired = site.general.emailVerificationRequired;
  await c.var.db.run(
    "INSERT INTO users (id, email, full_name, phone, password_hash, email_verified_at, marketing_opt_in, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,'active',?,?)",
    userId, input.email, input.fullName, input.phone || null, await hashPassword(c.env, input.password), verifyRequired ? null : now, input.marketingOptIn, now, now,
  );
  if (!verifyRequired) {
    // The shop has turned verification off, so the new account is usable immediately.
    c.set("user", await loadUser(c, await createSession(c, userId)));
    await mergeGuestCart(c, userId);
    background(c, () => sendEmail(c, { to: input.email, template: templates.welcome(input.fullName), userId }));
    return c.json({ ok: true, email: input.email, next: "signed-in", message: "Your account is ready.", ...(await sessionPayload(c)) });
  }
  const otp = await issueOtp(c, { id: userId, email: input.email, fullName: input.fullName }, "verify_email");
  return c.json({
    ok: true, email: input.email, next: "verify",
    ...(otp.sent ? {} : { warning: `Your account was created, but the code could not be emailed yet. ${otp.error ?? ""}`.trim() }),
  });
});

auth.post("/verify-email", async (c) => {
  const input = await readBody(c, z.object({ email: emailField, code: otpField }));
  await limit(c, "otp_verify", input.email);
  const user = await c.var.db.one<UserRow>("SELECT * FROM users WHERE email = ?", input.email);
  if (!user) throw badRequest("That code is not correct.", "OTP_INVALID");
  if (user.email_verified_at) throw conflict("That address is already confirmed. Sign in instead.", "ALREADY_VERIFIED");
  await verifyOtp(c, user.id, "verify_email", input.code);
  const now = Date.now();
  await c.var.db.run("UPDATE users SET email_verified_at = ?, updated_at = ? WHERE id = ? AND email_verified_at IS NULL", now, now, user.id);
  c.set("user", await loadUser(c, await createSession(c, user.id)));
  await mergeGuestCart(c, user.id);
  await c.var.db.run(
    "INSERT INTO notifications (id, user_id, audience, kind, title, body, link, created_at) VALUES (?,?,'customer','welcome','Welcome','Your account is ready.','/account',?)",
    newId("ntf"), user.id, now,
  );
  background(c, () => sendEmail(c, { to: user.email, template: templates.welcome(user.full_name), userId: user.id }));
  return c.json({ ok: true, ...(await sessionPayload(c)) });
});

auth.post("/resend-otp", async (c) => {
  const input = await readBody(c, z.object({ email: emailField, purpose: z.enum(["verify_email", "reset_password"]).optional().default("verify_email") }));
  await limit(c, "otp_send", input.email);
  await limit(c, "otp_cooldown", input.email);
  const user = await c.var.db.one<UserRow>("SELECT * FROM users WHERE email = ?", input.email);
  if (user && user.status === "active" && (input.purpose === "reset_password" || !user.email_verified_at)) {
    await issueOtp(c, { id: user.id, email: user.email, fullName: user.full_name }, input.purpose);
  }
  return c.json({ ok: true, message: "If that address can be used, a new code is on its way." });
});

auth.post("/login", async (c) => {
  const input = await readBody(c, z.object({ email: emailField, password: z.string({ error: "Enter your password." }).min(1, "Enter your password.").max(128) }));
  await limit(c, "login", input.email);
  const user = await c.var.db.one<UserRow>("SELECT * FROM users WHERE email = ?", input.email);
  const ok = user ? await verifyPassword(user.password_hash, input.password) : await verifyPassword(await decoyHash(c.env), input.password);
  if (!user || !ok) throw new AppError(401, "INVALID_CREDENTIALS", "That email and password do not match an account.");
  if (user.status !== "active") throw forbidden(user.status === "suspended" ? "This account is suspended. Contact us if you think that is a mistake." : "This account is closed.", "ACCOUNT_INACTIVE");
  const { site } = await getSettings(c.var.db);
  if (!user.email_verified_at) {
    if (site.general.emailVerificationRequired) {
      // Tell the browser which address and where to go, so it can finish verification instead of dead-ending.
      throw new AppError(403, "EMAIL_UNVERIFIED", "Confirm your email address before signing in.", {
        email: user.email, next: "verify", canResend: true,
      });
    }
    await c.var.db.run("UPDATE users SET email_verified_at = ?, updated_at = ? WHERE id = ? AND email_verified_at IS NULL", Date.now(), Date.now(), user.id);
  }
  if (needsRehash(c.env, user.password_hash)) {
    await c.var.db.run("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?", await hashPassword(c.env, input.password), Date.now(), user.id);
  }
  await createSession(c, user.id);
  await mergeGuestCart(c, user.id);
  return c.json({ ok: true, ...(await sessionPayload(c)) });
});

auth.post("/logout", async (c) => {
  if (c.var.user) await c.var.db.run("UPDATE user_sessions SET revoked_at = ? WHERE id = ?", Date.now(), c.var.user.sessionId);
  clearSessionCookie(c);
  return c.json({ ok: true });
});

auth.post("/forgot-password", async (c) => {
  const input = await readBody(c, z.object({ email: emailField }));
  await limit(c, "otp_send", input.email);
  const user = await c.var.db.one<UserRow>("SELECT * FROM users WHERE email = ? AND status = 'active' AND email_verified_at IS NOT NULL", input.email);
  if (user) await issueOtp(c, { id: user.id, email: user.email, fullName: user.full_name }, "reset_password");
  return c.json({ ok: true, message: "If that address has an account, a reset code is on its way." });
});

auth.post("/reset-password", async (c) => {
  const input = await readBody(c, z.object({ email: emailField, code: otpField, password: passwordField }));
  await limit(c, "otp_verify", input.email);
  const user = await c.var.db.one<UserRow>("SELECT * FROM users WHERE email = ?", input.email);
  if (!user) throw badRequest("That code is not correct.", "OTP_INVALID");
  await verifyOtp(c, user.id, "reset_password", input.code);
  const now = Date.now();
  await c.var.db.batch([
    c.var.db.stmt("UPDATE users SET password_hash = ?, password_changed_at = ?, updated_at = ? WHERE id = ?", await hashPassword(c.env, input.password), now, now, user.id),
    // A new password ends every other session.
    c.var.db.stmt("UPDATE user_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL", now, user.id),
  ]);
  clearSessionCookie(c);
  background(c, () => sendEmail(c, { to: user.email, template: templates.passwordChanged(user.full_name), userId: user.id }));
  return c.json({ ok: true, message: "Your password was changed. Sign in with the new one." });
});

/** First administrator only. It works once, needs the setup token, and never sends an email. */
auth.post("/admin-setup", async (c) => {
  const hasAdmin = await c.var.db.one("SELECT 1 FROM admin_members WHERE role_id = 'role_owner' LIMIT 1");
  if (hasAdmin) throw conflict("The first administrator already exists. Ask them to give you a role.", "SETUP_DONE");
  const token = c.env.ADMIN_SETUP_TOKEN?.trim() ?? "";
  if (token.length < 16) throw new AppError(503, "NOT_CONFIGURED", "ADMIN_SETUP_TOKEN is not set in Cloudflare. Add it, deploy, and try again.");
  const input = await readBody(c, z.object({
    token: z.string({ error: "Enter the setup token." }).min(1, "Enter the setup token."),
    fullName: text("Full name", 2, 100),
    email: emailField,
    password: passwordField,
    shopName: z.string().trim().max(80).optional().default(""),
  }));
  await limit(c, "setup_token", "setup");
  if (!safeEqualText(input.token, token)) throw forbidden("That setup token is not correct.", "SETUP_TOKEN");
  const now = Date.now();
  const userId = newId("usr");
  const existing = await c.var.db.one<{ id: string }>("SELECT id FROM users WHERE email = ?", input.email);
  await c.var.db.batch([
    c.var.db.stmt(
      `INSERT INTO users (id, email, full_name, password_hash, email_verified_at, status, created_at, updated_at)
       VALUES (?,?,?,?,?,'active',?,?)
       ON CONFLICT (email) DO UPDATE SET full_name = excluded.full_name, password_hash = excluded.password_hash,
         email_verified_at = excluded.email_verified_at, status = 'active', updated_at = excluded.updated_at`,
      existing?.id ?? userId, input.email, input.fullName, await hashPassword(c.env, input.password), now, now, now,
    ),
    c.var.db.stmt(
      "INSERT OR REPLACE INTO admin_members (user_id, role_id, granted_by, created_at) VALUES ((SELECT id FROM users WHERE email = ?), 'role_owner', NULL, ?)",
      input.email, now,
    ),
    auditStmt(c, "admin.setup", "user", existing?.id ?? userId, `First administrator created for ${input.email}`, {}),
  ]);
  const owner = await c.var.db.one<{ id: string }>("SELECT id FROM users WHERE email = ?", input.email);
  // The first owner usually already knows the shop's name. Save it now so the shop never introduces
  // itself with the built-in name after setup.
  if (input.shopName) await saveSettings(c.var.db, "site", { identity: { siteName: input.shopName } }, existing?.id ?? userId);
  c.set("user", await loadUser(c, await createSession(c, owner!.id)));
  return c.json({ ok: true, ...(await sessionPayload(c)) });
});

/** What a brand-new deployment still needs. Readable without signing in, and it never shows a value. */
export async function setupStatus(c: Ctx) {
  const admin = await c.var.db.one("SELECT 1 FROM admin_members WHERE role_id = 'role_owner' LIMIT 1");
  const { pendingMigrations } = await import("../lib/migrations");
  const [pending, settings] = await Promise.all([pendingMigrations(c.var.db), getSettings(c.var.db, true)]);
  return c.json({
    complete: Boolean(admin),
    pendingMigrations: pending,
    config: inspectConfig(c.env, Boolean(admin)),
    emailSender: Boolean(settings.site.email.senderEmail),
    production: isProduction(c.env),
    signedIn: Boolean(c.var.user),
  });
}

// ---------------------------------------------------------------- account basics

export const accountAuth = new Hono<AppEnv>();

accountAuth.post("/password", async (c) => {
  const user = requireUser(c);
  const input = await readBody(c, z.object({ currentPassword: z.string({ error: "Enter your current password." }).min(1, "Enter your current password.").max(128), password: passwordField }));
  const row = await c.var.db.one<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = ?", user.id);
  if (!row || !(await verifyPassword(row.password_hash, input.currentPassword))) throw unauthorized("Your current password is not correct.");
  await limit(c, "login", user.email);
  const now = Date.now();
  await c.var.db.batch([
    c.var.db.stmt("UPDATE users SET password_hash = ?, password_changed_at = ?, updated_at = ? WHERE id = ?", await hashPassword(c.env, input.password), now, now, user.id),
    c.var.db.stmt("UPDATE user_sessions SET revoked_at = ? WHERE user_id = ? AND id <> ?", now, user.id, user.sessionId),
  ]);
  background(c, () => sendEmail(c, { to: user.email, template: templates.passwordChanged(user.fullName), userId: user.id }));
  return c.json({ ok: true });
});

