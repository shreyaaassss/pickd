"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { setBrandStock } from "@/app/brand-actions";

type Size = { size: string; stock: number; held: number };

/** Stock per size, editable at any time. "held" is in shoppers' checkouts right now. */
export function BrandStock({ brandId, productId, sizes }: { brandId: number; productId: number; sizes: Size[] }) {
  const router = useRouter();
  const [values, setValues] = useState(() => Object.fromEntries(sizes.map((s) => [s.size, String(s.stock)])));
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState("");
  const changed = sizes.some((s) => values[s.size] !== String(s.stock));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setState("saving"); setError("");
    const stock = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, Number(v)]));
    const res = await setBrandStock(brandId, productId, stock).catch(() => ({ ok: false as const, error: "Couldn't save. Check your connection." }));
    setState(res.ok ? "saved" : "idle");
    if (res.ok) router.refresh(); else setError(res.error);
  }

  return (
    <form className="brand-stock" onSubmit={save} aria-label="Stock per size">
      {sizes.map((s) => (
        <label key={s.size} className="brand-stock-size">
          <span>{s.size}</span>
          <input type="number" inputMode="numeric" min={0} max={9999} value={values[s.size]} aria-label={`Stock for size ${s.size}`}
            onChange={(e) => { setValues({ ...values, [s.size]: e.target.value }); setState("idle"); }} />
          {s.held > 0 && <small>{s.held} in checkout</small>}
        </label>
      ))}
      <button className="btn btn-outline btn-small" type="submit" disabled={!changed || state === "saving"}>
        {state === "saving" ? "Saving…" : state === "saved" ? "Saved" : "Save stock"}
      </button>
      <p className="field-error" role="alert">{error}</p>
    </form>
  );
}
