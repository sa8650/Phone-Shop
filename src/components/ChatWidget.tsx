import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import { ArrowLeft, MessageCircle, Send, X } from "lucide-react";
import { ApiError, api, post } from "../lib/api";
import { useSession } from "../lib/session";
import { useToast } from "../lib/toast";
import { Button, ErrorNote, Field, Input, cx } from "./ui";

interface ChatSummary {
  id: string; subject: string; status: "open" | "pending" | "closed"; name: string; email: string;
  unread: number; lastMessageAt: number; createdAt: number;
}
interface ChatMessage { id: string; sender: "customer" | "staff"; body: string; createdAt: number; readAt: number | null }
interface ThreadPayload { conversation: ChatSummary; messages: ChatMessage[] }

const STORE_KEY = "voltra:chat";
const time = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const day = (ms: number) => new Date(ms).toLocaleDateString([], { day: "numeric", month: "short" });

function readGuest(): { token: string; id: string } {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORE_KEY) ?? "{}") as { token?: string; id?: string };
    return { token: parsed.token ?? "", id: parsed.id ?? "" };
  } catch { return { token: "", id: "" }; }
}
function saveGuest(token: string, id: string): void {
  try { localStorage.setItem(STORE_KEY, JSON.stringify({ token, id })); } catch { /* private mode */ }
}
function clearGuest(): void {
  try { localStorage.removeItem(STORE_KEY); } catch { /* private mode */ }
}

export function ChatWidget() {
  const { user, site } = useSession();
  const { push } = useToast();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [guest, setGuest] = useState(readGuest);
  const [conversations, setConversations] = useState<ChatSummary[]>([]);
  const [conversation, setConversation] = useState<ChatSummary | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [form, setForm] = useState({ name: "", email: "", message: "" });
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unread, setUnread] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const lastAt = messages.reduce((latest, message) => Math.max(latest, message.createdAt), 0);

  const headers = guest.token ? { "x-chat-token": guest.token } : undefined;
  const hidden = location.pathname.startsWith("/console");

  const scrollDown = () => requestAnimationFrame(() => { if (scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight; });

  const loadThread = async (id: string) => {
    try {
      const data = await api<ThreadPayload>(`/chat/${id}`, headers ? { headers } : {});
      setConversation(data.conversation);
      setMessages(data.messages);
      setConversations((current) => current.map((item) => item.id === id ? { ...item, unread: 0 } : item));
      scrollDown();
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        clearGuest();
        setGuest({ token: "", id: "" });
        setConversation(null);
        setMessages([]);
        setConversations([]);
        setError("That conversation is no longer available on this device. Start a new one below.");
      } else {
        setError("That conversation could not be opened. Please try again.");
      }
    }
  };

  // The bubble shows replies the buyer has not read yet — signed in or guest.
  useEffect(() => {
    if (open || (!user && !guest.id)) { setUnread(0); return; }
    let cancelled = false;
    const tick = async () => {
      try {
        const path = guest.id ? `/chat?conversation=${encodeURIComponent(guest.id)}` : "/chat";
        const data = await api<{ conversations: ChatSummary[] }>(path, headers ? { headers } : {});
        if (!cancelled) setUnread(data.conversations.reduce((total, item) => total + item.unread, 0));
      } catch { /* offline is fine for a badge */ }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), 45_000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [user?.id, open, guest.id, guest.token]);

  // Opening the widget restores the guest thread from the stored token, or lists a customer's threads.
  useEffect(() => {
    if (!open) return;
    setError(null);
    const boot = async () => {
      try {
        const data = await api<{ conversations: ChatSummary[] }>(guest.id ? `/chat?conversation=${encodeURIComponent(guest.id)}` : "/chat", headers ? { headers } : {});
        setConversations(data.conversations);
        if (user && data.conversations.length) await loadThread(data.conversations[0]!.id);
        else if (!user && guest.id && data.conversations.length) await loadThread(guest.id);
      } catch { /* the form is still usable */ }
    };
    void boot();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, user?.id, guest.id]);

  // Near-real-time replies: the panel polls only while it is open.
  useEffect(() => {
    if (!open || !conversation) return;
    const id = conversation.id;
    const timer = window.setInterval(async () => {
      try {
        const data = await api<ThreadPayload>(`/chat/${id}?after=${lastAt}`, headers ? { headers } : {});
        if (data.messages.length) {
          setMessages((current) => [...current, ...data.messages.filter((message) => !current.some((item) => item.id === message.id))]);
          scrollDown();
        }
        setConversation(data.conversation);
      } catch { /* try again next tick */ }
    }, 4000);
    return () => window.clearInterval(timer);
  }, [open, conversation?.id, lastAt, guest.token]);

  const start = async () => {
    setBusy(true); setError(null);
    if (form.message.trim().length < 2) { setError("Write a message first."); setBusy(false); return; }
    try {
      const result = await post<{ conversation: ChatSummary; token: string | null }>("/chat", {
        name: form.name, email: form.email, message: form.message,
      });
      if (result.token) { saveGuest(result.token, result.conversation.id); setGuest({ token: result.token, id: result.conversation.id }); }
      setConversation(result.conversation);
      setConversations((current) => [{ ...result.conversation, unread: 0 }, ...current.filter((item) => item.id !== result.conversation.id)]);
      setForm({ name: "", email: "", message: "" });
      await loadThread(result.conversation.id);
      push("Message sent. We reply here.");
    } catch (err) { setError(err instanceof Error ? err.message : "The message could not be sent."); }
    finally { setBusy(false); }
  };

  const send = async () => {
    if (!conversation || draft.trim().length < 1) return;
    setBusy(true); setError(null);
    const body = draft;
    setDraft("");
    try {
      const result = await post<{ messages: ChatMessage[] }>(`/chat/${conversation.id}/messages`, { message: body });
      setMessages((current) => [...current, ...result.messages.filter((message) => !current.some((item) => item.id === message.id))]);
      scrollDown();
    } catch (err) {
      setDraft(body);
      setError(err instanceof Error ? err.message : "The message could not be sent.");
    } finally { setBusy(false); }
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (hidden) return null;

  return (
    <>
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} aria-label="Chat with the shop"
          className="fixed bottom-[calc(4.6rem+env(safe-area-inset-bottom))] right-4 z-40 flex items-center gap-2 rounded-full bg-[var(--ink)] py-2.5 pl-3.5 pr-3.5 text-sm font-semibold text-[var(--canvas)] shadow-lg transition-transform hover:-translate-y-0.5 lg:bottom-5">
          <span className="relative">
            <MessageCircle size={19} aria-hidden />
            {unread > 0 ? <span className="absolute -right-2 -top-2 grid min-w-4 place-items-center rounded-full bg-[var(--accent)] px-1 text-[0.6rem] font-bold text-[var(--ink)]">{unread > 9 ? "9+" : unread}</span> : null}
          </span>
          <span className="hidden sm:inline">Chat</span>
        </button>
      ) : null}

      {open ? (
        <div className="fixed inset-0 z-50 flex items-end justify-end sm:p-4" role="presentation">
          <button type="button" aria-label="Close chat backdrop" className="absolute inset-0 bg-[color-mix(in_srgb,var(--ink)_35%,transparent)] sm:bg-transparent" onClick={() => setOpen(false)} />
          <section role="dialog" aria-modal="true" aria-label="Chat with the shop"
            className="relative flex h-[min(88dvh,40rem)] w-full flex-col overflow-hidden rounded-t-[var(--radius)] border border-[var(--line)] bg-[var(--card)] shadow-2xl sm:w-[24rem] sm:rounded-[var(--radius)]">
            <header className="flex items-start justify-between gap-2 border-b border-[var(--line)] bg-[var(--ink)] px-3.5 py-3 text-[var(--canvas)]">
              <div>
                <p className="text-sm font-semibold">{site.name}</p>
                <p className="text-[0.7rem] text-[var(--canvas)]/65">We usually reply during shop hours. Messages stay here.</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close chat" className="rounded p-1 hover:bg-white/10"><X size={17} /></button>
            </header>

            {conversation ? (
              <>
                <div className="flex items-center gap-2 border-b border-[var(--line)] px-3 py-2">
                  <button type="button" onClick={() => { setConversation(null); setMessages([]); }} aria-label="Back to conversations" className="rounded p-1 text-[var(--muted)] hover:bg-[var(--soft)] hover:text-[var(--ink)]"><ArrowLeft size={15} /></button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold">{conversation.subject}</p>
                    <p className="text-[0.65rem] capitalize text-[var(--muted)]">{conversation.status === "open" ? "Open, waiting for us" : conversation.status === "pending" ? "We replied" : "Closed"}</p>
                  </div>
                  {conversation.status === "closed" ? <Button size="sm" variant="ghost" onClick={() => { setConversation(null); setMessages([]); }}>New chat</Button> : null}
                </div>

                <div ref={scroller} className="flex-1 space-y-2 overflow-y-auto bg-[var(--soft)] px-3 py-3" aria-live="polite">
                  {messages.map((message, index) => {
                    const previous = messages[index - 1];
                    const newDay = !previous || day(previous.createdAt) !== day(message.createdAt);
                    return (
                      <div key={message.id}>
                        {newDay ? <p className="my-2 text-center text-[0.62rem] uppercase tracking-wide text-[var(--muted)]">{day(message.createdAt)}</p> : null}
                        <div className={cx("flex", message.sender === "customer" ? "justify-end" : "justify-start")}>
                          <div className={cx("max-w-[82%] rounded-2xl px-3 py-1.5 text-sm", message.sender === "customer" ? "rounded-br-sm bg-[var(--brand)] text-white" : "rounded-bl-sm border border-[var(--line)] bg-[var(--card)] text-[var(--ink)]")}>
                            <p className="whitespace-pre-wrap break-words">{message.body}</p>
                            <p className={cx("mt-0.5 text-right text-[0.58rem]", message.sender === "customer" ? "text-white/70" : "text-[var(--muted)]")}>{time(message.createdAt)}</p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {conversation.status === "closed" ? (
                  <div className="border-t border-[var(--line)] px-3 py-3 text-center text-xs text-[var(--muted)]">This conversation is closed. Start a new chat to keep talking.</div>
                ) : (
                  <div className="border-t border-[var(--line)] px-2.5 py-2">
                    {error ? <div className="mb-2"><ErrorNote error={new Error(error)} /></div> : null}
                    <div className="flex items-end gap-1.5">
                      <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={1} maxLength={2000} placeholder="Write a message…" aria-label="Your message"
                        className="textarea min-h-9 max-h-28 flex-1 resize-none py-1.5 text-sm"
                        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }} />
                      <Button size="sm" loading={busy} disabled={!draft.trim()} onClick={() => void send()} aria-label="Send message"><Send size={15} /></Button>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="flex-1 space-y-3 overflow-y-auto px-3.5 py-3.5">
                {conversations.length ? (
                  <div className="space-y-1.5">
                    <p className="field-label">Your conversations</p>
                    {conversations.map((item) => (
                      <button key={item.id} type="button" onClick={() => void loadThread(item.id)}
                        className="flex w-full items-center gap-2 rounded-[calc(var(--radius)*0.55)] border border-[var(--line)] px-2.5 py-2 text-left hover:border-[var(--ink)]">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-semibold">{item.subject}</span>
                          <span className="block text-[0.65rem] text-[var(--muted)]">{item.status === "closed" ? "Closed" : item.status === "pending" ? "We replied" : "Open"} · {day(item.lastMessageAt)}</span>
                        </span>
                        {item.unread ? <span className="grid min-w-4 place-items-center rounded-full bg-[var(--brand)] px-1 text-[0.6rem] font-bold text-white">{item.unread}</span> : null}
                      </button>
                    ))}
                    <p className="pt-1 text-[0.65rem] uppercase tracking-wide text-[var(--muted)]">Or start a new chat</p>
                  </div>
                ) : (
                  <div className="rounded-[calc(var(--radius)*0.6)] bg-[var(--soft)] px-3 py-2.5 text-xs text-[var(--muted)]">
                    Tell us what you need. No account required; this conversation stays available on this device.
                  </div>
                )}
                {error ? <ErrorNote error={new Error(error)} /> : null}
                {!user ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Field label="Your name" optional htmlFor="chat-name"><Input id="chat-name" value={form.name} autoComplete="name" onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
                    <Field label="Email" optional htmlFor="chat-email" hint="Only needed if you want a reply by email."><Input id="chat-email" type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
                  </div>
                ) : <p className="text-xs text-[var(--muted)]">Signed in as {user.email}. We will reply here.</p>}
                <Field label="Message" htmlFor="chat-message"><textarea id="chat-message" value={form.message} rows={3} maxLength={2000} placeholder="Which phone are you looking at, or what do you need help with?" className="textarea" onChange={(e) => setForm({ ...form, message: e.target.value })} /></Field>
                <Button className="w-full" loading={busy} disabled={!form.message.trim()} onClick={() => void start()}>Send message</Button>
                <p className="text-center text-[0.62rem] text-[var(--muted)]">Never share a password, PIN, card number or wallet seed phrase here.</p>
              </div>
            )}
          </section>
        </div>
      ) : null}
    </>
  );
}
