import { useState } from "react";
import { Link } from "react-router";
import { get, post, put, del } from "../lib/api";
import { useAsync } from "../lib/hooks";
import { useToast } from "../lib/toast";
import { dateOnly, dateTime } from "../lib/format";
import { Button, Empty, ErrorNote, Field, Input, Loading, Modal, Pill, Select, Switch, Textarea, cx } from "../components/ui";
import { ConsolePage } from "./shell";

// -------------------------------------------------------------------- pages

interface PageRow { slug: string; title: string; body: string; meta_title: string; meta_description: string; is_published: number; updated_at: number }

export function PagesPage() {
  const { data, error, loading, reload } = useAsync<{ pages: PageRow[] }>((signal) => get("/admin/pages", signal), []);
  const [editing, setEditing] = useState<PageRow | null>(null);
  const { push } = useToast();
  return (
    <ConsolePage title="Pages" intro="Policy and information pages, written in the shop's own words. Markdown-style headings and lists are supported.">
      <ErrorNote error={error} />
      {loading && !data ? <Loading rows={4} /> : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {data?.pages.map((page) => (
            <li key={page.slug} className="card p-3">
              <div className="flex items-start justify-between gap-2"><div><p className="text-sm font-semibold">{page.title}</p><p className="mono text-[0.65rem] text-[var(--muted)]">/{page.slug}</p></div><Pill value={page.is_published ? "published" : "hidden"} /></div>
              <p className="mt-1 text-[0.7rem] text-[var(--muted)]">Updated {dateOnly(page.updated_at)} · {page.body.length} characters</p>
              <div className="mt-2 flex gap-2 text-xs"><button type="button" className="link" onClick={() => setEditing(page)}>Edit</button><Link to={`/${page.slug}`} className="text-[var(--muted)] hover:text-[var(--ink)]">View</Link></div>
            </li>
          ))}
        </ul>
      )}
      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={`Edit /${editing?.slug ?? ""}`} wide>
        {editing ? <PageForm page={editing} onDone={() => { setEditing(null); reload(); push("Page saved"); }} /> : null}
      </Modal>
    </ConsolePage>
  );
}

function PageForm({ page, onDone }: { page: PageRow; onDone: () => void }) {
  const [form, setForm] = useState({ title: page.title, body: page.body, metaTitle: page.meta_title, metaDescription: page.meta_description, isPublished: Boolean(page.is_published) });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="Title" htmlFor="pg-title"><Input id="pg-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
        <Field label="SEO title" optional htmlFor="pg-meta"><Input id="pg-meta" value={form.metaTitle} onChange={(e) => setForm({ ...form, metaTitle: e.target.value })} maxLength={70} /></Field>
      </div>
      <Field label="Meta description" optional htmlFor="pg-desc"><Input id="pg-desc" value={form.metaDescription} onChange={(e) => setForm({ ...form, metaDescription: e.target.value })} maxLength={170} /></Field>
      <Field label="Content" htmlFor="pg-body" hint="Blank line between paragraphs. Start a line with ## for a heading, - for a list, > for a quote."><Textarea id="pg-body" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} rows={16} className="mono text-xs" /></Field>
      <Switch checked={form.isPublished} onChange={(checked) => setForm({ ...form, isPublished: checked })} label="Published on the shop" />
      {error ? <ErrorNote error={new Error(error)} /> : null}
      <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onDone}>Cancel</Button><Button loading={busy} onClick={async () => {
        setBusy(true); setError(null);
        try { await put(`/admin/pages/${page.slug}`, form); onDone(); }
        catch (err) { setError(err instanceof Error ? err.message : "Could not save it."); }
        finally { setBusy(false); }
      }}>Save page</Button></div>
    </div>
  );
}

// --------------------------------------------------------------------- faqs

interface FaqRow { id: string; question: string; answer: string; topic: string; position: number; is_published: number }

export function FaqsPage() {
  const { data, error, loading, reload } = useAsync<{ faqs: FaqRow[] }>((signal) => get("/admin/faqs", signal), []);
  const { push } = useToast();
  const [editing, setEditing] = useState<FaqRow | "new" | null>(null);
  const topics = [...new Set((data?.faqs ?? []).map((faq) => faq.topic))];
  return (
    <ConsolePage title="FAQs" intro="Short answers to the questions that would otherwise become messages." actions={<Button size="sm" onClick={() => setEditing("new")}>New question</Button>}>
      <ErrorNote error={error} />
      {loading && !data ? <Loading rows={4} /> : data?.faqs.length ? (
        <div className="space-y-4">
          {topics.map((topic) => (
            <section key={topic}>
              <h2 className="display text-lg">{topic}</h2>
              <ul className="mt-1 divide-y divide-[var(--line)] rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)]">
                {data.faqs.filter((faq) => faq.topic === topic).map((faq) => (
                  <li key={faq.id} className="p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div><p className="text-sm font-semibold">{faq.question}</p><p className="mt-0.5 text-xs text-[var(--muted)]">{faq.answer}</p></div>
                      <div className="flex shrink-0 items-center gap-2 text-xs"><Pill value={faq.is_published ? "live" : "hidden"} /><button type="button" className="link" onClick={() => setEditing(faq)}>Edit</button><button type="button" className="text-[var(--muted)] hover:text-[var(--danger)]" onClick={async () => { if (!confirm("Delete this question?")) return; try { await del(`/admin/faqs/${faq.id}`); push("Question deleted"); reload(); } catch (err) { push(err instanceof Error ? err.message : "Could not delete it.", "error"); } }}>Delete</button></div>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : <Empty title="No questions yet" body="Add the answers you find yourself repeating." action={<Button onClick={() => setEditing("new")}>New question</Button>} />}
      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={editing === "new" ? "New question" : "Edit question"}>{editing ? <FaqForm faq={editing === "new" ? null : editing} topics={topics} onDone={() => { setEditing(null); reload(); }} /> : null}</Modal>
    </ConsolePage>
  );
}

function FaqForm({ faq, topics, onDone }: { faq: FaqRow | null; topics: string[]; onDone: () => void }) {
  const { push } = useToast();
  const [form, setForm] = useState({ question: faq?.question ?? "", answer: faq?.answer ?? "", topic: faq?.topic ?? "Ordering", position: faq?.position ?? 0, isPublished: faq ? Boolean(faq.is_published) : true });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      <Field label="Question" htmlFor="f-q"><Input id="f-q" value={form.question} onChange={(e) => setForm({ ...form, question: e.target.value })} /></Field>
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="Topic" htmlFor="f-topic" hint="Topics become the filter chips on the FAQ page."><Input id="f-topic" list="faq-topics" value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} /><datalist id="faq-topics">{topics.map((topic) => <option key={topic} value={topic} />)}</datalist></Field>
        <Field label="Position" htmlFor="f-pos"><Input id="f-pos" value={form.position} onChange={(e) => setForm({ ...form, position: Number(e.target.value.replace(/[^\d]/g, "") || 0) })} /></Field>
      </div>
      <Field label="Answer" htmlFor="f-a"><Textarea id="f-a" value={form.answer} onChange={(e) => setForm({ ...form, answer: e.target.value })} rows={5} /></Field>
      <Switch checked={form.isPublished} onChange={(checked) => setForm({ ...form, isPublished: checked })} label="Visible on the shop" />
      {error ? <ErrorNote error={new Error(error)} /> : null}
      <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onDone}>Cancel</Button><Button loading={busy} onClick={async () => {
        setBusy(true); setError(null);
        try {
          if (faq) await put(`/admin/faqs/${faq.id}`, form); else await post("/admin/faqs", form);
          push("Question saved"); onDone();
        } catch (err) { setError(err instanceof Error ? err.message : "Could not save it."); }
        finally { setBusy(false); }
      }}>Save question</Button></div>
    </div>
  );
}

// ----------------------------------------------------------------- messages

interface MessageRow { id: string; name: string; email: string; phone: string; subject: string; message: string; order_number: string; topic: string; status: string; created_at: number; handled_by: string | null }

export function MessagesPage() {
  const [status, setStatus] = useState("new");
  const { data, error, loading, reload } = useAsync<{ messages: MessageRow[] }>((signal) => get(`/admin/messages?status=${status}`, signal), [status]);
  const { push } = useToast();
  const [replyTo, setReplyTo] = useState<MessageRow | null>(null);
  return (
    <ConsolePage title="Messages" intro="The contact form lands here. A reply is emailed and recorded; nothing disappears when you close it." actions={
      <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-auto"><option value="new">New</option><option value="open">Open</option><option value="closed">Closed</option><option value="all">All</option></Select>
    }>
      <ErrorNote error={error} />
      {loading && !data ? <Loading rows={3} /> : data?.messages.length ? (
        <ul className="space-y-2">
          {data.messages.map((message) => (
            <li key={message.id} className="card p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0"><p className="text-sm font-semibold">{message.subject}</p><p className="text-xs text-[var(--muted)]">{message.name} · {message.email} · {message.phone || "no phone"} {message.order_number ? `· order ${message.order_number}` : ""}</p></div>
                <div className="flex items-center gap-1.5"><Pill value={message.topic} /><Pill value={message.status} /></div>
              </div>
              <p className="mt-1 whitespace-pre-line text-sm">{message.message}</p>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
                <span className="text-[var(--muted)]">{dateTime(message.created_at)}</span>
                <button type="button" className="link" onClick={() => setReplyTo(message)}>Reply by email</button>
                {message.status !== "closed" ? <button type="button" className="text-[var(--muted)] hover:text-[var(--ink)]" onClick={async () => { try { await post(`/admin/messages/${message.id}/status`, { status: "closed", note: "" }); push("Marked closed"); reload(); } catch (err) { push(err instanceof Error ? err.message : "Could not update it.", "error"); } }}>Mark closed</button> : null}
                {message.status !== "open" && message.status !== "closed" ? <button type="button" className="text-[var(--muted)] hover:text-[var(--ink)]" onClick={async () => { try { await post(`/admin/messages/${message.id}/status`, { status: "open", note: "" }); push("Marked open"); reload(); } catch (err) { push(err instanceof Error ? err.message : "Could not update it.", "error"); } }}>Mark open</button> : null}
              </div>
            </li>
          ))}
        </ul>
      ) : <Empty title="No messages" body="When someone writes through the contact form it appears here, addressed and ready." />}
      <Modal open={Boolean(replyTo)} onClose={() => setReplyTo(null)} title="Reply by email">{replyTo ? <ReplyForm message={replyTo} onDone={() => { setReplyTo(null); reload(); }} /> : null}</Modal>
    </ConsolePage>
  );
}

function ReplyForm({ message, onDone }: { message: MessageRow; onDone: () => void }) {
  const { push } = useToast();
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      <p className="text-xs text-[var(--muted)]">To {message.name} &lt;{message.email}&gt;</p>
      <Field label="Your reply" htmlFor="reply" hint="At least 10 characters. The message is marked closed once it is sent."><Textarea id="reply" value={reply} onChange={(e) => setReply(e.target.value)} rows={6} /></Field>
      {error ? <ErrorNote error={new Error(error)} /> : null}
      <Button loading={busy} onClick={async () => {
        setBusy(true); setError(null);
        try { await post(`/admin/messages/${message.id}/reply`, { reply }); push("Reply sent"); onDone(); }
        catch (err) { setError(err instanceof Error ? err.message : "The reply could not be sent."); }
        finally { setBusy(false); }
      }}>Send the reply</Button>
    </div>
  );
}

// ---------------------------------------------------------------- newsletter

interface Subscriber { id: string; email: string; status: string; source: string; created_at: number }

export function NewsletterPage() {
  const { data, error, loading, reload } = useAsync<{ subscribers: Subscriber[] }>((signal) => get("/admin/newsletter", signal), []);
  const { push } = useToast();
  const [filter, setFilter] = useState("all");
  const rows = (data?.subscribers ?? []).filter((row) => filter === "all" || row.status === filter);
  const exportCsv = () => {
    const csv = ["email,status,source,joined", ...rows.map((row) => `${row.email},${row.status},${row.source},${new Date(row.created_at).toISOString()}`)].join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url; link.download = "newsletter.csv"; link.click();
    URL.revokeObjectURL(url);
  };
  return (
    <ConsolePage title="Newsletter" intro="People who asked to hear from the shop. Export is a real file, and removing a subscriber is permanent." actions={
      <div className="flex gap-1">{["all", "subscribed", "unsubscribed"].map((id) => <button type="button" key={id} className={cx("chip", filter === id ? "chip-ink" : "")} onClick={() => setFilter(id)}>{id}</button>)}
        <Button size="sm" variant="ghost" onClick={exportCsv} disabled={!rows.length}>Export CSV</Button></div>
    }>
      <ErrorNote error={error} />
      {loading && !data ? <Loading rows={4} /> : rows.length ? (
        <div className="overflow-x-auto rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)]">
          <table className="table min-w-[520px]">
            <thead><tr><th>Email</th><th>Status</th><th>Source</th><th>Joined</th><th /></tr></thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className="text-sm">{row.email}</td><td><Pill value={row.status} /></td><td className="text-xs">{row.source || "—"}</td><td className="text-xs">{dateOnly(row.created_at)}</td>
                  <td><button type="button" className="text-xs text-[var(--muted)] hover:text-[var(--danger)]" onClick={async () => { if (!confirm(`Remove ${row.email}?`)) return; try { await del(`/admin/newsletter/${row.id}`); push("Subscriber removed"); reload(); } catch (err) { push(err instanceof Error ? err.message : "Could not remove it.", "error"); } }}>Remove</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Empty title="No subscribers" body="The signup form is in the footer. People opt in themselves, which is the only way it should work." />}
    </ConsolePage>
  );
}
