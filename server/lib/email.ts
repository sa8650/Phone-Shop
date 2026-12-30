import { isProduction, siteOrigin, type Ctx } from "../env";
import { EMAIL_PLACEHOLDER, EMAIL_TEMPLATES, LOCKED_TEMPLATES, type EmailTemplateKey } from "../../shared/email-templates";
import { formatMoney, ORDER_STATUS_LABEL, paymentMethodLabel } from "../../shared/domain";
import { newId } from "./crypto";
import { getSettings } from "./settings";
import { resolvedSiteName } from "../../shared/settings";

const escapeHtml = (v: string): string => v.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
export const maskEmail = (email: string): string => email.replace(/^(.)[^@]*(@.*)$/, "$1***$2");

export interface Template {
  key: EmailTemplateKey;
  subject: string;
  heading: string;
  /** Plain paragraphs. Escaped before rendering. */
  lines: string[];
  code?: string;
  rows?: [string, string][];
  action?: { label: string; path: string };
  footnote?: string;
}

/** One document for both formats: the text version is what reaches a plain client and our logs. */
function render(t: Template, siteName: string, origin: string, brand: string) {
  const url = t.action ? origin + t.action.path : "";
  const rows = t.rows?.map(([k, v]) => `<tr><td style="padding:8px 0;color:#5a6069;font-size:14px;border-bottom:1px solid #e7e8e4">${escapeHtml(k)}</td><td style="padding:8px 0;font-size:14px;text-align:right;border-bottom:1px solid #e7e8e4">${escapeHtml(v)}</td></tr>`).join("") ?? "";
  const html = `<!doctype html><html lang="en"><body style="margin:0;padding:28px 12px;background:#f2f3ef;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#12151a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;margin:0 auto;background:#ffffff;border:1px solid #dfe1db;border-radius:10px"><tr><td style="padding:30px">
<p style="margin:0 0 22px;font-size:14px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:${escapeHtml(brand)}">${escapeHtml(siteName)}</p>
<h1 style="margin:0 0 14px;font-size:21px;line-height:1.3">${escapeHtml(t.heading)}</h1>
${t.lines.map((l) => `<p style="margin:0 0 12px;font-size:15px;line-height:1.6">${escapeHtml(l)}</p>`).join("")}
${t.code ? `<p style="margin:22px 0;font-size:31px;font-weight:700;letter-spacing:9px;font-family:Menlo,Consolas,monospace">${t.code}</p>` : ""}
${rows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:12px 0">${rows}</table>` : ""}
${t.action ? `<p style="margin:24px 0 6px"><a href="${escapeHtml(url)}" style="display:inline-block;background:${escapeHtml(brand)};color:#ffffff;text-decoration:none;font-size:15px;font-weight:600;padding:12px 22px;border-radius:8px">${escapeHtml(t.action.label)}</a></p>` : ""}
${t.footnote ? `<p style="margin:22px 0 0;font-size:13px;line-height:1.55;color:#5a6069">${escapeHtml(t.footnote)}</p>` : ""}
</td></tr></table></body></html>`;
  const text = [t.heading, "", ...t.lines, ...(t.code ? ["", t.code, ""] : []), ...(t.rows?.map(([k, v]) => `${k}: ${v}`) ?? []), ...(t.action ? ["", `${t.action.label}: ${url}`] : []), ...(t.footnote ? ["", t.footnote] : []), "", siteName].join("\n");
  return { html, text };
}

const money = (minor: number) => formatMoney(minor);

export const templates = {
  verifyEmail: (name: string, code: string, minutes: number): Template => ({
    key: "verifyEmail", subject: `${code} is your verification code`, heading: "Confirm your email address",
    lines: [`Hello ${name},`, "Enter this code to finish creating your account."], code,
    footnote: `The code expires in ${minutes} minutes and works once. If you did not create an account, ignore this email.`,
  }),
  resetPassword: (name: string, code: string, minutes: number): Template => ({
    key: "resetPassword", subject: `${code} is your password reset code`, heading: "Choose a new password",
    lines: [`Hello ${name},`, "Enter this code to set a new password."], code,
    footnote: `The code expires in ${minutes} minutes and works once. If you did not ask for this, your password is unchanged.`,
  }),
  passwordChanged: (name: string): Template => ({
    key: "passwordChanged", subject: "Your password was changed", heading: "Your password was changed",
    lines: [`Hello ${name},`, "Your password was changed and other devices were signed out."],
    footnote: "If this was not you, reset your password now and contact us.",
  }),
  welcome: (name: string): Template => ({
    key: "welcome", subject: "Welcome aboard", heading: "Your account is ready",
    lines: [`Hello ${name},`, "Your email address is confirmed. You can now track orders, save a wishlist and review products you have bought."],
    action: { label: "Start shopping", path: "/shop" },
  }),
  orderPlaced: (name: string, orderNumber: string, rows: [string, string][], path: string): Template => ({
    key: "orderPlaced", subject: `Order received: ${orderNumber}`, heading: "We received your order",
    lines: [`Hello ${name},`, "Thank you. Our team has been notified and will confirm your order shortly."],
    rows: [["Order", orderNumber], ...rows], action: { label: "View your order", path },
  }),
  orderUpdate: (name: string, orderNumber: string, status: string, rows: [string, string][], path: string): Template => ({
    key: "orderUpdate", subject: `${status}: ${orderNumber}`, heading: status,
    lines: [`Hello ${name},`, `Your order ${orderNumber} is now: ${status}.`],
    rows: [["Order", orderNumber], ...rows], action: { label: "Track your order", path },
  }),
  shipment: (name: string, orderNumber: string, courier: string, consignment: string, path: string): Template => ({
    key: "orderUpdate", subject: `On its way: ${orderNumber}`, heading: "Your parcel is with the courier",
    lines: [`Hello ${name},`, `We handed order ${orderNumber} to ${courier}.`],
    rows: [["Order", orderNumber], ["Courier", courier], ["Consignment number", consignment || "Not recorded yet"]],
    action: { label: "Track your order", path },
  }),
  paymentVerified: (name: string, orderNumber: string, amount: number, status: string, path: string): Template => ({
    key: "paymentVerified", subject: `Payment confirmed: ${orderNumber}`, heading: "We confirmed your payment",
    lines: [`Hello ${name},`, `We verified ${money(amount)} for order ${orderNumber}.`],
    rows: [["Order", orderNumber], ["Amount", money(amount)], ["Payment status", status]], action: { label: "View your order", path },
  }),
  paymentRejected: (name: string, orderNumber: string, reason: string, path: string): Template => ({
    key: "paymentRejected", subject: `We could not match your payment: ${orderNumber}`, heading: "Your payment needs attention",
    lines: [`Hello ${name},`, "We could not match the payment you sent with order " + orderNumber + ".", reason],
    action: { label: "Open your order", path },
  }),
  orderCancelled: (name: string, orderNumber: string, reason: string, path: string): Template => ({
    key: "orderCancelled", subject: `Order cancelled: ${orderNumber}`, heading: "Your order was cancelled",
    lines: [`Hello ${name},`, `Order ${orderNumber} has been cancelled.`, reason],
    action: { label: "View the order", path },
  }),
  newOrder: (orderNumber: string, rows: [string, string][], path: string): Template => ({
    key: "newOrder", subject: `New order ${orderNumber}`, heading: "A new order arrived",
    lines: ["Check the stock, confirm the order and tell the customer what happens next."],
    rows: [["Order", orderNumber], ...rows], action: { label: "Open it in the console", path },
  }),
  returnUpdate: (name: string, orderNumber: string, status: string, note: string, path: string): Template => ({
    key: "returnUpdate", subject: `Return update: ${orderNumber}`, heading: `Return ${status}`,
    lines: [`Hello ${name},`, note || `The return on order ${orderNumber} is now: ${status}.`],
    action: { label: "Open the order", path },
  }),
  contactReceived: (name: string, subject: string): Template => ({
    key: "contactReceived", subject: "We received your message", heading: "Your message reached us",
    lines: [`Hello ${name},`, `Thank you for writing about "${subject}". Our team replies during service hours.`],
    footnote: "If your question is about an order, keep the order number in your reply so we can find it quickly.",
  }),
  contactReply: (name: string, subject: string, reply: string): Template => ({
    key: "contactReply", subject: `Re: ${subject}`, heading: "A reply from our team",
    lines: [`Hello ${name},`, reply], footnote: "Reply to this email to continue the conversation.",
  }),
  lowStock: (product: string, variant: string, stock: number): Template => ({
    key: "lowStock", subject: `Low stock: ${product}`, heading: "A variant is running low",
    lines: [`${product} · ${variant} has ${stock} left.`], action: { label: "Open the catalogue", path: "/console/products" },
  }),
  test: (sender: string): Template => ({
    key: "test", subject: "Test email from your shop", heading: "Email delivery works",
    lines: [`This test was sent from ${sender}.`, "Verification codes and order updates will leave from this address."],
  }),
};

export type Mail = { to: string; template: Template; userId?: string | null; orderId?: string | null; replyTo?: { email: string; name: string } };

const BREVO = "https://api.brevo.com/v3";
const apiKey = (c: Ctx): string => c.env.BREVO_API_KEY?.trim() ?? "";

/** What is still missing before email can be sent, or null when it is configured. */
export async function emailGap(c: Ctx): Promise<"key" | "sender" | null> {
  if (!apiKey(c)) return "key";
  return (await getSettings(c.var.db)).site.email.senderEmail ? null : "sender";
}
const GAPS = {
  key: "BREVO_API_KEY is missing. Add it as a secret in Cloudflare Pages and deploy again.",
  sender: "No sender address is set. Add one in Site Settings, Email.",
};

const callBrevo = (c: Ctx, path: string, body?: unknown): Promise<Response> =>
  fetch(BREVO + path, {
    method: body ? "POST" : "GET",
    headers: { "api-key": apiKey(c), accept: "application/json", ...(body ? { "content-type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(10_000),
  });

/** Turns a refusal into something an administrator can act on. Brevo's own text is not repeated, as it can hold addresses. */
async function refusal(res: Response): Promise<string> {
  const { code = "", message = "" } = (await res.json().catch(() => ({}))) as { code?: string; message?: string };
  if (/\bIP\b/.test(message)) return "Brevo blocked this site's IP address. In Brevo, open Settings, Security, Authorized IPs and deactivate blocking for API keys. Cloudflare has no fixed address to allow.";
  if (res.status === 401) return "Brevo did not accept the API key. Create a new key in Brevo, save it in Cloudflare as BREVO_API_KEY and deploy again.";
  if (res.status === 402 || /credits/i.test(code)) return "The Brevo account has no emails left. The free plan has a daily limit.";
  if (res.status === 403 || ["permission_denied", "account_under_validation"].includes(code)) return "Brevo has not activated sending for this account. Sign in to Brevo and look for a message there.";
  if (/sender/i.test(message)) return "Brevo does not accept the sender address. Verify it in Brevo under Senders, Domains, IPs.";
  return `Brevo refused the request (${res.status}${/^[\w-]{1,40}$/.test(code) ? `, ${code}` : ""}).`;
}

export interface EmailStatus { provider: "ready" | "missing" | "problem"; sender: "ready" | "missing" | "unverified" | "unknown"; message: string }

/** Asks Brevo whether the key works and the sender is verified. Brevo accepts mail from unverified senders and drops it later, so sending alone proves little. */
export async function checkEmail(c: Ctx): Promise<EmailStatus> {
  const { senderEmail } = (await getSettings(c.var.db)).site.email;
  const unchecked = senderEmail ? "unknown" : "missing";
  if (!apiKey(c)) return { provider: "missing", sender: unchecked, message: GAPS.key };
  try {
    const [senders, domains] = await Promise.all([callBrevo(c, "/senders"), callBrevo(c, "/senders/domains")]);
    const known = domains.ok ? (((await domains.json()) as { domains?: { domain_name: string; authenticated: boolean }[] }).domains ?? []) : null;
    if (!senders.ok) return { provider: "problem", sender: unchecked, message: await refusal(senders) };
    const list = ((await senders.json()) as { senders?: { email: string; active: boolean }[] }).senders ?? [];
    if (!senderEmail) return { provider: "ready", sender: "missing", message: GAPS.sender };
    const authenticated = known?.some((d) => d.authenticated && d.domain_name.toLowerCase() === senderEmail.split("@")[1]);
    if (authenticated) return { provider: "ready", sender: "ready", message: "Email is ready." };
    if (list.some((s) => s.active && s.email.toLowerCase() === senderEmail)) return { provider: "ready", sender: "ready", message: known ? "Emails are sent, but Brevo replaces this address with one of its own until you authenticate your domain in Brevo." : "Email is ready." };
    if (!known) return { provider: "ready", sender: "unknown", message: "Brevo does not list this sender address. Send a test email and check that it arrives." };
    return { provider: "ready", sender: "unverified", message: "Brevo does not accept this sender yet. Add and verify it in Brevo under Senders, Domains, IPs." };
  } catch {
    return { provider: "problem", sender: unchecked, message: "Brevo could not be reached. Try again in a few minutes." };
  }
}

/** Wording an administrator may have changed. Locked templates never read from settings. */
async function wording(c: Ctx, t: Template): Promise<Template> {
  const { site } = await getSettings(c.var.db);
  const override = LOCKED_TEMPLATES.includes(t.key) ? undefined : site.email.templates[t.key];
  if (!override) return t;
  return { ...t, subject: override.subject || t.subject, heading: override.heading || t.heading, footnote: override.footer || t.footnote };
}

/**
 * Sends through Brevo and records the outcome. The body is never stored, so a verification code
 * cannot end up in the log. A refusal is reported, not swallowed: the caller decides what to say.
 */
export async function sendEmail(c: Ctx, mail: Mail): Promise<{ sent: boolean; error?: string }> {
  const { site, shop } = await getSettings(c.var.db);
  const template = await wording(c, mail.template);
  const siteName = resolvedSiteName(site);
  const senderEmail = site.email.senderEmail;
  const replyEmail = shop.business.supportEmail || senderEmail;
  const sender = { name: (site.email.senderName || siteName).slice(0, 80), email: senderEmail };
  const rendered = render(template, siteName, siteOrigin(c), site.appearance.brandColor || "#1f3cff");
  const subject = template.subject.replaceAll(EMAIL_PLACEHOLDER, siteName).slice(0, 200);
  const log = (status: "sent" | "failed", error = "") =>
    c.var.db.run(
      "INSERT INTO email_logs (id, user_id, to_email, template, subject, status, error, order_id, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
      newId("eml"), mail.userId ?? null, maskEmail(mail.to), template.key, subject.slice(0, 200), status, error.slice(0, 300), mail.orderId ?? null, Date.now(),
    ).catch(() => undefined);

  if (!apiKey(c) || !senderEmail) {
    // Development without Brevo: the code is printed so a developer can continue. Live sites never do this.
    if (!isProduction(c.env) && template.code) console.info(`[email] ${template.key} code for ${maskEmail(mail.to)}: ${template.code}`);
    const gap = !apiKey(c) ? GAPS.key : GAPS.sender;
    await log("failed", gap);
    return { sent: false, error: gap };
  }
  try {
    const res = await callBrevo(c, "/smtp/email", {
      sender, to: [{ email: mail.to }], subject, htmlContent: rendered.html, textContent: rendered.text,
      ...(replyEmail ? { replyTo: { email: replyEmail, name: shop.business.legalName || siteName } } : {}),
      ...(mail.replyTo ? { replyTo: mail.replyTo } : {}),
      headers: { "X-Entity-Ref-ID": newId("eml") },
    });
    if (!res.ok) {
      const error = await refusal(res);
      await log("failed", error);
      return { sent: false, error };
    }
    await log("sent");
    return { sent: true };
  } catch {
    const error = "Brevo could not be reached.";
    await log("failed", error);
    return { sent: false, error };
  }
}

/** Customer-facing labels used in order emails, kept next to the templates so they cannot drift. */
export const describePayment = (method: string, amount: number, status: string): [string, string][] => [
  ["Payment method", paymentMethodLabel(method)],
  ["Amount", money(amount)],
  ["Payment status", status],
];
export const describeStatus = (status: string): string => ORDER_STATUS_LABEL[status as keyof typeof ORDER_STATUS_LABEL] ?? status;
export { EMAIL_TEMPLATES };

/** Runs work after the response, on the platform's background queue. */
export function background(c: Ctx, work: () => Promise<unknown>): void {
  const task = work().catch((err: unknown) => console.error("background email failed", err instanceof Error ? err.message : "unknown"));
  try { c.executionCtx.waitUntil(task); } catch { void task; }
}
