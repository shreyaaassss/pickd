"use client";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { askPickd } from "@/app/actions";
import type { ChatTurn } from "@/lib/chat";
import { useAccount } from "./account";
import { Icon } from "./icon";
import { SupportPanel } from "./support";

const HELLO = "Hi! Ask me about your orders, refunds, pickd credits, sizes or delivery.";
const IDEAS = ["Where is my latest order?", "Do you deliver to 411045?", "Which size fits a 40 inch chest?"];

/** The help chat: a button in the corner that opens a small conversation window. Hidden during checkout. */
export function HelpChat() {
  const [open, setOpen] = useState(false);
  if (usePathname().startsWith("/checkout")) return null;
  return (
    <>
      {!open && <button type="button" className="chat-fab" onClick={() => setOpen(true)} aria-label="Open help chat"><Icon name="headset" /><span>Help</span></button>}
      {open && <ChatWindow onClose={() => setOpen(false)} />}
    </>
  );
}

function ChatWindow({ onClose }: { onClose: () => void }) {
  const { isLoaded, isSignedIn, open: signIn } = useAccount();
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [person, setPerson] = useState(false);
  const log = useRef<HTMLDivElement>(null), input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { input.current?.focus(); }, [isSignedIn]);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [turns, busy]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, [onClose]);

  async function send(text: string) {
    text = text.trim();
    if (!text || busy) return;
    const next = [...turns, { role: "user" as const, text }];
    setTurns(next); setDraft(""); setError(""); setBusy(true);
    const res = await askPickd(next).catch(() => ({ ok: false as const, error: "Couldn't reach pickd. Check your connection and try again." }));
    setBusy(false);
    if (res.ok) setTurns([...next, { role: "assistant", text: res.reply }]);
    else { setTurns(turns); setDraft(text); setError(res.error); }
    input.current?.focus();
  }

  return (
    <section className="chat" role="dialog" aria-label="pickd help chat">
      <header className="chat-head">
        <h2>{person ? "Talk to a person" : "pickd help"}</h2>
        {person ? <button type="button" className="text-link chat-switch" onClick={() => setPerson(false)}>Back to chat</button>
          : <button type="button" className="text-link chat-switch" onClick={() => setPerson(true)}>Talk to a person</button>}
        <button type="button" className="icon-btn" aria-label="Close help chat" onClick={onClose}><Icon name="close" /></button>
      </header>
      {person ? <div className="chat-log"><SupportPanel chat={turns} onDone={() => setPerson(false)} /></div> : <>
      <div className="chat-log" ref={log} aria-live="polite">
        <p className="chat-msg bot">{HELLO}</p>
        {turns.map((t, i) => <p key={i} className={`chat-msg ${t.role === "user" ? "me" : "bot"}`}>{t.text}</p>)}
        {busy && <p className="chat-msg bot chat-typing">Looking that up…</p>}
        {isSignedIn && !turns.length && !busy && (
          <div className="chat-ideas">{IDEAS.map((q) => <button key={q} type="button" onClick={() => send(q)}>{q}</button>)}</div>
        )}
      </div>
      {error && <p className="chat-error" role="alert">{error}</p>}
      {!isLoaded ? null : isSignedIn ? (
        <form className="chat-form" onSubmit={(e) => { e.preventDefault(); send(draft); }}>
          <label htmlFor="chat-input" className="sr-only">Your question</label>
          <textarea id="chat-input" ref={input} rows={1} maxLength={1000} value={draft} placeholder="Ask a question"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(draft); } }} />
          <button type="submit" className="btn" disabled={busy || !draft.trim()}>Send</button>
        </form>
      ) : (
        <div className="chat-form chat-signin">
          <p>Sign in so I can look up your orders.</p>
          <button type="button" className="btn" onClick={signIn}>Sign in</button>
        </div>
      )}
      </>}
      <p className="chat-note">Answers are written by AI and can be wrong. It can look things up but can&apos;t change an order.</p>
    </section>
  );
}
