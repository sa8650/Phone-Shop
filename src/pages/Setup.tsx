import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { AlertTriangle, CheckCircle2, CircleDashed, Database, KeyRound, Rocket, ShieldCheck, UserRound } from "lucide-react";
import { get, post } from "../lib/api";
import { useAsync, useDocumentTitle } from "../lib/hooks";
import { useSession } from "../lib/session";
import { useToast } from "../lib/toast";
import { Alert, Button, ErrorNote, Field, Input, Loading, cx } from "../components/ui";
import { NotFound } from "../App";

interface ConfigCheck { key: string; kind: "binding" | "secret" | "variable"; required: boolean; state: "ready" | "missing" | "invalid"; message: string }
interface SetupStatus {
  complete: boolean;
  pendingMigrations: string[];
  config: ConfigCheck[];
  emailSender: boolean;
  production: boolean;
  signedIn: boolean;
}

export function SetupPage() {
  const { site, user, refresh } = useSession();
  const { push } = useToast();
  const navigate = useNavigate();
  const status = useAsync<SetupStatus>((signal) => get("/setup-status", signal), [user?.id ?? "anon"]);
  const [form, setForm] = useState({ token: "", fullName: "", email: "", password: "", shopName: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useDocumentTitle(`Set up ${site.name}`);

  if (status.error) return <NotFound />;

  const data = status.data;
  const blocking = data?.config.filter((check) => check.required && check.state !== "ready") ?? [];
  const ready = Boolean(data) && !data!.complete && blocking.length === 0 && (data!.pendingMigrations.length === 0);

  return (
    <div className="wrap max-w-3xl py-10">
      <p className="mono text-[var(--brand)]">First run</p>
      <h1 className="display mt-1 text-4xl">Set up the shop</h1>
      <p className="mt-2 text-sm text-[var(--muted)]">This page exists once. It creates the owner account, then closes itself for good. No email is sent during setup, so a mail outage can never lock you out.</p>

      {status.loading && !data ? <div className="mt-8"><Loading rows={5} /></div> : !data ? null : data.complete ? (
        <div className="mt-8 space-y-3">
          <Alert tone="ok" title="Setup is already done">The shop has an owner. Sign in with that account, or ask the owner to give you a role in the console.</Alert>
          <div className="flex gap-2">
            <Link to="/login" className="btn btn-primary">Sign in</Link>
            <Link to="/" className="btn btn-ghost">Back to the shop</Link>
          </div>
        </div>
      ) : (
        <>
          <ol className="mt-6 grid gap-2 sm:grid-cols-3">
            <SetupStep index={1} title="Cloudflare" state={blocking.length ? "todo" : "done"} detail={blocking.length ? `${blocking.length} thing${blocking.length === 1 ? "" : "s"} still to connect` : "Bindings and secrets look good"} />
            <SetupStep index={2} title="Database" state={data.pendingMigrations.length ? "todo" : "done"} detail={data.pendingMigrations.length ? `${data.pendingMigrations.length} migration${data.pendingMigrations.length === 1 ? "" : "s"} pending` : "Schema is up to date"} />
            <SetupStep index={3} title="Owner account" state="active" detail="Your name, email and password" />
          </ol>

          <section className="mt-6 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4">
            <h2 className="display flex items-center gap-2 text-lg"><Database size={16} /> Configuration</h2>
            <ul className="mt-2 divide-y divide-[var(--line)]">
              {data.config.map((check) => (
                <li key={check.key} className="flex items-start gap-2 py-2 text-sm">
                  {check.state === "ready" ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[var(--ok)]" /> : check.required ? <AlertTriangle size={16} className="mt-0.5 shrink-0 text-[var(--danger)]" /> : <CircleDashed size={16} className="mt-0.5 shrink-0 text-[var(--muted)]" />}
                  <div>
                    <p className="mono font-semibold">{check.key}</p>
                    <p className="text-xs text-[var(--muted)]">{check.message}</p>
                  </div>
                </li>
              ))}
            </ul>
            {data.pendingMigrations.length ? (
              <div className="mt-3 rounded-[calc(var(--radius)*0.6)] border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[var(--soft)] p-3 text-xs">
                <p className="font-semibold">Pending migrations</p>
                <p className="mt-1 text-[var(--muted)]">Run <span className="mono">npm run db:migrate:remote</span> from the project, then reload this page.</p>
                <ul className="mono mt-1 list-disc pl-5">{data.pendingMigrations.map((name) => <li key={name}>{name}</li>)}</ul>
              </div>
            ) : null}
            <p className="mt-3 text-xs text-[var(--muted)]">Keys are never shown here. Set them in Cloudflare under Settings, then redeploy.</p>
          </section>

          <section className="mt-5 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4">
            <h2 className="display flex items-center gap-2 text-lg"><ShieldCheck size={16} /> Create the owner account</h2>
            <form className="mt-3 grid gap-3 sm:grid-cols-2" onSubmit={async (event) => {
              event.preventDefault(); setBusy(true); setError(null);
              try {
                await post("/auth/admin-setup", form);
                await refresh();
                push("Owner account created. Welcome in.");
                navigate("/console", { replace: true });
              } catch (err) { setError(err instanceof Error ? err.message : "Setup could not finish."); }
              finally { setBusy(false); }
            }}>
              <Field label="Setup token" htmlFor="s-token" hint="The ADMIN_SETUP_TOKEN you added in Cloudflare."><Input id="s-token" value={form.token} onChange={(e) => setForm({ ...form, token: e.target.value })} autoComplete="off" /></Field>
              <Field label="Shop name" optional htmlFor="s-shop"><Input id="s-shop" value={form.shopName} onChange={(e) => setForm({ ...form, shopName: e.target.value })} placeholder={site.name} /></Field>
              <Field label="Your full name" htmlFor="s-name"><Input id="s-name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} autoComplete="name" /></Field>
              <Field label="Email" htmlFor="s-email"><Input id="s-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoComplete="email" /></Field>
              <div className="sm:col-span-2"><Field label="Password" htmlFor="s-pass" hint="At least 10 characters, mixing letters and numbers."><Input id="s-pass" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" /></Field></div>
              {error ? <div className="sm:col-span-2"><ErrorNote error={new Error(error)} /></div> : null}
              <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
                <Button type="submit" loading={busy} disabled={!ready}><Rocket size={15} /> Create the shop</Button>
                {!ready ? <span className="text-xs text-[var(--muted)]">Fix the configuration above first.</span> : <span className="text-xs text-[var(--muted)]">You will be signed in and taken to the console.</span>}
              </div>
            </form>
          </section>

          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            <div className="rounded-[var(--radius)] border border-[var(--line)] p-3 text-xs"><p className="flex items-center gap-1.5 font-semibold"><KeyRound size={13} /> Remove the setup token after this</p><p className="mt-1 text-[var(--muted)]">Once the owner exists, delete ADMIN_SETUP_TOKEN in Cloudflare. This page then returns a 404 for everyone.</p></div>
            <div className="rounded-[var(--radius)] border border-[var(--line)] p-3 text-xs"><p className="flex items-center gap-1.5 font-semibold"><UserRound size={13} /> More staff later</p><p className="mt-1 text-[var(--muted)]">Invite managers, order handlers and support staff from Console, Staff, with a role that limits what they see.</p></div>
          </div>
        </>
      )}
    </div>
  );
}

function SetupStep({ index, title, detail, state }: { index: number; title: string; detail: string; state: "done" | "todo" | "active" }) {
  return (
    <li className={cx("rounded-[var(--radius)] border p-3", state === "active" ? "border-[var(--ink)] bg-[var(--card)]" : "border-[var(--line)] bg-[color-mix(in_srgb,var(--card)_60%,transparent)]")}>
      <p className="mono flex items-center gap-1.5 text-[var(--muted)]">{state === "done" ? <CheckCircle2 size={13} className="text-[var(--ok)]" /> : `0${index}`} {state === "done" ? "Ready" : state === "active" ? "Now" : "Waiting"}</p>
      <p className="mt-1 text-sm font-semibold">{title}</p>
      <p className="text-xs text-[var(--muted)]">{detail}</p>
    </li>
  );
}
