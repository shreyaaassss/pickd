"use client";
import { useUser } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { applyAsBrand } from "@/app/brand-actions";
import { gstinProblem, panProblem, trademarkProblem } from "@/lib/brand-checks";
import { useShop } from "./shop-provider";

type FieldProps = React.InputHTMLAttributes<HTMLInputElement> & { name: string; label: React.ReactNode; hint?: string; error?: string };
function Field({ name, label, hint, error, ...input }: FieldProps) {
  const hintId = hint || error ? `b-${name}-hint` : undefined;
  return (
    <div className="field">
      <label htmlFor={`b-${name}`}>{label}</label>
      <input id={`b-${name}`} name={name} aria-invalid={!!error || undefined} aria-describedby={hintId} {...input} />
      {(error || hint) && <p className={error ? "field-error" : "hint"} id={hintId}>{error || hint}</p>}
    </div>
  );
}
const optional = <span className="hint">(optional)</span>;

/** The "Sell on pickd" form. Every check here is repeated on the server. */
export function BrandApplyForm() {
  const { user } = useUser();
  const { findArea } = useShop();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pin, setPin] = useState("");
  const area = pin.length === 6 ? findArea(pin) : null;

  /** Instant checks as the shopper leaves each field, so a GST typo shows before they press Send. */
  function check(name: string, value: string) {
    const data = new FormData(form.current!);
    const problem = name === "pan" ? panProblem(value)
      : name === "gstin" ? gstinProblem(value, String(data.get("pan") ?? ""))
      : name === "trademark_no" ? trademarkProblem(value)
      : null;
    setErrors((e) => ({ ...e, [name]: problem ?? "" }));
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(e.currentTarget);
    const local = { pan: panProblem(String(data.get("pan"))), gstin: gstinProblem(String(data.get("gstin")), String(data.get("pan"))) };
    if (local.pan || local.gstin) {
      setErrors((x) => ({ ...x, pan: local.pan ?? "", gstin: local.gstin ?? "" }));
      form.current!.querySelector<HTMLElement>(`#b-${local.pan ? "pan" : "gstin"}`)?.focus();
      return;
    }
    setBusy(true); setServerError("");
    const res = await applyAsBrand(data).catch(() => ({ ok: false as const, error: "Couldn't send. Check your connection and try again.", field: undefined }));
    setBusy(false);
    if (res.ok) return router.refresh();
    if (res.field) {
      setErrors((x) => ({ ...x, [res.field!]: res.error }));
      form.current!.querySelector<HTMLElement>(`#b-${res.field}`)?.focus();
    } else setServerError(res.error);
  }

  const err = (n: string) => errors[n] || undefined;
  const blur = (e: React.FocusEvent<HTMLInputElement>) => check(e.target.name, e.target.value);
  return (
    <form ref={form} className="brand-form" noValidate onSubmit={submit}>
      <fieldset>
        <legend>Your brand</legend>
        <Field name="brand_name" label="Brand name" hint="As shoppers will see it" required maxLength={60} error={err("brand_name")} />
        <div className="field">
          <label htmlFor="b-about">What do you sell?</label>
          <textarea id="b-about" name="about" rows={3} required minLength={20} maxLength={1000} aria-invalid={!!err("about") || undefined} placeholder="Graphic tees, made in Pune, ₹799 to ₹1,499…" />
          {err("about") && <p className="field-error">{err("about")}</p>}
        </div>
        <Field name="link" label={<>Website or Instagram {optional}</>} type="url" inputMode="url" placeholder="https://" maxLength={200} error={err("link")} />
      </fieldset>

      <fieldset>
        <legend>Business details</legend>
        <Field name="legal_name" label="Business name" hint="Exactly as on your GST certificate" required maxLength={120} error={err("legal_name")} />
        <div className="grid2">
          <Field name="pan" label="PAN" autoCapitalize="characters" maxLength={10} required placeholder="ABCDE1234F" onBlur={blur} error={err("pan")} />
          <Field name="gstin" label="GST number" autoCapitalize="characters" maxLength={15} required placeholder="27ABCDE1234F1Z5" onBlur={blur} error={err("gstin")} />
        </div>
        <Field name="trademark_no" label={<>Trademark number {optional}</>} inputMode="numeric" maxLength={8} onBlur={blur} error={err("trademark_no")} hint="If your brand name is registered or applied for" />
      </fieldset>

      <fieldset>
        <legend>Pickup address</legend>
        <p className="hint">Where riders collect orders. It must be in pickd&apos;s delivery area in Pune.</p>
        <Field name="pickup_line1" label="Building and street" required maxLength={200} error={err("pickup_line1")} />
        <Field name="pickup_line2" label="Area" required maxLength={200} error={err("pickup_line2")} />
        <Field name="pickup_pincode" label="Pincode" inputMode="numeric" maxLength={6} required value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
          error={err("pickup_pincode")} hint={pin.length < 6 ? undefined : area ? `${area.name}, Pune` : "Outside pickd's delivery area"} />
      </fieldset>

      <fieldset>
        <legend>Contact</legend>
        <div className="grid2">
          <Field name="contact_name" label="Your name" autoComplete="name" required maxLength={120} defaultValue={user?.fullName ?? ""} error={err("contact_name")} />
          <Field name="contact_phone" label="Mobile number" type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={14} required error={err("contact_phone")} />
        </div>
        <p className="hint">We&apos;ll email {user?.primaryEmailAddress?.emailAddress ?? "you"} about your application.</p>
      </fieldset>

      <fieldset>
        <legend>Documents</legend>
        <div className="field">
          <label htmlFor="b-gst_doc">GST certificate</label>
          <input id="b-gst_doc" name="gst_doc" type="file" accept="application/pdf,image/jpeg,image/png" required aria-invalid={!!err("gst_doc") || undefined} aria-describedby="b-gst_doc-hint" />
          <p className={err("gst_doc") ? "field-error" : "hint"} id="b-gst_doc-hint">{err("gst_doc") ?? "PDF, JPG or PNG, under 2 MB. Only pickd staff can see it."}</p>
        </div>
        <div className="field">
          <label htmlFor="b-trademark_doc">Trademark certificate {optional}</label>
          <input id="b-trademark_doc" name="trademark_doc" type="file" accept="application/pdf,image/jpeg,image/png" aria-invalid={!!err("trademark_doc") || undefined} />
          {err("trademark_doc") && <p className="field-error">{err("trademark_doc")}</p>}
        </div>
      </fieldset>

      <label className="brand-confirm">
        <input type="checkbox" name="authorised" value="yes" required aria-invalid={!!err("authorised") || undefined} />
        <span>I own this business or am authorised to act for it, and the details above are true.</span>
      </label>
      {err("authorised") && <p className="field-error">{err("authorised")}</p>}
      <p className="field-error" role="alert">{serverError}</p>
      <button className="btn" type="submit" disabled={busy}>{busy ? "Sending…" : "Send application"}</button>
      <p className="hint">Bank details for payouts are asked for later, once you&apos;re approved and payouts start.</p>
    </form>
  );
}
