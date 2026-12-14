"use client";
import { useId, useState } from "react";
import { notServed } from "@/lib/shop";
import type { Area } from "@/lib/types";
import { useShop } from "./shop-provider";

type Props = { action: string; success: (area: Area) => string; live?: boolean };

/** Pincode box used in the header window and on product pages. Saves the pincode when served. */
export function PinCheck({ action, success, live }: Props) {
  const { pin, setPin, findArea } = useShop();
  const id = useId();
  const [typed, setTyped] = useState<string | null>(null);
  const [refused, setRefused] = useState("");
  const [done, setDone] = useState(false);
  const saved = findArea(pin);
  const ok = !refused && saved && (done || live) ? success(saved) : "";

  const check = (e: React.FormEvent) => {
    e.preventDefault();
    const v = (typed ?? pin).trim();
    if (!/^\d{6}$/.test(v)) return setRefused("Enter a valid 6-digit pincode");
    if (!findArea(v)) return setRefused(notServed(v));
    setRefused(""); setDone(true); setTyped(null); setPin(v);
  };
  return (
    <>
      <form className="pin-form" noValidate onSubmit={check}>
        <label htmlFor={id} className="sr-only">Pincode</label>
        <input id={id} inputMode="numeric" autoComplete="postal-code" maxLength={6} placeholder="Enter pincode" value={typed ?? pin} onChange={(e) => setTyped(e.target.value)} />
        <button type="submit">{action}</button>
      </form>
      <p className={`pin-result ${refused ? "bad" : ok ? "ok" : ""}`.trim()} role="status">{refused || ok}</p>
    </>
  );
}
