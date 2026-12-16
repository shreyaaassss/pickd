"use client";
import { useState } from "react";
import { reportDesign } from "@/app/brand-actions";
import { useAccount } from "./account";
import { Modal } from "./modal";

/** For rights holders: tells pickd staff this design copies their work. */
export function ReportDesign({ slug, name }: { slug: string; name: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="text-link report-design" onClick={() => setOpen(true)}>Report this design</button>
      {open && <Modal title="Report this design" onClose={() => setOpen(false)}><ReportForm slug={slug} name={name} /></Modal>}
    </>
  );
}

function ReportForm({ slug, name }: { slug: string; name: string }) {
  const { isLoaded, isSignedIn, open: signIn } = useAccount();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ field?: string; text: string } | null>(null);
  const [sent, setSent] = useState(false);

  if (sent) return <p className="support-sent" role="status">Thanks. pickd staff will look into <b>{name}</b> and email you. If it copies your work, we take it down.</p>;
  if (!isLoaded) return <p className="hint">Loading…</p>;
  if (!isSignedIn) return (
    <div className="support"><p>If <b>{name}</b> copies your artwork, character, logo or likeness, tell us and we&apos;ll look into it. Sign in first so we can reply.</p>
      <div className="btns"><button type="button" className="btn" onClick={signIn}>Sign in</button></div></div>
  );

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const f = new FormData(e.currentTarget);
    setBusy(true); setError(null);
    const res = await reportDesign({ slug, ownerName: String(f.get("owner_name")), link: String(f.get("link")), message: String(f.get("message")) })
      .catch(() => ({ ok: false as const, error: "Couldn't send. Check your connection and try again.", field: undefined }));
    setBusy(false);
    if (res.ok) setSent(true); else setError({ field: res.field, text: res.error });
  }

  const bad = (n: string) => (error?.field === n) || undefined;
  return (
    <form className="support-form" onSubmit={submit} noValidate>
      <p>If <b>{name}</b> copies your artwork, character, logo or likeness, tell us. Staff review every report.</p>
      <div className="field"><label htmlFor="r-owner">Who owns the original?</label><input id="r-owner" name="owner_name" maxLength={120} required aria-invalid={bad("owner_name")} placeholder="You, or the company you act for" /></div>
      <div className="field"><label htmlFor="r-link">Link to the original <span className="hint">(optional)</span></label><input id="r-link" name="link" type="url" inputMode="url" maxLength={300} placeholder="https://" aria-invalid={bad("link")} /></div>
      <div className="field"><label htmlFor="r-msg">What was copied?</label><textarea id="r-msg" name="message" rows={4} maxLength={2000} required aria-invalid={bad("message")} /></div>
      <p className="field-error" role="alert">{error?.text}</p>
      <button className="btn" type="submit" disabled={busy}>{busy ? "Sending…" : "Send report"}</button>
    </form>
  );
}
