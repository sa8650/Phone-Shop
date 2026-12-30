import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { Check, ShieldCheck, Sparkles, Truck } from "lucide-react";
import { ApiError, get, post } from "../lib/api";
import { useDocumentTitle } from "../lib/hooks";
import { useSession } from "../lib/session";
import { useToast } from "../lib/toast";
import { Alert, Button, Checkbox, Field, Input, Loading, PasswordInput } from "../components/ui";

type Mode = "login" | "register" | "verify" | "forgot" | "reset";

const TITLES: Record<Mode, { title: string; sub: string }> = {
  login: { title: "Welcome back", sub: "Sign in to see your orders, saved devices and messages." },
  register: { title: "Create your account", sub: "One account for orders, wishlists, reviews and support." },
  verify: { title: "Confirm your email", sub: "Enter the six-digit code we sent. It expires ten minutes after it was sent." },
  forgot: { title: "Reset your password", sub: "Enter your email address and we will send a six-digit code to it." },
  reset: { title: "Choose a new password", sub: "Enter the code from the email and a new password of at least 10 characters." },
};

const emailLooksValid = (value: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value.trim());
const digits = (value: string, max: number) => value.replace(/[^\d]/g, "").slice(0, max);

export function AuthPage({ mode: initialMode }: { mode: Mode }) {
  const { site, user, refresh } = useSession();
  const { push } = useToast();
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [form, setForm] = useState({
    fullName: "", email: search.get("email") ?? "", phone: "", password: "", newPassword: "", code: digits(search.get("code") ?? "", 6),
  });
  const [accept, setAccept] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [resending, setResending] = useState(false);
  useDocumentTitle(`${TITLES[mode].title} | ${site.seo.titleSuffix || site.name}`);

  useEffect(() => { setMode(initialMode); }, [initialMode]);
  useEffect(() => {
    get<{ complete: boolean }>("/setup-status").then((status) => setConfigured(status.complete)).catch(() => setConfigured(true));
  }, []);
  useEffect(() => {
    if (user && (mode === "login" || mode === "register")) navigate("/account", { replace: true });
  }, [user, mode, navigate]);

  const set = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }));

  /** A sign-in that stopped at an unconfirmed address moves straight to the code step. */
  const resumeVerification = async (email: string, reason?: string) => {
    setMode("verify");
    setForm((current) => ({ ...current, email, code: "" }));
    setFields({});
    setError(null);
    setNotice(reason ?? `We sent a fresh six-digit code to ${email}.`);
    navigate(`/verify-email?email=${encodeURIComponent(email)}`, { replace: true });
  };

  const resend = async () => {
    if (!emailLooksValid(form.email)) { setFields({ email: "Enter the email address you registered with." }); return; }
    setResending(true); setError(null);
    try {
      await post("/auth/resend-otp", { email: form.email.trim(), purpose: mode === "reset" ? "reset_password" : "verify_email" });
      setNotice(`A new code is on its way to ${form.email.trim()}.`);
    } catch (err) { setError(err instanceof Error ? err.message : "The code could not be resent yet."); }
    finally { setResending(false); }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true); setError(null); setFields({}); setNotice(null);
    const local: Record<string, string> = {};
    if (mode !== "reset") {
      if (!emailLooksValid(form.email)) local.email = "Enter a valid email address.";
    }
    if (mode === "register" && form.fullName.trim().length < 2) local.fullName = "Tell us your full name.";
    if (mode === "register" && form.phone && !/^01[3-9]\d{8}$/.test(form.phone)) local.phone = "Use an 11-digit mobile number, or leave it empty.";
    if ((mode === "login" || mode === "register") && form.password.length < (mode === "register" ? 10 : 1)) {
      local.password = mode === "register" ? "Use at least 10 characters." : "Enter your password.";
    }
    if (mode === "reset" && form.newPassword.length < 10) local.newPassword = "Use at least 10 characters.";
    if ((mode === "verify" || mode === "reset") && form.code.length !== 6) local.code = "Enter the six-digit code.";
    if (mode === "register" && !accept) local.accept = "Please accept the terms to continue.";
    if (Object.keys(local).length) { setFields(local); setBusy(false); return; }

    try {
      if (mode === "login") {
        await post("/auth/login", { email: form.email.trim(), password: form.password });
        await refresh();
        push("Signed in");
        navigate("/account");
      } else if (mode === "register") {
        const result = await post<{ warning?: string; next?: string }>("/auth/register", {
          fullName: form.fullName.trim(), email: form.email.trim(), phone: form.phone, password: form.password,
          acceptTerms: accept, marketingOptIn: marketing,
        });
        if (result.next === "signed-in") { await refresh(); push("Your account is ready"); navigate("/account"); return; }
        await resumeVerification(form.email.trim(), result.warning ?? `We sent a six-digit code to ${form.email.trim()}.`);
      } else if (mode === "verify") {
        await post("/auth/verify-email", { email: form.email.trim(), code: form.code.trim() });
        await refresh();
        push("Email confirmed. Welcome.");
        navigate("/account");
      } else if (mode === "forgot") {
        await post("/auth/forgot-password", { email: form.email.trim() });
        setMode("reset");
        setNotice("If that address has an account, a code is on its way. Enter it below with a new password.");
        navigate(`/reset-password?email=${encodeURIComponent(form.email.trim())}`, { replace: true });
      } else {
        await post("/auth/reset-password", { email: form.email.trim(), code: form.code.trim(), password: form.newPassword });
        push("Password changed. Sign in with the new one.");
        navigate("/login");
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === "EMAIL_UNVERIFIED") {
        const email = typeof err.details.email === "string" ? err.details.email : form.email.trim();
        await resumeVerification(email, "Your address is not confirmed yet. We are taking you to the code step; you can send a fresh code there.");
      } else if (err && typeof err === "object" && "fields" in err) {
        const apiError = err as { message: string; fields: Record<string, string> };
        setFields(apiError.fields ?? {});
        setError(apiError.message);
      } else setError(err instanceof Error ? err.message : "That did not work. Try again.");
    } finally { setBusy(false); }
  };

  if (configured === false) {
    return (
      <div className="wrap py-16">
        <div className="mx-auto max-w-lg text-center">
          <p className="mono text-[var(--brand)]">Not set up yet</p>
          <h1 className="display mt-2 text-3xl">The shop needs its first administrator</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">Until that exists, accounts cannot be created. Open the setup page and use the setup token from your Cloudflare secrets.</p>
          <Link to="/setup" className="btn btn-primary mt-5">Open setup</Link>
        </div>
      </div>
    );
  }

  const busyText = mode === "login" ? "Signing in" : mode === "register" ? "Creating account" : mode === "verify" ? "Confirming" : mode === "forgot" ? "Sending code" : "Saving password";
  const action = mode === "login" ? "Sign in" : mode === "register" ? "Create account" : mode === "verify" ? "Confirm email" : mode === "forgot" ? "Send the code" : "Save new password";
  const verificationOff = mode === "register" && !site.general.emailVerificationRequired;

  return (
    <div className="wrap py-6 sm:py-10">
      <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="card p-4 shadow-[0_1px_0_var(--line)] sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="mono text-[var(--brand)]">{mode === "verify" ? "One more step" : "Your account"}</p>
              <h1 className="display mt-1 text-2xl sm:text-3xl">{TITLES[mode].title}</h1>
              <p className="mt-1.5 max-w-md text-sm text-[var(--muted)]">{TITLES[mode].sub}</p>
            </div>
            <span className="hidden size-10 shrink-0 place-items-center rounded-full bg-[var(--soft)] text-[var(--brand)] sm:grid" aria-hidden>
              <ShieldCheck size={18} />
            </span>
          </div>

          {notice ? <div className="mt-4"><Alert tone="ok">{notice}</Alert></div> : null}
          {error ? <div className="mt-4"><Alert tone="danger">{error}</Alert></div> : null}
          {verificationOff ? <div className="mt-4"><Alert tone="info">Email verification is switched off for this shop, so your account works as soon as you create it.</Alert></div> : null}

          <form onSubmit={submit} className="mt-5 grid gap-3" noValidate>
            {mode !== "reset" ? (
              <Field label="Email address" error={fields.email} htmlFor="email">
                <Input id="email" type="email" autoComplete="email" inputMode="email" value={form.email} aria-invalid={Boolean(fields.email)}
                  placeholder="you@example.com" readOnly={mode === "verify"} onChange={(e) => set("email", e.target.value)} />
              </Field>
            ) : null}

            {mode === "register" ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Full name" error={fields.fullName} htmlFor="fullName">
                  <Input id="fullName" autoComplete="name" value={form.fullName} aria-invalid={Boolean(fields.fullName)} placeholder="As it should appear on orders" onChange={(e) => set("fullName", e.target.value)} />
                </Field>
                <Field label="Mobile number" optional error={fields.phone} htmlFor="phone">
                  <Input id="phone" inputMode="tel" autoComplete="tel" value={form.phone} aria-invalid={Boolean(fields.phone)} placeholder="01XXXXXXXXX" onChange={(e) => set("phone", digits(e.target.value, 11))} />
                </Field>
              </div>
            ) : null}

            {mode === "login" ? (
              <Field label="Password" error={fields.password} htmlFor="password">
                <PasswordInput id="password" autoComplete="current-password" value={form.password} aria-invalid={Boolean(fields.password)} onChange={(e) => set("password", e.target.value)} />
              </Field>
            ) : null}
            {mode === "register" ? (
              <Field label="Password" error={fields.password} htmlFor="password" hint="At least 10 characters. A short sentence works well.">
                <PasswordInput id="password" autoComplete="new-password" value={form.password} aria-invalid={Boolean(fields.password)} onChange={(e) => set("password", e.target.value)} />
              </Field>
            ) : null}
            {mode === "reset" ? (
              <>
                <Field label="Email address" error={fields.email} htmlFor="reset-email">
                  <Input id="reset-email" type="email" autoComplete="email" value={form.email} aria-invalid={Boolean(fields.email)} readOnly onChange={(e) => set("email", e.target.value)} />
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Six-digit code" error={fields.code ?? fields.email} htmlFor="code">
                    <Input id="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={form.code} className="font-mono tracking-[0.3em]" onChange={(e) => set("code", digits(e.target.value, 6))} />
                  </Field>
                  <Field label="New password" error={fields.password} htmlFor="newPassword" hint="At least 10 characters.">
                    <PasswordInput id="newPassword" autoComplete="new-password" value={form.newPassword} aria-invalid={Boolean(fields.password)} onChange={(e) => set("newPassword", e.target.value)} />
                  </Field>
                </div>
              </>
            ) : null}
            {mode === "verify" ? (
              <Field label="Six-digit code" error={fields.code} htmlFor="code" hint={`Sent to ${form.email || "your email"}. It expires ten minutes after it was sent.`}>
                <Input id="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={form.code}
                  className="font-mono text-base tracking-[0.4em]" autoFocus onChange={(e) => set("code", digits(e.target.value, 6))} />
              </Field>
            ) : null}

            {mode === "register" ? (
              <div className="space-y-2 pt-0.5">
                <Checkbox checked={accept} onChange={setAccept} label={<>I agree to the <Link to="/terms" className="link">terms</Link> and <Link to="/privacy" className="link">privacy policy</Link>.</>} />
                <Checkbox checked={marketing} onChange={setMarketing} label="Send me stock news occasionally" hint="Ask us to stop and we take you off the list." />
                {fields.accept ? <p className="field-error">{fields.accept}</p> : null}
              </div>
            ) : null}

            <Button type="submit" className="mt-1 w-full" loading={busy} disabled={mode === "register" && !accept}>
              {busy ? busyText : action}
            </Button>
          </form>

          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[var(--muted)]">
            {mode === "login" ? <><Link to="/forgot-password" className="link">Forgot password?</Link><span aria-hidden>·</span><span>New here? <Link to="/register" className="link">Create an account</Link></span></> : null}
            {mode === "register" ? <span>Already registered? <Link to="/login" className="link">Sign in</Link></span> : null}
            {mode === "verify" ? <><span>Didn&apos;t get it?</span><button type="button" className="link" disabled={resending} onClick={() => void resend()}>{resending ? "Sending…" : "Send a new code"}</button><span aria-hidden>·</span><Link to={`/login?email=${encodeURIComponent(form.email)}`} className="link">Use another address</Link></> : null}
            {mode === "reset" ? <><span>Remembered it?</span><Link to="/login" className="link">Sign in</Link><span aria-hidden>·</span><button type="button" className="link" disabled={resending} onClick={() => void resend()}>{resending ? "Sending…" : "Resend code"}</button></> : null}
            {mode === "forgot" ? <span>Remembered it? <Link to="/login" className="link">Sign in</Link></span> : null}
          </div>
        </div>

        <aside className="space-y-3">
          <div className="card overflow-hidden p-4 sm:p-5">
            <p className="mono text-[var(--brand)]">Why sign in</p>
            <ul className="mt-3 space-y-3 text-sm">
              {[
                ["Every order in one place", "Status, payments, returns and invoices."],
                ["A wishlist that stays", "Saved devices follow you between browsers and phones."],
                ["Reviews from delivered orders", "Only a buyer whose order was delivered can write one."],
              ].map(([title, body]) => (
                <li key={title} className="flex gap-2.5">
                  <Check size={15} className="mt-0.5 shrink-0 text-[var(--ok)]" aria-hidden />
                  <span><span className="block font-semibold">{title}</span><span className="block text-xs text-[var(--muted)]">{body}</span></span>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex items-center gap-2.5 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--soft)] px-3.5 py-3 text-xs text-[var(--muted)]">
            <Truck size={16} className="shrink-0 text-[var(--ink)]" aria-hidden />
            <span>Order as a guest any time. <Link to="/shop" className="link">Browse the shop</Link></span>
          </div>
          <div className="flex items-center gap-2.5 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--soft)] px-3.5 py-3 text-xs text-[var(--muted)]">
            <Sparkles size={16} className="shrink-0 text-[var(--ink)]" aria-hidden />
            <span>Questions before buying? The chat bubble is on every shop page.</span>
          </div>
        </aside>
      </div>
      {mode === "login" && configured === null ? <div className="mx-auto mt-4 max-w-5xl"><Loading rows={1} /></div> : null}
    </div>
  );
}
