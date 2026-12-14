"use client";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Product } from "@/lib/types";
import { Icon } from "./icon";
import { PriceRow } from "./product-card";
import { useShop } from "./shop-provider";
import { SizeHint } from "./size-finder";
import { SizePicker } from "./size-picker";

/** Side panel: asks for a size first, then confirms what was added. */
export function BagSheet() {
  const { sheet } = useShop();
  return sheet && <Panel key={sheet.product.slug} product={sheet.product} size={sheet.size} />;
}

function Panel({ product, size }: { product: Product; size: string | null }) {
  const { live, setSheet, addToBag, bagCount, minutes } = useShop();
  const p = live(product);
  const [pick, setPick] = useState<string | null>(null);
  const [error, setError] = useState("");
  const panel = useRef<HTMLElement>(null), title = useRef<HTMLHeadingElement>(null);
  const close = useCallback(() => setSheet(null), [setSheet]);
  const firstSize = () => panel.current?.querySelector<HTMLElement>(".size:not([disabled])");

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.body.style.overflow = "hidden";
    (panel.current?.querySelector<HTMLElement>(".size:not([disabled]), .sheet-actions .btn") ?? title.current)?.focus();
    addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      removeEventListener("keydown", onKey);
      opener?.focus?.({ preventScroll: true });
    };
  }, [close]);

  const trapTab = (e: React.KeyboardEvent) => {
    if (e.key !== "Tab") return;
    const f = [...panel.current!.querySelectorAll<HTMLElement>("a[href], button:not([disabled])")];
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  const add = () => {
    const chosen = p.sizes.find((s) => s.size === pick);
    if (!chosen) { setError("Please select a size"); firstSize()?.focus(); return; }
    if (!chosen.stock) { setError("That size just sold out. Choose another one."); return; }
    addToBag(chosen.sku);
    setSheet({ product: p, size: chosen.size });
    title.current?.focus();
  };

  return (
    <>
      <div className="sheet-scrim" onClick={close} />
      <aside ref={panel} className="sheet" role="dialog" aria-modal="true" aria-labelledby="sheetTitle" onKeyDown={trapTab}>
        <div className="sheet-head">
          <h2 id="sheetTitle" ref={title} tabIndex={-1}>{size ? <><Icon name="check" />Added to bag</> : "Select size"}</h2>
          <button className="icon-btn" aria-label="Close" onClick={close}><Icon name="close" /></button>
        </div>
        <div className="sheet-item">
          <Image src={p.views[0].src} alt="" width={900} height={1200} sizes="110px" />
          <div>
            <p className="sheet-name">{p.name}</p>
            <PriceRow product={p} />
            {size && <p className="sheet-meta">Size: {size} · Qty: 1</p>}
            <p className="sheet-meta"><Icon name="bolt" />Arrives in {minutes(p.baseMinutes)} min</p>
          </div>
        </div>
        {size ? (
          <div className="sheet-actions">
            <Link className="btn" href="/bag" onClick={close}>View bag ({bagCount})</Link>
            <button className="btn btn-outline" onClick={close}>Continue shopping</button>
          </div>
        ) : (
          <>
            <SizePicker product={p} picked={pick} onPick={(s) => { setPick(s); setError(""); }} legend="Size" />
            <SizeHint product={p} picked={pick} onPick={(s) => { setPick(s); setError(""); }} />
            <p className="field-error" role="alert">{error}</p>
            <div className="sheet-actions">
              <button className="btn" onClick={add}>Add to bag</button>
              <Link className="text-link" href={`/product/${p.slug}`} onClick={close}>View full details</Link>
            </div>
          </>
        )}
      </aside>
    </>
  );
}
