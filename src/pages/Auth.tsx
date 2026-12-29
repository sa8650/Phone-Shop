import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { get, post } from "../lib/api";
import { useDocumentTitle } from "../lib/hooks";
import { useSession } from "../lib/session";
import { useToast } from "../lib/toast";
import { Alert, Button, Checkbox, ErrorNote, Field, Input, Loading } from "../components/ui";

type Mode = "login" | "register" | "verify" | "forgot" | "reset";

const TITLES: Record<Mode, { title: string; sub: string }> = {
  login: { title: "Sign in", sub: "Your orders, wishlist and reviews, all in one place." },
  register: { title: "Create an account", sub: "We send a six-digit code to confirm the address. No password over email, ever." },
  verify: { title: "Confirm your email", sub: "Enter the six-digit code from the message we just sent." },
  forgot: { title: "Forgot your password", sub: "We will email a six-digit code that expires in ten minutes." },
  reset: { title: "Choose a new password", sub: "Use the code from the email, then pick something long and unique." },
};

export function AuthPage({ mode }: { mode: Mode }) {
  const { site, user, refresh } = useSession();
  const { push } = useToast();
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const [form, setForm] = useState({ fullName: "", email: search.get("email") ?? "", phone: "", password: "", newPassword: "", code: search.get("code") ?? "" });
  const [accept, setAccept] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [configured, setConfigured] = useState<boolean | null>(null);
  useDocumentTitle(`${TITLES[mode].title} | ${site.name}`);

  useEffect(() => {
    get<{ complete: boolean }>("/setup-status").then((status) => setConfigured(status.complete)).catch(() => setConfigured(true));
  }, []);
  useEffect(() => {
    if (user && (mode === "login" || mode === "register")) navigate("/account", { replace: true });
  }, [user, mode, navigate]);

  const set = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true); setError(null); setFields({}); setNotice(null);
    try {
      if (mode === "login") {
        await post("/auth/login", { email: form.email.trim(), password: form.password });
        await refresh();
        push("Signed in");
        navigate("/account");
      } else if (mode === "register") {
        const result = await post<{ warning?: string }>("/auth/register", { fullName: form.fullName.trim(), email: form.email.trim(), phone: form.phone, password: form.password, acceptTerms: accept, marketingOptIn: marketing });
        setNotice(result.warning ?? "Check your inbox for the six-digit code.");
        navigate(`/verify-email?email=${encodeURIComponent(form.email.trim())}`);
      } else if (mode === "verify") {
        await post("/auth/verify-email", { email: form.email.trim(), code: form.code.trim() });
        await refresh();
        push("Email confirmed. Welcome.");
        navigate("/account");
      } else if (mode === "forgot") {
        await post("/auth/forgot-password", { email: form.email.trim() });
        setNotice("If that address has an account, a code is on its way.");
        navigate(`/reset-password?email=${encodeURIComponent(form.email.trim())}`);
      } else {
        await post("/auth/reset-password", { email: form.email.trim(), code: form.code.trim(), password: form.newPassword });
        push("Password changed. Sign in with the new one.");
        navigate("/login");
      }
    } catch (err) {
      if (err && typeof err === "object" && "fields" in err) {
        const apiError = err as { message: string; fields: Record<string, string> };
        setFields(apiError.fields ?? {});
        setError(apiError.message);
      } else setError(err instanceof Error ? err.message : "That did not work.");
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

  const busyText = mode === "login" ? "Signing in" : mode === "register" ? "Creating your account" : mode === "verify" ? "Confirming" : mode === "forgot" ? "Sending the code" : "Saving the password";

  return (
    <div className="wrap grid gap-10 py-12 lg:grid-cols-[1fr_1fr] lg:items-start">
      <div className="mx-auto w-full max-w-md">
        <p className="mono text-[var(--brand)]">Account</p>
        <h1 className="display mt-1 text-3xl">{TITLES[mode].title}</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">{TITLES[mode].sub}</p>

        {notice ? <div className="mt-4"><Alert tone="ok">{notice}</Alert></div> : null}
        {error ? <div className="mt-4"><ErrorNote error={new Error(error)} /></div> : null}

        <form onSubmit={submit} className="mt-5 space-y-3" noValidate>
          {(mode === "register" || mode === "verify" || mode === "forgot" || mode === "reset" || mode === "login") ? (
            <Field label="Email address" error={fields.email} htmlFor="email"><Input id="email" type="email" autoComplete="email" value={form.email} aria-invalid={Boolean(fields.email)} onChange={(e) => set("email", e.target.value)} disabled={mode === "verify" || mode === "reset"} /></Field>
          ) : null}
          {mode === "register" ? (
            <>
              <Field label="Full name" error={fields.fullName} htmlFor="fullName"><Input id="fullName" autoComplete="name" value={form.fullName} onChange={(e) => set("fullName", e.target.value)} /></Field>
              <Field label="Mobile number" error={fields.phone} htmlFor="phone"><Input id="phone" inputMode="tel" autoComplete="tel" value={form.phone} onChange={(e) => set("phone", e.target.value.replace(/[^\d]/g, "").slice(0, 11))} /></Field>
            </>
          ) : null}
          {mode === "login" ? <Field label="Password" error={fields.password} htmlFor="password"><Input id="password" type="password" autoComplete="current-password" value={form.password} onChange={(e) => set("password", e.target.value)} /></Field> : null}
          {mode === "register" ? <Field label="Password" error={fields.password} htmlFor="password" hint="At least 10 characters. A short sentence works well."><Input id="password" type="password" autoComplete="new-password" value={form.password} onChange={(e) => set("password", e.target.value)} /></Field> : null}
          {mode === "reset" ? <Field label="New password" error={fields.password} htmlFor="newPassword" hint="At least 10 characters."><Input id="newPassword" type="password" autoComplete="new-password" value={form.newPassword} onChange={(e) => set("newPassword", e.target.value)} /></Field> : null}
          {mode === "verify" || mode === "reset" ? (
            <Field label="Six-digit code" error={fields.code} htmlFor="code" hint="It expires ten minutes after it was sent.">
              <Input id="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={form.code} onChange={(e) => set("code", e.target.value.replace(/[^\d]/g, "").slice(0, 6))} className="tracking-[0.4em] font-mono" />
            </Field>
          ) : null}
          {mode === "register" ? (
            <div className="space-y-2 pt-1">
              <Checkbox checked={accept} onChange={setAccept} label={<>I agree to the <Link to="/terms" className="link">terms</Link> and <Link to="/privacy" className="link">privacy policy</Link>.</>} />
              <Checkbox checked={marketing} onChange={setMarketing} label="Send me stock news occasionally" hint="You can unsubscribe from any email." />
            </div>
          ) : null}

          <Button type="submit" size="lg" className="w-full" loading={busy} disabled={mode === "register" && !accept}>{busy && busyText} {!busy ? (mode === "login" ? "Sign in" : mode === "register" ? "Create account" : mode === "verify" ? "Confirm email" : mode === "forgot" ? "Send the code" : "Save the password") : ""}</Button>
        </form>

        <div className="mt-4 space-y-1.5 text-sm text-[var(--muted)]">
          {mode === "login" ? <><p><Link to="/forgot-password" className="link">Forgot your password?</Link></p><p>New here? <Link to="/register" className="link">Create an account</Link>, or <Link to="/shop" className="link">order as a guest</Link>.</p></> : null}
          {mode === "register" ? <p>Already have an account? <Link to="/login" className="link">Sign in</Link>.</p> : null}
          {mode === "verify" ? <p>No message? <button type="button" className="link" onClick={async () => { setBusy(true); try { await post("/auth/resend-otp", { email: form.email, purpose: "verify_email" }); setNotice("A new code is on its way."); } catch (err) { setError(err instanceof Error ? err.message : "Could not resend."); } finally { setBusy(false); } }}>Send a new code</button>.</p> : null}
          {mode === "forgot" || mode === "reset" ? <p>Remembered it? <Link to="/login" className="link">Sign in</Link>.</p> : null}
        </div>
      </div>

      <aside className="hidden lg:block">
        <div className="relative overflow-hidden rounded-[var(--radius)] border border-[var(--ink)] bg-[var(--ink)] p-8 text-[var(--canvas)]">
          <div className="grid-lines absolute inset-0 opacity-[0.12]" aria-hidden />
          <div className="relative">
            <p className="mono text-[var(--accent)]">Why an account</p>
            <ul className="mt-4 space-y-4 text-sm">
              {[
                ["One place for every order", "See status, payments, returns and invoices without hunting through email."],
                ["Wishlist that stays", "Save a device now, buy it when the budget agrees."],
                ["Reviews that count", "Only delivered buyers can review, so what you read is real."],
                ["Faster next checkout", "Saved addresses, and a cart that follows you between devices."],
              ].map(([title, body]) => (
                <li key={title}><p className="font-semibold">{title}</p><p className="text-[var(--canvas)]/65">{body}</p></li>
              ))}
            </ul>
            <p className="mono mt-6 text-[var(--canvas)]/45">Guest checkout stays open</p>
          </div>
        </div>
      </aside>
      {mode === "login" && configured === null ? <Loading rows={1} /> : null}
    </div>
  );
}
