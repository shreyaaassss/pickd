"use client";
import { useEffect, useId, useState } from "react";
import { getSupportInfo, requestCallback, type SupportInfo, type SupportTopic } from "@/app/actions";
import type { ChatTurn } from "@/lib/chat";
import { SUPPORT } from "@/lib/shop";
import { useAccount } from "./account";
import { Icon } from "./icon";
import { Modal } from "./modal";

const TOPICS: [SupportTopic, string][] = [["order", "An order"], ["payment", "A payment or refund"], ["return", "A return or exchange"], ["size", "Sizes and fit"], ["other", "Something else"]];
const time = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const shown = (phone: string) => `${phone.slice(0, 5)} ${phone.slice(5)}`;

/** A button that opens "Talk to a person" in a window. */
export function SupportButton({ className = "btn btn-outline", orderNo, children }: { className?: string; orderNo?: number; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>{children}</button>
      {open && <Modal title="Talk to a person" onClose={() => setOpen(false)}><SupportPanel orderNo={orderNo} /></Modal>}
    </>
  );
}

/** Call pickd now, or ask for a call back. Used in its own window and inside the help chat. */
export function SupportPanel({ orderNo, chat, onDone }: { orderNo?: number; chat?: ChatTurn[]; onDone?: () => void }) {
  const { isLoaded, isSignedIn, open: signIn } = useAccount();
  const [info, setInfo] = useState<SupportInfo | null>(null);
  const [loadError, setLoadError] = useState("");
  const [sent, setSent] = useState<string | null>(null);

  useEffect(() => {
    if (!isSignedIn) return;
    let stale = false;
    getSupportInfo().then((r) => {
      if (stale) return;
      if (r.ok) setInfo(r); else setLoadError(r.error);
    }, () => { if (!stale) setLoadError("Couldn't load your details. Try again."); });
    return () => { stale = true; };
  }, [isSignedIn]);

  return (
    <div className="support">
      <a className="btn support-call" href={`tel:${SUPPORT.tel}`}><Icon name="phone" />Call {SUPPORT.phone}</a>
      <p className="support-hours">{SUPPORT.hours}. This is a demo number, so the call won&apos;t connect.</p>
      <h3>Or we&apos;ll call you</h3>
      {sent ? (
        <div role="status" className="support-sent">
          <Icon name="check" /><p>Got it. We&apos;ll call you on {sent} soon.</p>
          {onDone && <button type="button" className="text-link" onClick={onDone}>Back to the chat</button>}
        </div>
      ) : !isLoaded ? null : !isSignedIn ? (
        <><p>Sign in so we know which orders are yours.</p><button type="button" className="btn" onClick={signIn}>Sign in</button></>
      ) : loadError ? <p className="chat-error" role="alert">{loadError}</p>
        : !info ? <p>Loading…</p>
        : info.open.length >= 2 ? <Waiting open={info.open} />
        : <CallbackForm info={info} orderNo={orderNo} chat={chat} onSent={(phone) => setSent(shown(phone))} />}
    </div>
  );
}

function Waiting({ open }: { open: SupportInfo["open"] }) {
  return (
    <div role="status" className="support-sent">
      <p>You have {open.length} call-backs waiting. We&apos;ll ring you soon:</p>
      <ul>{open.map((r) => <li key={r.id}>{shown(r.phone)}, asked {time.format(new Date(r.createdAt))}</li>)}</ul>
    </div>
  );
}

function CallbackForm({ info, orderNo, chat, onSent }: { info: SupportInfo; orderNo?: number; chat?: ChatTurn[]; onSent: (phone: string) => void }) {
  const id = useId();
  const [phone, setPhone] = useState(info.phone ?? "");
  const [order, setOrder] = useState(orderNo && info.orders.includes(orderNo) ? String(orderNo) : "");
  const [topic, setTopic] = useState<SupportTopic>(orderNo ? "order" : chat?.length ? "other" : "order");
  const [message, setMessage] = useState(chat?.length ? "I asked the help chat, but need a person." : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError("");
    const res = await requestCallback({ orderNo: order ? Number(order) : null, phone, topic, message, chat })
      .catch(() => ({ ok: false as const, error: "Couldn't reach pickd. Check your connection and try again." }));
    setBusy(false);
    if (res.ok) onSent(phone.replace(/\D/g, "").slice(-10)); else setError(res.error);
  }

  return (
    <form className="support-form" onSubmit={submit} noValidate>
      {info.open.length > 0 && <p className="support-note">You already asked for a call at {time.format(new Date(info.open[0].createdAt))}. You can add one more.</p>}
      <label htmlFor={`${id}-phone`}>Mobile number</label>
      <input id={`${id}-phone`} type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={14} required value={phone} onChange={(e) => setPhone(e.target.value)} />
      <label htmlFor={`${id}-topic`}>What is it about?</label>
      <select id={`${id}-topic`} value={topic} onChange={(e) => setTopic(e.target.value as SupportTopic)}>
        {TOPICS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
      {info.orders.length > 0 && <>
        <label htmlFor={`${id}-order`}>Which order? <span className="optional">(optional)</span></label>
        <select id={`${id}-order`} value={order} onChange={(e) => setOrder(e.target.value)}>
          <option value="">Not about an order</option>
          {info.orders.map((n) => <option key={n} value={n}>PKD{n}</option>)}
        </select>
      </>}
      <label htmlFor={`${id}-msg`}>What went wrong?</label>
      <textarea id={`${id}-msg`} rows={3} maxLength={1000} required value={message} onChange={(e) => setMessage(e.target.value)} />
      {chat?.length ? <p className="support-note">We&apos;ll see your chat so you don&apos;t have to repeat yourself.</p> : null}
      {error && <p className="chat-error" role="alert">{error}</p>}
      <button type="submit" className="btn" disabled={busy}>{busy ? "Sending…" : "Call me back"}</button>
    </form>
  );
}
