import { useState } from "react";
import { Link, useParams } from "react-router";
import { ChevronDown, Mail, MapPin, MessageSquare, Phone } from "lucide-react";
import { get, post } from "../lib/api";
import { useAsync, useDocumentTitle } from "../lib/hooks";
import { useSession } from "../lib/session";
import { useToast } from "../lib/toast";
import { dateOnly } from "../lib/format";
import { Alert, Button, Empty, ErrorNote, Field, Input, Loading, Select, Textarea } from "../components/ui";
import { INFO_PAGES } from "../lib/nav";
import { NotFound } from "../App";

/** A small renderer for the shop's own pages: headings, lists, quotes and paragraphs. */
function Prose({ body }: { body: string }) {
  const blocks = body.split(/\n{2,}/);
  return (
    <div className="prose-shop">
      {blocks.map((block, index) => {
        const trimmed = block.trim();
        if (!trimmed) return null;
        if (trimmed.startsWith("### ")) return <h3 key={index}>{trimmed.slice(4)}</h3>;
        if (trimmed.startsWith("## ")) return <h2 key={index}>{trimmed.slice(3)}</h2>;
        if (trimmed.startsWith("# ")) return <h2 key={index}>{trimmed.slice(2)}</h2>;
        if (trimmed.startsWith("> ")) return <blockquote key={index} className="border-l-2 border-[var(--brand)] pl-3 italic text-[var(--muted)]">{trimmed.slice(2)}</blockquote>;
        const lines = trimmed.split("\n");
        if (lines.every((line) => /^[-*] /.test(line))) return <ul key={index}>{lines.map((line, i) => <li key={i}>{formatInline(line.slice(2))}</li>)}</ul>;
        if (lines.every((line) => /^\d+\. /.test(line))) return <ol key={index}>{lines.map((line, i) => <li key={i}>{formatInline(line.replace(/^\d+\. /, ""))}</li>)}</ol>;
        return <p key={index}>{lines.map((line, i) => <span key={i}>{formatInline(line)}{i < lines.length - 1 ? <br /> : null}</span>)}</p>;
      })}
    </div>
  );
}
function formatInline(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, index) => (part.startsWith("**") && part.endsWith("**") ? <strong key={index}>{part.slice(2, -2)}</strong> : <span key={index}>{part}</span>));
}

export function InfoPage() {
  const { page: slug } = useParams();
  const meta = slug ? INFO_PAGES[slug] : undefined;
  const { shop, site } = useSession();
  const { data, error, loading } = useAsync<{ page: { slug: string; title: string; body: string; meta_description: string; updated_at: number } }>(
    (signal) => get(`/pages/${slug}`, signal), [slug]);
  useDocumentTitle(`${data?.page.title ?? meta?.title ?? "Information"} | ${site.seo.titleSuffix || site.name}`, data?.page.meta_description);

  if (!meta) return <NotFound />;
  if (slug === "contact") return <ContactPage />;

  return (
    <div className="wrap py-10">
      <div className="grid gap-8 lg:grid-cols-[240px_1fr]">
        <aside className="lg:sticky lg:top-32 lg:self-start">
          <p className="mono text-[var(--brand)]">{meta.eyebrow}</p>
          <nav className="mt-3 space-y-1 text-sm">
            {Object.entries(INFO_PAGES).map(([key, value]) => (
              <Link key={key} to={`/${key}`} className={key === slug ? "block font-semibold" : "block link-quiet"}>{value.title}</Link>
            ))}
            <Link to="/faq" className="block link-quiet">FAQs</Link>
          </nav>
          <div className="mt-5 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-3 text-xs">
            <p className="font-semibold">Question not answered here?</p>
            {shop.phone || shop.serviceHours ? (
              <p className="mt-1 text-[var(--muted)]">{[shop.phone, shop.serviceHours].filter(Boolean).join(" · ")}</p>
            ) : null}
            <Link to="/contact" className="link mt-1 inline-block">Send a message</Link>
          </div>
        </aside>
        <article>
          <p className="mono text-[var(--brand)]">{meta.eyebrow}</p>
          <h1 className="display mt-1 text-4xl">{data?.page.title ?? meta.title}</h1>
          <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">{meta.intro}</p>
          <div className="mt-6 max-w-3xl">
            {loading && !data ? <Loading rows={6} /> : error ? <ErrorNote error={error} /> : data ? <Prose body={data.page.body} /> : null}
          </div>
          {slug === "returns" ? (
            <div className="mt-6 grid max-w-3xl gap-2 sm:grid-cols-3">
              <div className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-3"><p className="display text-2xl">{shop.afterSales.returnWindowDays}</p><p className="text-xs text-[var(--muted)]">days to start a return after delivery</p></div>
              <div className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-3"><p className="display text-2xl">{shop.afterSales.usedWarrantyDays}</p><p className="text-xs text-[var(--muted)]">days of warranty on pre-owned devices</p></div>
              <div className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-3"><p className="display text-2xl">{shop.afterSales.replacementWithinDays}</p><p className="text-xs text-[var(--muted)]">days for a dead-on-arrival replacement</p></div>
            </div>
          ) : null}
          {slug === "delivery" ? (
            <div className="mt-6 max-w-3xl"><Alert tone="info">{shop.policyNotes.delivery || `Courier delivery takes ${shop.delivery.estimate.minDays}–${shop.delivery.estimate.maxDays} days. The exact fee for your district appears at checkout, before you pay.`}</Alert></div>
          ) : null}
        </article>
      </div>
    </div>
  );
}

function ContactPage() {
  const { shop, site, user } = useSession();
  const { push } = useToast();
  const [form, setForm] = useState({ name: user?.fullName ?? "", email: user?.email ?? "", phone: user?.phone ?? "", subject: "", topic: "order", message: "", orderNumber: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  useDocumentTitle(`Contact us | ${site.seo.titleSuffix || site.name}`);
  return (
    <div className="wrap py-10">
      <div className="grid gap-8 lg:grid-cols-[1fr_1.1fr]">
        <div>
          <p className="mono text-[var(--brand)]">Talk to us</p>
          <h1 className="display mt-1 text-4xl">Contact us</h1>
          <p className="mt-2 max-w-md text-sm text-[var(--muted)]">Every message is read by the people who run the shop. Include the order number if you have one; it saves a round trip.</p>
          <dl className="mt-6 space-y-3 text-sm">
            {shop.phone ? <div className="flex items-start gap-2"><Phone size={16} className="mt-0.5 text-[var(--brand)]" /><div><dt className="font-semibold">Phone</dt><dd><a href={`tel:${shop.phone}`} className="link">{shop.phone}</a> · {shop.serviceHours}</dd></div></div> : null}
            {shop.supportEmail ? <div className="flex items-start gap-2"><Mail size={16} className="mt-0.5 text-[var(--brand)]" /><div><dt className="font-semibold">Email</dt><dd><a href={`mailto:${shop.supportEmail}`} className="link">{shop.supportEmail}</a></dd></div></div> : null}
            {shop.address ? <div className="flex items-start gap-2"><MapPin size={16} className="mt-0.5 text-[var(--brand)]" /><div><dt className="font-semibold">Shop</dt><dd>{shop.address}</dd><dd className="text-xs text-[var(--muted)]">{shop.openingHours}</dd></div></div> : null}
          </dl>
          <div className="mt-6 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4 text-xs text-[var(--muted)]">
            <p className="font-semibold text-[var(--ink)]">Faster answers</p>
            <p className="mt-1">Order status and courier details live on the <Link to="/track-order" className="link">tracking page</Link>. Warranty and return rules are written out in full, without small print.</p>
          </div>
        </div>
        <div className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-5">
          {sent ? (
            <div className="space-y-3">
              <Alert tone="ok" title="Message sent">We reply during service hours, usually the same day. A copy went to your inbox.</Alert>
              <Button variant="ghost" onClick={() => setSent(false)}>Send another message</Button>
            </div>
          ) : (
            <form className="space-y-3" onSubmit={async (event) => {
              event.preventDefault(); setBusy(true); setError(null);
              try { await post("/contact", form); setSent(true); push("Message sent"); }
              catch (err) { setError(err instanceof Error ? err.message : "The message could not be sent."); }
              finally { setBusy(false); }
            }}>
              <h2 className="display text-xl">Send a message</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Your name" htmlFor="c-name"><Input id="c-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoComplete="name" /></Field>
                <Field label="Email" htmlFor="c-email"><Input id="c-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoComplete="email" /></Field>
                <Field label="Mobile number" optional htmlFor="c-phone"><Input id="c-phone" value={form.phone} inputMode="tel" onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/[^\d]/g, "").slice(0, 11) })} /></Field>
                <Field label="Order number" optional htmlFor="c-order"><Input id="c-order" value={form.orderNumber} onChange={(e) => setForm({ ...form, orderNumber: e.target.value.toUpperCase() })} placeholder="VL-…" /></Field>
              </div>
              <Field label="Topic" htmlFor="c-topic"><Select id="c-topic" value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })}>
                <option value="order">An order or delivery</option><option value="product">A product question</option><option value="warranty">Warranty or repair</option><option value="return">Return or refund</option><option value="general">Something else</option>
              </Select></Field>
              <Field label="Subject" htmlFor="c-subject"><Input id="c-subject" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} maxLength={120} /></Field>
              <Field label="Message" htmlFor="c-message"><Textarea id="c-message" value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} maxLength={2000} /></Field>
              {error ? <ErrorNote error={new Error(error)} /> : null}
              <Button type="submit" loading={busy} className="w-full"><MessageSquare size={15} /> Send the message</Button>
              <p className="text-center text-[0.7rem] text-[var(--muted)]">We use your details only to answer this message.</p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export function FaqPage() {
  const { site } = useSession();
  const { data, error, loading } = useAsync<{ faqs: { id: string; question: string; answer: string; topic: string }[]; topics: string[]; updatedAt: number | null }>((signal) => get("/faqs", signal), []);
  const [topic, setTopic] = useState("All");
  const [open, setOpen] = useState<string | null>(null);
  useDocumentTitle(`Frequently asked questions | ${site.seo.titleSuffix || site.name}`);
  const faqs = (data?.faqs ?? []).filter((faq) => topic === "All" || faq.topic === topic);
  return (
    <div className="wrap py-10">
      <p className="mono text-[var(--brand)]">Questions</p>
      <h1 className="display mt-1 text-4xl">Frequently asked questions</h1>
      <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">Ordering, delivery, payment, used-device grades and returns. Each answer is written by the shop; if yours is not here, send a message and we will add it.</p>
      <div className="mt-5 flex flex-wrap gap-1.5">
        {["All", ...(data?.topics ?? [])].map((item) => (
          <button type="button" key={item} onClick={() => setTopic(item)} className={`chip ${topic === item ? "chip-ink" : ""}`}>{item}</button>
        ))}
      </div>
      <div className="mt-5 max-w-3xl">
        {loading && !data ? <Loading rows={6} /> : error ? <ErrorNote error={error} /> : faqs.length ? (
          <ul className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
            {faqs.map((faq) => (
              <li key={faq.id}>
                <button type="button" className="flex w-full items-center justify-between gap-4 py-4 text-left" onClick={() => setOpen(open === faq.id ? null : faq.id)} aria-expanded={open === faq.id}>
                  <span className="text-sm font-semibold sm:text-base">{faq.question}</span>
                  <ChevronDown size={18} className={`shrink-0 text-[var(--muted)] transition-transform ${open === faq.id ? "rotate-180" : ""}`} />
                </button>
                {open === faq.id ? <p className="pb-4 text-sm leading-relaxed text-[var(--muted)]">{faq.answer}</p> : null}
              </li>
            ))}
          </ul>
        ) : <Empty title="No questions in this topic yet" body="Try another topic, or ask us directly." action={<Link to="/contact" className="btn btn-primary">Ask the shop</Link>} />}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--card)] p-4">
          <div><p className="font-semibold">Question not listed?</p><p className="text-xs text-[var(--muted)]">We reply during service hours, usually the same day.</p></div>
          <Link to="/contact" className="btn btn-primary btn-sm">Contact us</Link>
        </div>
        <p className="mt-4 text-xs text-[var(--muted)]">{data?.updatedAt ? `Last changed ${dateOnly(data.updatedAt)} · ` : ""}Answers are updated by the shop. For the rules that applied to your order, the policy pages are the full text.</p>
      </div>
    </div>
  );
}
