"use client";
import { useRef, useState } from "react";
import { FITS, LIMITS, adviseSize, fromInches, isBodySize, toInches, type BodySize, type FitChoice, type Unit } from "@/lib/sizing";
import type { Product } from "@/lib/types";
import { useLocal } from "@/lib/use-local";
import { Modal } from "./modal";

/** Measurements stay in this browser. They are never sent to pickd. */
function useBodySize() {
  const [saved, save] = useLocal<BodySize | null>("pickd-body", null);
  return [isBodySize(saved) ? saved : null, save] as const;
}

type HintProps = { product: Product; picked: string | null; onPick: (size: string) => void; onEdit?: () => void };
/** The shopper's size for this tee, once they have filled in the form */
export function SizeHint({ product, picked, onPick, onEdit }: HintProps) {
  const [body] = useBodySize();
  const advice = body && adviseSize(body, product.sizes.map((s) => s.size));
  if (!advice) return onEdit ? <button type="button" className="text-link" onClick={onEdit}>Find my size</button> : null;
  const { size, between, note } = advice;
  const stock = product.sizes.find((s) => s.size === size)?.stock;
  return (
    <div className="size-hint">
      <p><b>Your size: {size}</b>{!stock && " (sold out)"}<span>{note}{between && ` You're close to ${between} too.`}</span></p>
      {!!stock && picked !== size && <button type="button" className="text-link" onClick={() => onPick(size)}>Select {size}</button>}
      {onEdit && <button type="button" className="text-link" onClick={onEdit}>Edit</button>}
    </div>
  );
}

const asText = (n: number | null | undefined, unit: Unit) => (n ? String(fromInches(n, unit)) : "");
type Part = "chest" | "waist";

export function SizeFinder({ onClose }: { onClose: () => void }) {
  const [body, save] = useBodySize();
  const [unit, setUnit] = useState<Unit>(body?.unit ?? "in");
  const [fit, setFit] = useState<FitChoice>(body?.fit ?? "oversized");
  const [text, setText] = useState({ chest: asText(body?.chest, unit), waist: asText(body?.waist, unit) });
  const [bad, setBad] = useState<Part | null>(null);
  const form = useRef<HTMLFormElement>(null);

  const number = (part: Part) => Number(text[part].replace(",", "."));
  const switchTo = (next: Unit) => {
    const convert = (part: Part) => (number(part) ? asText(toInches(number(part), unit), next) : text[part]);
    setText({ chest: convert("chest"), waist: convert("waist") }); setUnit(next); setBad(null);
  };
  const range = (part: Part) => LIMITS[part].map((n) => Math.round(fromInches(n, unit))).join(" and ");
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const waist = text.waist.trim() ? toInches(number("waist"), unit) : null;
    const next = { chest: toInches(number("chest"), unit), waist, fit, unit };
    const part = !isBodySize({ ...next, waist: null }) ? "chest" : !isBodySize(next) ? "waist" : null;
    if (part) {
      setBad(part); form.current?.querySelector<HTMLElement>(`#b-${part}`)?.focus();
      return;
    }
    save(next); onClose();
  };
  const field = (part: Part, label: React.ReactNode, hint: string) => (
    <div className="field">
      <label htmlFor={`b-${part}`}>{label}</label>
      <input id={`b-${part}`} inputMode="decimal" autoComplete="off" maxLength={6} value={text[part]} aria-invalid={bad === part || undefined} aria-describedby={`b-${part}-hint`}
        onChange={(e) => { setText((t) => ({ ...t, [part]: e.target.value })); setBad(null); }} />
      <p className="hint" id={`b-${part}-hint`}>{hint}</p>
    </div>
  );
  return (
    <Modal title="Find my size" onClose={onClose}>
      <form ref={form} noValidate className="size-form" onSubmit={submit}>
        <fieldset className="field plain"><legend>Measure in</legend>
          <div className="chips">{(["in", "cm"] as const).map((u) => <label key={u} className="chip"><input type="radio" name="unit" checked={unit === u} onChange={() => switchTo(u)} /><span>{u === "in" ? "Inches" : "Centimetres"}</span></label>)}</div>
        </fieldset>
        {field("chest", `Chest (${unit})`, "Around the fullest part, under your arms, with the tape level.")}
        {field("waist", <>Belly ({unit}) <span className="hint">(optional)</span></>, "Around the widest part. Only matters if it's wider than your chest.")}
        <fieldset className="field plain"><legend>How do you like it?</legend>
          <div className="chips">{(Object.keys(FITS) as FitChoice[]).map((f) => <label key={f} className="chip"><input type="radio" name="fit" checked={fit === f} onChange={() => setFit(f)} /><span>{FITS[f].label}</span></label>)}</div>
        </fieldset>
        <p className="field-error" role="alert">{bad && `Enter your ${bad === "waist" ? "belly" : "chest"} measurement, between ${range(bad)} ${unit}.`}</p>
        <button className="btn" type="submit">Show my size</button>
        <p className="hint">Saved only on this device. It&apos;s a guide: you can still try it on at your door.</p>
        {body && <button type="button" className="text-link" onClick={() => { save(null); onClose(); }}>Delete my measurements</button>}
      </form>
    </Modal>
  );
}
