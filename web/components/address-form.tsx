"use client";
import { useUser } from "@clerk/nextjs";
import { useRef, useState } from "react";
import { addAddress } from "@/app/actions";
import { LABELS, addressProblems, cleanAddress, type AddressField, type AddressInput } from "@/lib/address";
import { HUB, etaFor } from "@/lib/shop";
import type { Address } from "@/lib/types";
import { useShop } from "./shop-provider";

type FieldProps = React.InputHTMLAttributes<HTMLInputElement> & { name: AddressField; label: React.ReactNode; invalid: AddressField[]; children?: React.ReactNode };
function Field({ name, label, invalid, children, ...input }: FieldProps) {
  return <div className="field"><label htmlFor={`a-${name}`}>{label}</label><input id={`a-${name}`} name={name} aria-invalid={invalid.includes(name) || undefined} {...input} />{children}</div>;
}

export function AddressForm({ onAdded, onCancel }: { onAdded: (a: Address) => void; onCancel?: () => void }) {
  const { user } = useUser();
  const { findArea, setPin, showToast } = useShop();
  const [problems, setProblems] = useState<[AddressField, string][]>([]);
  const [serverError, setServerError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pin, setPinText] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const area = findArea(pin);
  const phone = (user?.primaryPhoneNumber?.phoneNumber ?? "").replace(/\D/g, "").slice(-10);
  const invalid = problems.map((p) => p[0]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const a = cleanAddress(Object.fromEntries(new FormData(form.current!)) as AddressInput);
    const bad = addressProblems(a, (p) => !!findArea(p));
    setProblems(bad); setServerError("");
    if (bad.length) { form.current!.querySelector<HTMLElement>(`#a-${bad[0][0]}`)?.focus(); return; }
    setBusy(true);
    const res = await addAddress(a).catch(() => ({ ok: false as const, error: "Couldn't save your address. Check your connection and try again." }));
    setBusy(false);
    if (!res.ok) return setServerError(res.error);
    setPin(a.pin); showToast("Address saved"); onAdded(res.address);
  };
  return (
    <form ref={form} noValidate className="co-step" onSubmit={save}>
      <Field name="name" label="Full name" invalid={invalid} autoComplete="name" defaultValue={user?.fullName ?? ""} required />
      <Field name="phone" label="Mobile number" invalid={invalid} type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={10} defaultValue={phone} required />
      <Field name="line1" label="Flat, house no., building" invalid={invalid} autoComplete="address-line1" required />
      <Field name="line2" label="Area, street, sector" invalid={invalid} autoComplete="address-line2" required />
      <Field name="landmark" label={<>Landmark <span className="hint">(optional)</span></>} invalid={invalid} />
      <div className="grid2">
        <Field name="pin" label="Pincode" invalid={invalid} inputMode="numeric" autoComplete="postal-code" maxLength={6} aria-describedby="pinHint" value={pin} onChange={(e) => setPinText(e.target.value.replace(/\D/g, ""))} required>
          <p className="hint" id="pinHint" aria-live="polite">{pin.length < 6 ? `We deliver within ${HUB.radiusKm} km of ${HUB.name}, Pune` : area ? `${area.name}, Pune · delivery in about ${etaFor(20, area)} min` : "Outside our delivery area"}</p>
        </Field>
        <div className="field"><label htmlFor="a-city">City</label><input id="a-city" value="Pune" readOnly /></div>
      </div>
      <fieldset className="field plain"><legend>Save as</legend>
        <div className="chips">{LABELS.map((l, i) => <label key={l} className="chip"><input type="radio" name="label" value={l} defaultChecked={!i} /><span>{l}</span></label>)}</div>
      </fieldset>
      <p className="field-error" role="alert">{serverError || (problems.length ? problems.map((p) => p[1]).join(". ") + "." : "")}</p>
      <button className="btn" type="submit" disabled={busy}>{busy ? "Saving…" : "Save & deliver here"}</button>
      {onCancel && <button type="button" className="text-link" onClick={onCancel}>Cancel</button>}
    </form>
  );
}
