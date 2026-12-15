"use client";
import { useUser } from "@clerk/nextjs";
import { useEffect, useRef, useState } from "react";
import { myReview, submitReview } from "@/app/actions";
import type { MyReview } from "@/lib/types";
import { Icon } from "./icon";
import { Modal } from "./modal";
import { useShop } from "./shop-provider";

const STATUS = {
  pending: "Thanks! Your review will appear here once our team has checked it.",
  approved: "You've reviewed this tee.",
  rejected: "Your review wasn't published. You can change it and send it again.",
};
const WORDS = ["", "Poor", "Fair", "Good", "Very good", "Excellent"];

/** Shown only to people who bought this tee and received it */
export function ReviewBox({ slug, name }: { slug: string; name: string }) {
  const { isSignedIn, user } = useUser();
  const [state, setState] = useState<{ user: string; mine: MyReview | null } | null>(null);
  const [open, setOpen] = useState(false);
  const { showToast } = useShop();
  const userId = isSignedIn ? user.id : null;
  // The reviews arrive after the page opens, so a link to #reviews from another page can't scroll to them by itself
  useEffect(() => { if (location.hash === "#reviews") document.getElementById("reviews")?.scrollIntoView(); }, []);
  useEffect(() => {
    if (!userId) return;
    let gone = false;
    myReview(slug).then((r) => { if (!gone) setState(r.ok && r.bought ? { user: userId, mine: r.mine } : null); }).catch(() => {});
    return () => { gone = true; };
  }, [slug, userId]);
  if (!userId || state?.user !== userId) return null;
  const { mine } = state;
  return (
    <div className="review-mine">
      <p role="status">{mine ? STATUS[mine.status] : "You bought this tee. How is it?"}</p>
      <button type="button" className="btn btn-outline" onClick={() => setOpen(true)}>{mine ? "Edit my review" : "Write a review"}</button>
      {open && <ReviewForm slug={slug} title={`Review ${name}`} start={mine ?? { rating: 0, body: "", name: user?.firstName?.slice(0, 40) ?? "", status: "pending" }} onClose={() => setOpen(false)}
        onSent={(sent) => { setState({ user: userId, mine: sent }); setOpen(false); showToast("Review sent. Thank you!"); }} />}
    </div>
  );
}

type FormProps = { slug: string; title: string; start: MyReview; onClose: () => void; onSent: (review: MyReview) => void };
function ReviewForm({ slug, title, start, onClose, onSent }: FormProps) {
  const [rating, setRating] = useState(start.rating);
  const [body, setBody] = useState(start.body);
  const [name, setName] = useState(start.name);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const missing = !rating ? ["Choose a star rating.", "input[type=radio]"] : !name.trim() ? ["Enter the name to show with your review.", "#r-name"] : null;
    if (missing) { setError(missing[0]); form.current?.querySelector<HTMLElement>(missing[1])?.focus(); return; }
    setBusy(true); setError("");
    const r = await submitReview({ slug, rating, body, name }).catch(() => ({ ok: false as const, error: "Couldn't send your review. Check your connection and try again." }));
    setBusy(false);
    if (r.ok) onSent({ rating, body: body.trim(), name: name.trim(), status: "pending" }); else setError(r.error);
  };
  return (
    <Modal title={title} onClose={onClose}>
      <form ref={form} noValidate className="size-form" onSubmit={submit}>
        <fieldset className="field plain"><legend>Your rating</legend>
          <div className="star-pick">
            {[1, 2, 3, 4, 5].map((n) => <label key={n} className={n <= rating ? "on" : ""}><input type="radio" name="rating" checked={rating === n} onChange={() => { setRating(n); setError(""); }} /><span className="sr-only">{n} {n === 1 ? "star" : "stars"}, {WORDS[n]}</span><Icon name="star" /></label>)}
            <span className="hint" aria-hidden="true">{WORDS[rating]}</span>
          </div>
        </fieldset>
        <div className="field">
          <label htmlFor="r-body">Your review <span className="hint">(optional)</span></label>
          <textarea id="r-body" rows={5} maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} aria-describedby="r-body-hint" />
          <p className="hint" id="r-body-hint">Fit, fabric, print, or anything you&apos;d tell a friend about the brand. {body.length}/1000</p>
        </div>
        <div className="field">
          <label htmlFor="r-name">Name to show</label>
          <input id="r-name" maxLength={40} autoComplete="given-name" value={name} onChange={(e) => { setName(e.target.value); setError(""); }} />
        </div>
        <p className="field-error" role="alert">{error}</p>
        <button className="btn" type="submit" aria-busy={busy}>{busy ? "Sending…" : "Send review"}</button>
        <p className="hint">Everyone can see your name, rating, size and review once we&apos;ve checked it.{start.rating ? " Until then, your earlier review is hidden." : ""}</p>
      </form>
    </Modal>
  );
}
