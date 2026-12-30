import type { Ctx } from "../env";
import { keyedHash, newId, randomToken, safeEqualText, sixDigitCode } from "../lib/crypto";
import type { Db } from "../lib/db";
import { sendEmail, templates } from "../lib/email";
import { badRequest } from "../lib/errors";

const TTL_MINUTES = 10;
const MAX_ATTEMPTS = 5;

interface OtpRow { id: string; code_hash: string; attempts: number; max_attempts: number; expires_at: number; consumed_at: number | null }

const hashCode = (c: Ctx, otpId: string, code: string) => keyedHash(c.env, `otp:${otpId}`, code);

/**
 * Sends a fresh six-digit code and stores only its keyed hash. Older codes for the same purpose
 * are cancelled, so a code that leaked from an earlier attempt cannot still work.
 */
export async function issueOtp(c: Ctx, user: { id: string; email: string; fullName: string }, purpose: "verify_email" | "reset_password"): Promise<{ sent: boolean; error?: string }> {
  const now = Date.now();
  const otpId = newId("otp");
  const code = sixDigitCode();
  const hash = await hashCode(c, otpId, code);
  await c.var.db.batch([
    c.var.db.stmt("UPDATE email_otps SET consumed_at = ? WHERE user_id = ? AND purpose = ? AND consumed_at IS NULL", now, user.id, purpose),
    c.var.db.stmt(
      "INSERT INTO email_otps (id, user_id, purpose, code_hash, attempts, max_attempts, expires_at, created_at) VALUES (?,?,?,?,0,?,?,?)",
      otpId, user.id, purpose, hash, MAX_ATTEMPTS, now + TTL_MINUTES * 60_000, now,
    ),
  ]);
  const template = purpose === "verify_email" ? templates.verifyEmail(user.fullName, code, TTL_MINUTES) : templates.resetPassword(user.fullName, code, TTL_MINUTES);
  const result = await sendEmail(c, { to: user.email, template, userId: user.id });
  return result.sent ? { sent: true } : { sent: false, error: result.error };
}

/** Checks a code once. A wrong guess uses up an attempt; a used or expired code never works twice. */
export async function verifyOtp(c: Ctx, userId: string, purpose: "verify_email" | "reset_password", code: string): Promise<void> {
  const row = await c.var.db.one<OtpRow>(
    "SELECT id, code_hash, attempts, max_attempts, expires_at, consumed_at FROM email_otps WHERE user_id = ? AND purpose = ? ORDER BY created_at DESC, rowid DESC LIMIT 1",
    userId, purpose,
  );
  if (!row) throw badRequest("Ask for a new code.", "OTP_MISSING");
  if (row.consumed_at) throw badRequest("That code was already used. Ask for a new one.", "OTP_USED");
  if (row.expires_at < Date.now()) throw badRequest("That code has expired. Ask for a new one.", "OTP_EXPIRED");
  if (row.attempts >= row.max_attempts) throw badRequest("Too many wrong codes. Ask for a new one.", "OTP_ATTEMPTS");
  const ok = safeEqualText(await hashCode(c, row.id, code), row.code_hash);
  // The attempt is counted before the answer, so guessing cannot run faster than the limit.
  await c.var.db.run("UPDATE email_otps SET attempts = attempts + 1, consumed_at = CASE WHEN ? THEN ? ELSE consumed_at END WHERE id = ?", ok, Date.now(), row.id);
  if (!ok) throw badRequest("That code is not correct.", "OTP_INVALID");
}

/** Session-independent cleanup of codes that can no longer be used. */
export const purgeOtps = (db: Db, olderThan: number): Promise<number> =>
  db.run("DELETE FROM email_otps WHERE expires_at < ?", olderThan);

export const newResetToken = randomToken;
