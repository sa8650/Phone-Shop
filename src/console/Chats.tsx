import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, MessageSquare, Send } from "lucide-react";
import { api, get, patch, post } from "../lib/api";
import { useAsync, useDebounced } from "../lib/hooks";
import { useToast } from "../lib/toast";
import { dateTime } from "../lib/format";
import { Button, Empty, ErrorNote, Loading, Pill, Select, cx } from "../components/ui";
import { ConsolePage } from "./shell";

interface ChatSummary {
  id: string; subject: string; status: "open" | "pending" | "closed"; name: string; email: string;
  unread: number; lastMessageAt: number; createdAt: number;
}
interface ChatMessage { id: string; sender: "customer" | "staff"; body: string; createdAt: number; readAt: number | null }

const time = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const statusLabel = (status: string) => status === "open" ? "Needs a reply" : status === "pending" ? "Replied" : "Closed";

export function ChatsPage() {
  const [status, setStatus] = useState("");
  const [query, setQuery] = useState("");
  const search = useDebounced(query, 250);
  const { data, error, loading, reload } = useAsync<{ conversations: ChatSummary[] }>(
    (signal) => get(`/admin/conversations?status=${encodeURIComponent(status)}&q=${encodeURIComponent(search)}`, signal), [status, search]);
  const { push } = useToast();
  const [selected, setSelected] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversation, setConversation] = useState<ChatSummary | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [threadError, setThreadError] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const lastAt = messages.reduce((latest, message) => Math.max(latest, message.createdAt), 0);
  const list = data?.conversations ?? [];
  const unreadTotal = useMemo(() => list.reduce((total, item) => total + item.unread, 0), [list]);

  const load = async (id: string, after = 0) => {
    try {
      const payload = await api<{ conversation: ChatSummary; messages: ChatMessage[] }>(`/admin/conversations/${id}${after ? `?after=${after}` : ""}`);
      setConversation(payload.conversation);
      setMessages((current) => after ? [...current, ...payload.messages.filter((message) => !current.some((item) => item.id === message.id))] : payload.messages);
      if (!after) reload();
      requestAnimationFrame(() => { if (scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight; });
    } catch (err) { setThreadError(err instanceof Error ? err.message : "Could not open this chat."); }
  };

  useEffect(() => {
    if (!selected) { setConversation(null); setMessages([]); return; }
    setThreadError(null);
    void load(selected);
  }, [selected]);

  useEffect(() => {
    if (!selected) return;
    const timer = window.setInterval(() => void load(selected, lastAt), 4000);
    return () => window.clearInterval(timer);
  }, [selected, lastAt]);

  const reply = async () => {
    if (!selected || !draft.trim()) return;
    setBusy(true); setThreadError(null);
    const body = draft;
    setDraft("");
    try {
      const result = await post<{ messages: ChatMessage[] }>(`/admin/conversations/${selected}/messages`, { message: body });
      setMessages((current) => [...current, ...result.messages.filter((message) => !current.some((item) => item.id === message.id))]);
      reload();
    } catch (err) { setDraft(body); setThreadError(err instanceof Error ? err.message : "The reply could not be sent."); }
    finally { setBusy(false); }
  };

  const setChatStatus = async (next: "open" | "pending" | "closed") => {
    if (!selected) return;
    try { await patch(`/admin/conversations/${selected}`, { status: next }); setConversation((current) => current ? { ...current, status: next } : current); push(`Chat marked ${next}`); reload(); }
    catch (err) { setThreadError(err instanceof Error ? err.message : "Could not change the status."); }
  };

  return (
    <ConsolePage title="Chats" intro="Every buyer message, guest or signed in. Replies are near-real-time; each thread belongs to one buyer and only their token or account can read it." actions={<span className="chip chip-brand"><MessageSquare size={12} /> {unreadTotal} unread</span>}>
      <ErrorNote error={error} />
      <div className="mb-3 flex flex-wrap gap-2">
        <div className="w-40"><Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status"><option value="">All chats</option><option value="open">Needs a reply</option><option value="pending">Replied</option><option value="closed">Closed</option></Select></div>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, email or subject" aria-label="Search chats" className="input max-w-xs" />
        <Button size="sm" variant="ghost" onClick={reload}>Refresh</Button>
      </div>

      <div className="grid gap-3 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <div className={cx("space-y-1.5", selected && "hidden lg:block")}>
          {loading && !data ? <Loading rows={4} /> : list.length ? list.map((item) => (
            <button key={item.id} type="button" onClick={() => setSelected(item.id)}
              className={cx("w-full rounded-[calc(var(--radius)*0.6)] border p-2.5 text-left transition-colors", selected === item.id ? "border-[var(--ink)] bg-[var(--soft)]" : "border-[var(--line)] bg-[var(--card)] hover:border-[var(--line-strong)]")}>
              <div className="flex items-center gap-1.5">
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{item.name}</span>
                {item.unread ? <span className="grid min-w-4 place-items-center rounded-full bg-[var(--brand)] px-1 text-[0.6rem] font-bold text-white">{item.unread}</span> : null}
                <Pill value={item.status === "open" ? "pending" : item.status === "pending" ? "answered" : "closed"} label={statusLabel(item.status)} />
              </div>
              <p className="truncate text-xs text-[var(--muted)]">{item.subject}</p>
              <p className="text-[0.65rem] text-[var(--muted)]">{item.email || "No email"} · {dateTime(item.lastMessageAt)}</p>
            </button>
          )) : <Empty title="No chats here" body="New buyer messages appear in this list with an unread count." />}
        </div>

        <div className={cx("card flex min-h-[24rem] flex-col overflow-hidden", !selected && "hidden lg:flex")}>
          {!selected ? (
            <div className="grid flex-1 place-items-center p-6 text-center text-sm text-[var(--muted)]">Choose a conversation to read it.</div>
          ) : (
            <>
              <header className="flex flex-wrap items-center gap-2 border-b border-[var(--line)] px-3 py-2.5">
                <button type="button" onClick={() => setSelected(null)} className="rounded p-1 text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)] lg:hidden" aria-label="Back to the list"><ArrowLeft size={15} /></button>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{conversation?.name ?? "Chat"} · <span className="font-normal text-[var(--muted)]">{conversation?.email}</span></p>
                  <p className="truncate text-xs text-[var(--muted)]">{conversation?.subject}{conversation?.status ? ` · ${statusLabel(conversation.status)}` : ""}</p>
                </div>
                <div className="flex gap-1.5">
                  {(["open", "pending", "closed"] as const).map((next) => (
                    <Button key={next} size="sm" variant={conversation?.status === next ? "ink" : "ghost"} onClick={() => void setChatStatus(next)}>{next === "open" ? "Reopen" : next === "pending" ? "Replied" : "Close"}</Button>
                  ))}
                </div>
              </header>

              <div ref={scroller} className="flex-1 space-y-2 overflow-y-auto bg-[var(--soft)] px-3 py-3">
                {messages.map((message) => (
                  <div key={message.id} className={cx("flex", message.sender === "staff" ? "justify-end" : "justify-start")}>
                    <div className={cx("max-w-[80%] rounded-2xl px-3 py-1.5 text-sm", message.sender === "staff" ? "rounded-br-sm bg-[var(--brand)] text-white" : "rounded-bl-sm border border-[var(--line)] bg-[var(--card)]")}>
                      <p className="whitespace-pre-wrap break-words">{message.body}</p>
                      <p className={cx("mt-0.5 text-right text-[0.6rem]", message.sender === "staff" ? "text-white/70" : "text-[var(--muted)]")}>{time(message.createdAt)}{message.readAt ? " · read" : ""}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="border-t border-[var(--line)] px-2.5 py-2">
                {threadError ? <div className="mb-2"><ErrorNote error={new Error(threadError)} /></div> : null}
                {conversation?.status === "closed" ? (
                  <div className="flex items-center justify-between gap-2 text-xs text-[var(--muted)]">
                    <span>Closed chats cannot be replied to.</span>
                    <Button size="sm" variant="ghost" onClick={() => void setChatStatus("open")}>Reopen</Button>
                  </div>
                ) : conversation ? (
                  <div className="flex items-end gap-1.5">
                    <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={2} maxLength={2000} className="textarea min-h-9 flex-1 resize-none py-1.5 text-sm" placeholder="Write a reply…" aria-label="Reply to the customer"
                      onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void reply(); } }} />
                    <Button size="sm" loading={busy} disabled={!draft.trim()} onClick={() => void reply()} aria-label="Send reply"><Send size={15} /></Button>
                  </div>
                ) : <p className="px-1 py-1 text-xs text-[var(--muted)]">Loading…</p>}
              </div>
            </>
          )}
        </div>
      </div>
    </ConsolePage>
  );
}
