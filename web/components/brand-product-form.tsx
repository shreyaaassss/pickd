"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { saveBrandProduct } from "@/app/brand-actions";
import { MAX_STOCK, SIZES, SOURCES, productProblems, readProductForm, type Source } from "@/lib/brand-products";
import type { Details } from "@/lib/types";

export type Editing = {
  id: number; name: string; colour: string; printSide: string | null; details: Details;
  price: number; mrp: number; source: Source | null; hasLicence: boolean; note: string | null;
  photos: { side: string; src: string }[]; sizes: { size: string; stock: number }[];
};

const SIDES = [
  { side: "front", label: "Front photo", hint: "Required. The tee laid flat or worn, from the front." },
  { side: "back", label: "Back photo", hint: "Optional. Needed if the print is on the back." },
  { side: "detail", label: "Close-up", hint: "Optional. The print or the fabric up close." },
] as const;

/** Shrinks a photo to at most 1600 px on its long side and under 1 MB, so uploads are quick on a phone. */
async function shrink(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.86, 0.75, 0.6]) {
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", quality));
    if (blob && blob.size <= 1024 * 1024) return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  }
  return file;
}

const rupees = (paise: number) => String(paise / 100);
const lines = (l?: string[]) => (l ?? []).join("\n");

export function BrandProductForm({ brandId, product }: { brandId: number; product: Editing | null }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState("");
  const [busy, setBusy] = useState(false);
  const [source, setSource] = useState<Source | "">(product?.source ?? "");
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [removed, setRemoved] = useState<Record<string, boolean>>({});
  const [sizes, setSizes] = useState<Record<string, string | null>>(() =>
    Object.fromEntries(SIZES.map((s) => [s, product ? (product.sizes.find((v) => v.size === s)?.stock.toString() ?? null) : ["S", "M", "L", "XL"].includes(s) ? "" : null])));
  useEffect(() => () => Object.values(chosen).forEach((u) => URL.revokeObjectURL(u)), [chosen]);

  /** Moves to the first field with a problem, in the order they appear on the page. */
  function focusFirst(names: string[]) {
    const els = names.map((n) => form.current!.querySelector<HTMLElement>(`[name="${n}"], [data-field="${n}"]`)).filter((e): e is HTMLElement => !!e);
    els.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))[0]?.focus();
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(e.currentTarget);
    const problems = productProblems(readProductForm((k) => String(data.get(k) ?? "")));
    if (!product?.photos.some((p) => p.side === "front") && !chosen.front) problems.unshift(["photo_front", "Add a front photo"]);
    if (source === "licensed" && !product?.hasLicence && !(data.get("licence_doc") as File | null)?.size) problems.push(["licence_doc", "Upload the licence"]);
    if (problems.length) {
      setErrors(Object.fromEntries(problems));
      focusFirst(problems.map((p) => p[0]));
      return;
    }
    setErrors({}); setServerError(""); setBusy(true);
    for (const { side } of SIDES) {
      const f = data.get(`photo_${side}`);
      if (f instanceof File && f.size) data.set(`photo_${side}`, await shrink(f));
    }
    const res = await saveBrandProduct(data).catch(() => ({ ok: false as const, error: "Couldn't save. Check your connection and try again.", field: undefined }));
    setBusy(false);
    if (res.ok) return router.push(`/brand?brand=${brandId}&saved=${res.live ? "live" : "review"}`);
    if (res.field) { setErrors({ [res.field]: res.error }); focusFirst([res.field]); }
    else setServerError(res.error);
  }

  const err = (n: string) => errors[n] || undefined;
  const note = (name: string, hint?: string) =>
    err(name) ? <p className="field-error" id={`p-${name}-hint`}>{err(name)}</p> : hint ? <p className="hint" id={`p-${name}-hint`}>{hint}</p> : null;
  const field = (name: string) => ({ id: `p-${name}`, name, "aria-invalid": !!err(name) || undefined, "aria-describedby": `p-${name}-hint` });

  return (
    <form ref={form} className="brand-form" noValidate onSubmit={submit}>
      <input type="hidden" name="brand_id" value={brandId} />
      {product && <input type="hidden" name="product_id" value={product.id} />}

      <fieldset>
        <legend>The product</legend>
        <div className="field"><label htmlFor="p-name">Name</label><input {...field("name")} maxLength={60} defaultValue={product?.name} placeholder="Moon Phase Oversized Tee" />{note("name")}</div>
        <div className="grid2">
          <div className="field"><label htmlFor="p-colour">Colour</label><input {...field("colour")} maxLength={30} defaultValue={product?.colour} placeholder="Black" />{note("colour")}</div>
          <div className="field"><label htmlFor="p-print_side">Print</label>
            <select {...field("print_side")} defaultValue={product?.printSide ?? "front"}>
              <option value="front">On the front</option><option value="back">On the back</option><option value="">Plain or all over</option>
            </select></div>
        </div>
        <div className="grid2">
          <div className="field"><label htmlFor="p-price">Price (₹)</label><input {...field("price")} inputMode="decimal" defaultValue={product ? rupees(product.price) : ""} placeholder="999" />{note("price")}</div>
          <div className="field"><label htmlFor="p-mrp">MRP (₹) <span className="hint">(optional)</span></label><input {...field("mrp")} inputMode="decimal" defaultValue={product && product.mrp !== product.price ? rupees(product.mrp) : ""} />{note("mrp", "If higher, the price shows as a discount")}</div>
        </div>
        <div className="field"><label htmlFor="p-intro">Description</label><textarea {...field("intro")} rows={3} maxLength={600} defaultValue={product?.details.intro} />{note("intro", "What it is, the fabric and the fit, in a sentence or two")}</div>
        <div className="grid2">
          <div className="field"><label htmlFor="p-spec">Details <span className="hint">(optional)</span></label><textarea {...field("spec")} rows={4} defaultValue={lines(product?.details.spec)} placeholder={"100% cotton, 240 GSM\nScreen printed"} />{note("spec", "One per line")}</div>
          <div className="field"><label htmlFor="p-care">Care <span className="hint">(optional)</span></label><textarea {...field("care")} rows={4} defaultValue={lines(product?.details.care)} placeholder={"Machine wash cold, inside out\nDon't iron the print"} />{note("care", "One per line")}</div>
        </div>
      </fieldset>

      <fieldset>
        <legend>Sizes and stock</legend>
        <div className="brand-sizes" data-field="sizes" tabIndex={-1} aria-describedby="p-sizes-hint">
          {SIZES.map((s) => {
            const on = sizes[s] !== null;
            return (
              <div key={s} className={`brand-size${on ? " is-on" : ""}`}>
                <label className="chip"><input type="checkbox" name={`size_${s}`} checked={on} onChange={() => setSizes({ ...sizes, [s]: on ? null : "" })} /><span>{s}</span></label>
                {on && <input type="number" name={`stock_${s}`} inputMode="numeric" min={0} max={MAX_STOCK} placeholder="Stock" aria-label={`Stock for size ${s}`} value={sizes[s] ?? ""} onChange={(e) => setSizes({ ...sizes, [s]: e.target.value })} />}
              </div>
            );
          })}
        </div>
        {note("sizes", "Tick the sizes you sell and how many you have of each. Leave stock empty for 0.")}
      </fieldset>

      <fieldset>
        <legend>Photos</legend>
        <div className="brand-photos">
          {SIDES.map(({ side, label, hint }) => {
            const current = product?.photos.find((p) => p.side === side);
            const preview = chosen[side] ?? (current && !removed[side] ? current.src : null);
            return (
              <div key={side} className="field brand-photo">
                <label htmlFor={`p-photo_${side}`}>{label}</label>
                <div className="brand-photo-box">
                  {/* eslint-disable-next-line @next/next/no-img-element -- previews of files not yet uploaded */}
                  {preview ? <img src={preview} alt="" /> : <span>No photo</span>}
                </div>
                <input {...field(`photo_${side}`)} type="file" accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => { const f = e.target.files?.[0]; setErrors((x) => ({ ...x, [`photo_${side}`]: "" })); setChosen((c) => { const n = { ...c }; if (f) n[side] = URL.createObjectURL(f); else delete n[side]; return n; }); }} />
                {current && side !== "front" && !chosen[side] && (
                  <label className="brand-remove"><input type="checkbox" name={`remove_${side}`} value="yes" checked={!!removed[side]} onChange={(e) => setRemoved({ ...removed, [side]: e.target.checked })} /> Remove this photo</label>
                )}
                {note(`photo_${side}`, hint)}
              </div>
            );
          })}
        </div>
      </fieldset>

      <fieldset>
        <legend>Rights to the design</legend>
        <div className="brand-sources" data-field="design_source" tabIndex={-1} role="radiogroup" aria-label="Where the design came from" aria-describedby="p-design_source-hint">
          {(Object.entries(SOURCES) as [Source, (typeof SOURCES)[Source]][]).map(([key, s]) => (
            <label key={key} className={`brand-source${source === key ? " is-on" : ""}`}>
              <input type="radio" name="design_source" value={key} checked={source === key} onChange={() => setSource(key)} />
              <span><b>{s.label}</b><small>{s.hint}</small></span>
            </label>
          ))}
        </div>
        {note("design_source")}
        {source === "licensed" && (
          <div className="field">
            <label htmlFor="p-licence_doc">Licence {product?.hasLicence && <span className="hint">(we have one; upload only to replace it)</span>}</label>
            <input {...field("licence_doc")} type="file" accept="application/pdf,image/jpeg,image/png" />
            {note("licence_doc", "PDF, JPG or PNG, under 2 MB. Only pickd staff can see it.")}
          </div>
        )}
        <label className="brand-confirm">
          <input type="checkbox" name="rights" value="yes" aria-invalid={!!err("rights") || undefined} />
          <span>We own this design or have the rights to sell it on clothing in India. It doesn&apos;t copy anyone else&apos;s artwork, characters, logos or likeness. If that turns out to be wrong, pickd may take it down and we&apos;re responsible for any claim.</span>
        </label>
        {note("rights")}
      </fieldset>

      <p className="field-error" role="alert">{serverError}</p>
      <button className="btn" type="submit" disabled={busy}>{busy ? "Saving…" : product ? "Save and send" : "Add product"}</button>
    </form>
  );
}
