import { useState } from "react";
import { get, post, put, del } from "../lib/api";
import { useAsync, useDebounced } from "../lib/hooks";
import { useToast } from "../lib/toast";
import { dateOnly, dateTime, money } from "../lib/format";
import { Alert, Button, Empty, ErrorNote, Field, Input, Loading, Modal, Pagination, Pill, Select, Textarea, cx } from "../components/ui";
import { ConsolePage } from "./shell";

// ---------------------------------------------------------------- customers

interface CustomerRow { id: string; full_name: string; email: string; phone: string | null; status: string; created_at: number; email_verified_at: number | null; orders: number; spent: number; last_order: number | null }
interface CustomersData { items: CustomerRow[]; total: number; page: number; pages: number; statuses: Record<string, string> }

export function CustomersPage() {
  const [q, setQ] = useState("");
  const debounced = useDebounced(q, 300);
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const { data, error, loading } = useAsync<CustomersData>((signal) => get(`/admin/customers?page=${page}${debounced ? `&q=${encodeURIComponent(debounced)}` : ""}${status ? `&status=${status}` : ""}`, signal), [debounced, status, page]);
  const [selected, setSelected] = useState<string | null>(null);
  return (
    <ConsolePage title="Customers" intro="Everyone who has an account. Their orders, addresses and messages are one click away.">
      <div className="mb-3 flex flex-wrap gap-2">
        <Input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Name, email or phone" className="w-64" />
        <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="w-auto"><option value="">Any status</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="closed">Closed</option></Select>
      </div>
      <ErrorNote error={error} />
      {loading && !data ? <Loading rows={5} /> : data?.items.length ? (
        <>
          <div className="overflow-x-auto rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)]">
            <table className="table min-w-[680px]">
              <thead><tr><th>Customer</th><th>Status</th><th>Orders</th><th>Spent</th><th>Joined</th><th /></tr></thead>
              <tbody>
                {data.items.map((customer) => (
                  <tr key={customer.id}>
                    <td><button type="button" className="text-left text-sm font-semibold hover:text-[var(--brand)]" onClick={() => setSelected(customer.id)}>{customer.full_name}</button><p className="text-[0.7rem] text-[var(--muted)]">{customer.email} {customer.phone ? `· ${customer.phone}` : ""}</p></td>
                    <td><Pill value={customer.email_verified_at ? customer.status : "unverified"} /></td>
                    <td className="text-sm tabular-nums">{customer.orders}</td>
                    <td className="text-sm tabular-nums">{money(customer.spent)}</td>
                    <td className="text-xs">{dateOnly(customer.created_at)}</td>
                    <td><button type="button" className="text-xs link" onClick={() => setSelected(customer.id)}>Open</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex items-center justify-between text-xs text-[var(--muted)]"><span>{data.total} customers</span><Pagination page={data.page} pages={data.pages} onChange={setPage} /></div>
        </>
      ) : <Empty title="No customers match" body="Try a different search or status." />}
      <Modal open={Boolean(selected)} onClose={() => setSelected(null)} title="Customer" wide>{selected ? <CustomerDetail id={selected} /> : null}</Modal>
    </ConsolePage>
  );
}

interface DetailData {
  customer: { id: string; full_name: string; email: string; phone: string | null; status: string; status_reason: string; internal_note: string; created_at: number; last_login_at: number | null; marketing_opt_in: number; role: string | null };
  orders: { id: string; order_number: string; status: string; total_minor: number; created_at: number; payment_status: string }[];
  addresses: { id: string; label: string; district: string; area: string; is_default: number }[];
  reviews: { id: string; product: string; rating: number; status: string; created_at: number }[];
  messages: { id: string; subject: string; status: string; created_at: number }[];
}

function CustomerDetail({ id }: { id: string }) {
  const { data, error, loading, reload } = useAsync<DetailData>((signal) => get(`/admin/customers/${id}`, signal), [id]);
  const { push } = useToast();
  const [status, setStatus] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-3">
      <ErrorNote error={error} />
      {loading && !data ? <Loading rows={4} /> : data ? (
        <>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div><p className="text-base font-semibold">{data.customer.full_name}</p><p className="text-xs text-[var(--muted)]">{data.customer.email} · {data.customer.phone || "no phone"} · joined {dateOnly(data.customer.created_at)}</p><p className="text-xs text-[var(--muted)]">Last seen {data.customer.last_login_at ? dateTime(data.customer.last_login_at) : "never"}{data.customer.role ? ` · staff role: ${data.customer.role}` : ""}</p></div>
            <Pill value={data.customer.status} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <section>
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Orders</p>
              <ul className="mt-1 divide-y divide-[var(--line)] text-xs">
                {data.orders.length ? data.orders.map((order) => (
                  <li key={order.id} className="flex items-center justify-between py-1.5"><div><span className="mono">{order.order_number}</span><p className="text-[var(--muted)]">{dateOnly(order.created_at)} · {order.payment_status}</p></div><div className="text-right"><p>{money(order.total_minor)}</p><Pill value={order.status} /></div></li>
                )) : <li className="py-1.5 text-[var(--muted)]">No orders.</li>}
              </ul>
            </section>
            <section>
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Addresses</p>
              <ul className="mt-1 space-y-1 text-xs">
                {data.addresses.length ? data.addresses.map((address) => <li key={address.id} className="rounded border border-[var(--line)] px-2 py-1">{address.label} · {address.area}, {address.district}{address.is_default ? " · default" : ""}</li>) : <li className="text-[var(--muted)]">No saved addresses.</li>}
              </ul>
              <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Reviews</p>
              <ul className="mt-1 space-y-1 text-xs">{data.reviews.length ? data.reviews.map((review) => <li key={review.id}>{review.product} · {review.rating}/5 · {review.status}</li>) : <li className="text-[var(--muted)]">None.</li>}</ul>
              <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Messages</p>
              <ul className="mt-1 space-y-1 text-xs">{data.messages.length ? data.messages.map((message) => <li key={message.id}>{message.subject} · {message.status}</li>) : <li className="text-[var(--muted)]">None.</li>}</ul>
            </section>
          </div>
          {data.customer.internal_note ? <Alert tone="info" title="Internal note">{data.customer.internal_note}</Alert> : null}
          <section className="rounded border border-[var(--line)] p-3">
            <p className="text-sm font-semibold">Account status</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {["active", "suspended", "closed"].map((next) => <button type="button" key={next} className={cx("chip", (status ?? data.customer.status) === next ? "chip-ink" : "")} onClick={() => setStatus(next)}>{next}</button>)}
            </div>
            {(status ?? data.customer.status) !== "active" ? <div className="mt-2"><Field label="Reason, shown to staff only" optional htmlFor="cust-reason"><Textarea id="cust-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} /></Field></div> : null}
            {status && status !== data.customer.status ? <Button size="sm" className="mt-2" loading={busy} onClick={async () => {
              setBusy(true);
              try { await post(`/admin/customers/${id}/status`, { status, reason, note: "" }); push(`Customer is now ${status}`); reload(); setStatus(null); }
              catch (err) { push(err instanceof Error ? err.message : "Could not change the status.", "error"); }
              finally { setBusy(false); }
            }}>Save the status</Button> : null}
          </section>
        </>
      ) : null}
    </div>
  );
}

// -------------------------------------------------------------------- staff

interface Role { id: string; name: string; description: string; permissions: string[]; is_system: number }
interface Member { user_id: string; full_name: string; email: string; role_id: string; role: string; created_at: number; last_login_at: number | null }

export function StaffPage() {
  const { data, error, loading, reload } = useAsync<{ roles: Role[]; members: Member[]; permissions: Record<string, string> }>((signal) => get("/admin/roles", signal), []);
  const { push } = useToast();
  const [editing, setEditing] = useState<Role | "new" | null>(null);
  const [adding, setAdding] = useState(false);
  return (
    <ConsolePage title="Staff" intro="A role is a promise about what a person can do. Keep the list short and the promises honest." actions={<Button size="sm" onClick={() => setAdding(true)}>Add staff</Button>}>
      <ErrorNote error={error} />
      {loading && !data ? <Loading rows={4} /> : data ? (
        <div className="space-y-4">
          <section className="card p-4">
            <h2 className="display text-lg">People with access</h2>
            <ul className="mt-2 divide-y divide-[var(--line)]">
              {data.members.map((member) => (
                <li key={member.user_id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div><p className="text-sm font-semibold">{member.full_name}</p><p className="text-xs text-[var(--muted)]">{member.email} · {member.role} · last seen {member.last_login_at ? dateOnly(member.last_login_at) : "never"}</p></div>
                  <Button size="sm" variant="ghost" onClick={async () => {
                    if (!confirm(`Remove ${member.full_name}'s access? Their customer account stays.`)) return;
                    try { await del(`/admin/staff/${member.user_id}`); push("Access removed"); reload(); }
                    catch (err) { push(err instanceof Error ? err.message : "Could not remove access.", "error"); }
                  }}>Remove access</Button>
                </li>
              ))}
              {!data.members.length ? <li className="py-2 text-sm text-[var(--muted)]">Only you, so far.</li> : null}
            </ul>
          </section>
          <section>
            <div className="flex items-center justify-between"><h2 className="display text-lg">Roles</h2><Button size="sm" variant="ghost" onClick={() => setEditing("new")}>New role</Button></div>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {data.roles.map((role) => (
                <div key={role.id} className="card p-3">
                  <div className="flex items-center justify-between gap-2"><p className="text-sm font-semibold">{role.name}</p>{role.is_system ? <Pill value="built in" /> : null}</div>
                  <p className="text-xs text-[var(--muted)]">{role.description || "No description."}</p>
                  <p className="mt-1 text-[0.7rem] text-[var(--muted)]">{role.permissions.includes("*") ? "Every permission" : `${role.permissions.length} permission${role.permissions.length === 1 ? "" : "s"}`}</p>
                  <Button size="sm" variant="ghost" className="mt-2" onClick={() => setEditing(role)}>Edit role</Button>
                </div>
              ))}
            </div>
          </section>
        </div>
      ) : null}
      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={editing === "new" ? "New role" : "Edit role"} wide>
        {editing && data ? <RoleForm role={editing === "new" ? null : editing} permissions={data.permissions} onDone={() => { setEditing(null); reload(); }} /> : null}
      </Modal>
      <Modal open={adding} onClose={() => setAdding(false)} title="Give someone a role">
        {data ? <AddStaff roles={data.roles} onDone={() => { setAdding(false); reload(); }} /> : null}
      </Modal>
    </ConsolePage>
  );
}

function RoleForm({ role, permissions, onDone }: { role: Role | null; permissions: Record<string, string>; onDone: () => void }) {
  const { push } = useToast();
  const [form, setForm] = useState({ name: role?.name ?? "", description: role?.description ?? "" });
  const [selected, setSelected] = useState<string[]>(role?.permissions.filter((p) => p !== "*") ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const groups = Object.entries(permissions).reduce<Record<string, [string, string][]>>((acc, [key, label]) => {
    const group = key.split(".")[0] ?? "other";
    acc[group] = [...(acc[group] ?? []), [key, label]];
    return acc;
  }, {});
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="Role name" htmlFor="role-name"><Input id="role-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="Description" optional htmlFor="role-desc"><Input id="role-desc" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
      </div>
      <div className="max-h-72 space-y-3 overflow-y-auto rounded border border-[var(--line)] p-3">
        {Object.entries(groups).map(([group, items]) => (
          <div key={group}>
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">{group}</p>
            {items.map(([key, label]) => (
              <label key={key} className="mt-1 flex items-start gap-2 text-xs"><input type="checkbox" checked={selected.includes(key)} onChange={(e) => setSelected(e.target.checked ? [...selected, key] : selected.filter((p) => p !== key))} className="mt-0.5 accent-[var(--brand)]" /><span>{label}<span className="mono block text-[0.65rem] text-[var(--muted)]">{key}</span></span></label>
            ))}
          </div>
        ))}
      </div>
      {error ? <ErrorNote error={new Error(error)} /> : null}
      <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onDone}>Cancel</Button><Button loading={busy} onClick={async () => {
        setBusy(true); setError(null);
        try {
          const payload = { name: form.name, description: form.description, permissions: selected };
          if (role) await put(`/admin/roles/${role.id}`, payload); else await post("/admin/roles", payload);
          push("Role saved"); onDone();
        } catch (err) { setError(err instanceof Error ? err.message : "Could not save it."); }
        finally { setBusy(false); }
      }}>Save role</Button></div>
    </div>
  );
}

function AddStaff({ roles, onDone }: { roles: Role[]; onDone: () => void }) {
  const { push } = useToast();
  const [email, setEmail] = useState("");
  const [roleId, setRoleId] = useState(roles.find((role) => role.id === "role_orders")?.id ?? roles[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      <Alert tone="info" title="They need an account first">Ask the person to register on the shop like a customer. Then add their email here, and the console appears in their account menu.</Alert>
      <Field label="Their email" htmlFor="staff-email"><Input id="staff-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
      <Field label="Role" htmlFor="staff-role"><Select id="staff-role" value={roleId} onChange={(e) => setRoleId(e.target.value)}>{roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}</Select></Field>
      {error ? <ErrorNote error={new Error(error)} /> : null}
      <Button loading={busy} onClick={async () => {
        setBusy(true); setError(null);
        try { await post("/admin/staff", { email, roleId, fullName: "", phone: "" }); push("Role granted"); onDone(); }
        catch (err) { setError(err instanceof Error ? err.message : "Could not add them."); }
        finally { setBusy(false); }
      }}>Give them this role</Button>
    </div>
  );
}
