import { useState } from "react";
import { Plus } from "lucide-react";
import { get, post, put, del } from "../lib/api";
import { useAsync } from "../lib/hooks";
import { useToast } from "../lib/toast";
import { Button, Empty, ErrorNote, Field, Input, Loading, Modal, Pill, Select, Switch, Textarea } from "../components/ui";
import { ConsolePage } from "./shell";

type Requirement = "reference" | "senderNumber" | "proof";
type Kind = "mfs" | "crypto" | "bank" | "custom";

interface MethodRow {
  id: string; code: string; label: string; kind: Kind; instructions: string;
  accountNumber: string; accountName: string; bankName: string; network: string;
  requirements: Requirement[]; position: number; isActive: boolean; hasPayments: boolean;
}

const KIND_LABEL: Record<Kind, string> = { mfs: "Mobile wallet", crypto: "Crypto", bank: "Bank transfer", custom: "Other" };
const REQUIREMENTS: { id: Requirement; label: string }[] = [
  { id: "reference", label: "Transaction or reference ID" },
  { id: "senderNumber", label: "The number or account paid from" },
  { id: "proof", label: "A screenshot of the receipt" },
];

export function PaymentMethodsPage() {
  const { data, error, loading, reload } = useAsync<{ methods: MethodRow[] }>((signal) => get("/admin/payment-methods", signal), []);
  const { push } = useToast();
  const [editing, setEditing] = useState<MethodRow | "new" | null>(null);
  const active = (data?.methods ?? []).filter((method) => method.isActive).length;
  return (
    <ConsolePage
      title="Payment methods"
      intro="Every method here is manual: the customer transfers the money and sends the reference, then staff verify it against the shop's own statement. Only active methods appear at checkout."
      actions={<Button size="sm" onClick={() => setEditing("new")}><Plus size={14} /> New method</Button>}
    >
      <ErrorNote error={error} />
      <div className="mb-3 rounded-[calc(var(--radius)*0.7)] border border-[var(--line)] bg-[var(--soft)] px-3 py-2 text-xs text-[var(--muted)]">
        {active} active method{active === 1 ? "" : "s"}. Cash on delivery is switched on separately in Shop Settings. Never ask for a wallet PIN, private key or seed phrase, and never store one here.
      </div>
      {loading && !data ? <Loading rows={4} /> : data?.methods.length ? (
        <div className="space-y-2">
          {data.methods.map((method) => (
            <div key={method.id} className="card flex flex-wrap items-start gap-3 p-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="font-semibold">{method.label}</p>
                  <Pill value={KIND_LABEL[method.kind]} tone="chip" />
                  <Pill value={method.isActive ? "active" : "off"} />
                  <span className="mono text-[0.65rem] text-[var(--muted)]">/{method.code}</span>
                </div>
                <p className="mt-0.5 line-clamp-2 text-xs text-[var(--muted)]">{method.instructions || "No instructions yet."}</p>
                <p className="mt-0.5 text-xs text-[var(--muted)]">
                  {[method.accountNumber, method.accountName, method.bankName, method.network].filter(Boolean).join(" · ") || "No account details"}
                </p>
                <p className="mt-0.5 text-[0.7rem] text-[var(--muted)]">Asks for: {method.requirements.length ? method.requirements.map((r) => REQUIREMENTS.find((item) => item.id === r)?.label).join(", ") : "nothing extra"}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button type="button" className="link" onClick={() => setEditing(method)}>Edit</button>
                <button type="button" className="text-[var(--muted)] hover:text-[var(--danger)]" disabled={method.hasPayments} title={method.hasPayments ? "Payments already used this method. Deactivate it instead." : "Delete"} onClick={async () => {
                  if (!confirm(`Delete ${method.label}?`)) return;
                  try { await del(`/admin/payment-methods/${method.id}`); push("Payment method deleted"); reload(); }
                  catch (err) { push(err instanceof Error ? err.message : "Could not delete it.", "error"); }
                }}>Delete</button>
                <Switch checked={method.isActive} ariaLabel={`${method.label} is live`} onChange={async (checked) => {
                  try {
                    await put(`/admin/payment-methods/${method.id}`, { ...method, isActive: checked });
                    push(checked ? "Method is live" : "Method hidden"); reload();
                  } catch (err) { push(err instanceof Error ? err.message : "Could not change it.", "error"); }
                }} />
              </div>
            </div>
          ))}
        </div>
      ) : <Empty title="No manual payment methods" body="Add bKash, Nagad, a bank account, a crypto wallet or anything else the shop accepts. Checkout stays on cash on delivery until you add one." action={<Button onClick={() => setEditing("new")}>Add the first method</Button>} />}

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={editing === "new" ? "New payment method" : "Edit payment method"} wide>
        {editing ? <MethodForm method={editing === "new" ? null : editing} onDone={() => { setEditing(null); reload(); }} /> : null}
      </Modal>
    </ConsolePage>
  );
}

function MethodForm({ method, onDone }: { method: MethodRow | null; onDone: () => void }) {
  const { push } = useToast();
  const [form, setForm] = useState({
    label: method?.label ?? "", kind: method?.kind ?? ("mfs" as Kind), instructions: method?.instructions ?? "",
    accountNumber: method?.accountNumber ?? "", accountName: method?.accountName ?? "", bankName: method?.bankName ?? "",
    network: method?.network ?? "", position: method?.position ?? 50, isActive: method ? method.isActive : true,
  });
  const [requirements, setRequirements] = useState<Requirement[]>(method?.requirements ?? ["reference"]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toggle = (id: Requirement) => setRequirements((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="Name shown to customers" htmlFor="pm-label"><Input id="pm-label" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="bKash" /></Field>
        <Field label="Type" htmlFor="pm-kind" hint="Only changes how the fields are labelled."><Select id="pm-kind" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as Kind })}>{Object.entries(KIND_LABEL).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</Select></Field>
        <div className="sm:col-span-2"><Field label="Instructions" htmlFor="pm-instructions" hint="Tell the customer exactly how to pay, including any fee or memo rule."><Textarea id="pm-instructions" rows={2} value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} /></Field></div>
        <Field label={form.kind === "crypto" ? "Wallet address" : "Account number"} htmlFor="pm-number"><Input id="pm-number" value={form.accountNumber} onChange={(e) => setForm({ ...form, accountNumber: e.target.value })} placeholder={form.kind === "crypto" ? "Public wallet address only" : "01XXXXXXXXX"} /></Field>
        <Field label={form.kind === "crypto" ? "Wallet label" : "Account name"} htmlFor="pm-name"><Input id="pm-name" value={form.accountName} onChange={(e) => setForm({ ...form, accountName: e.target.value })} /></Field>
        {form.kind === "bank" ? <>
          <Field label="Bank" htmlFor="pm-bank"><Input id="pm-bank" value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} /></Field>
          <Field label="Branch or routing note" optional htmlFor="pm-network"><Input id="pm-network" value={form.network} onChange={(e) => setForm({ ...form, network: e.target.value })} /></Field>
        </> : null}
        {form.kind === "crypto" ? <div className="sm:col-span-2"><Field label="Network" htmlFor="pm-chain" hint="For example TRC20, ERC20 or Bitcoin. Sending on the wrong network loses the money."><Input id="pm-chain" value={form.network} onChange={(e) => setForm({ ...form, network: e.target.value })} /></Field></div> : null}
        <Field label="Display order" htmlFor="pm-position" hint="Lower numbers appear first at checkout."><Input id="pm-position" value={form.position} inputMode="numeric" onChange={(e) => setForm({ ...form, position: Number(e.target.value.replace(/[^\d]/g, "") || 0) })} /></Field>
      </div>
      <div>
        <p className="field-label">What the customer must send</p>
        <div className="grid gap-1.5 sm:grid-cols-3">
          {REQUIREMENTS.map((item) => (
            <label key={item.id} className="flex cursor-pointer items-start gap-2 rounded-[calc(var(--radius)*0.5)] border border-[var(--line)] px-2.5 py-2 text-xs">
              <input type="checkbox" checked={requirements.includes(item.id)} onChange={() => toggle(item.id)} className="mt-0.5 accent-[var(--brand)]" />
              <span>{item.label}{item.id === "proof" ? <span className="block text-[var(--muted)]">Customers can only attach one when Shop Settings allow proofs.</span> : null}</span>
            </label>
          ))}
        </div>
      </div>
      <Switch checked={form.isActive} onChange={(checked) => setForm({ ...form, isActive: checked })} label="Show this method at checkout" />
      {error ? <ErrorNote error={new Error(error)} /> : null}
      <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onDone}>Cancel</Button><Button loading={busy} onClick={async () => {
        setBusy(true); setError(null);
        try {
          const payload = { ...form, requirements };
          if (method) await put(`/admin/payment-methods/${method.id}`, payload); else await post("/admin/payment-methods", payload);
          push("Payment method saved"); onDone();
        } catch (err) { setError(err instanceof Error ? err.message : "Could not save it."); }
        finally { setBusy(false); }
      }}>Save method</Button></div>
    </div>
  );
}
