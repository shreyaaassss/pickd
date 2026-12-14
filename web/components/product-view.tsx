"use client";
import Image from "next/image";
import { useRef, useState } from "react";
import { etaFor, inr, offPct } from "@/lib/shop";
import { SIZE_CHART } from "@/lib/sizing";
import type { Product } from "@/lib/types";
import { Icon } from "./icon";
import { Modal } from "./modal";
import { PinCheck } from "./pin-check";
import { useShop } from "./shop-provider";
import { SizeFinder, SizeHint } from "./size-finder";
import { SizePicker } from "./size-picker";
import { Stars } from "./stars";

const List = ({ title, items }: { title: string; items?: string[] }) =>
  !!items?.length && <><h3>{title}</h3><ul>{items.map((t) => <li key={t}>{t}</li>)}</ul></>;

export function ProductView({ product, rating }: { product: Product; rating: { average: number; total: number } }) {
  const { live, area, minutes, wishes, toggleWish, addToBag, setSheet, showToast, fees } = useShop();
  const p = live(product);
  const [side, setSide] = useState(p.views[0]?.side);
  const [picked, setPicked] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [guide, setGuide] = useState(false);
  const [finder, setFinder] = useState(false);
  const sizes = useRef<HTMLDivElement>(null);
  const chosen = p.sizes.find((s) => s.size === picked);
  const soldOut = p.sizes.every((s) => !s.stock);

  const add = () => {
    if (!chosen) { setError("Please select a size"); sizes.current?.querySelector<HTMLElement>(".size:not([disabled])")?.focus(); return; }
    if (!chosen.stock) { setError("That size just sold out. Choose another one."); return; }
    addToBag(chosen.sku);
    setSheet({ product: p, size: chosen.size });
  };
  const copyCode = () => (navigator.clipboard ? navigator.clipboard.writeText("PICKD10") : Promise.reject()).then(
    () => showToast("Code PICKD10 copied"), () => showToast("Use code PICKD10 in your bag"));

  return (
    <div className="pdp">
      <div className="pdp-gallery">
        <div className="pdp-media">
          {p.views.map((v, i) => <Image key={v.src} src={v.src} alt={`${p.name}, ${v.side} view, worn by a model`} width={900} height={1200} sizes="(max-width: 860px) 100vw, 50vw" hidden={v.side !== side} loading={i ? "lazy" : "eager"} fetchPriority={i ? undefined : "high"} />)}
        </div>
        <div className="views" role="group" aria-label="Choose view">
          {p.views.map((v) => <button key={v.src} type="button" aria-pressed={v.side === side} aria-label={`${v.side === "front" ? "Front" : "Back"} view`} onClick={() => setSide(v.side)}><Image src={v.src} alt="" width={900} height={1200} sizes="72px" /><span>{v.side}</span></button>)}
        </div>
      </div>
      <div className="pdp-info">
        <div>
          <p className="pdp-eyebrow">{p.brand}</p>
          <h1 className="pdp-title">{p.name}</h1>
          {!!rating.total && <a className="pdp-rating" href="#reviews"><Stars rating={rating.average} />{rating.average.toFixed(1)} ({rating.total})<span className="sr-only"> Go to reviews</span></a>}
          <div className="pdp-price">
            <b><span className="sr-only">Price </span>{inr(p.price)}</b>
            <s><span className="sr-only">MRP </span>{inr(p.mrp)}</s>
            <span className="off">{offPct(p)}% off</span>
          </div>
          <p className="tax-note">MRP inclusive of all taxes</p>
        </div>
        <div className="offer">
          <p><code>PICKD10</code>10% off on orders above ₹1,499</p>
          <button type="button" aria-label="Copy code PICKD10" onClick={copyCode}>Copy</button>
        </div>
        <div ref={sizes}>
          <div className="size-head">
            <h2 id="sizeLabel">{picked ? `Size: ${picked}` : "Select size"}</h2>
            <button type="button" className="text-link" onClick={() => setGuide(true)}>Size guide</button>
          </div>
          <SizePicker product={p} picked={picked} onPick={(s) => { setPicked(s); setError(""); }} labelledBy="sizeLabel" />
          <SizeHint product={p} picked={picked} onPick={(s) => { setPicked(s); setError(""); }} onEdit={() => setFinder(true)} />
          <p className="field-error" role="alert">{error}</p>
        </div>
        <p className="eta-band"><Icon name="bolt" /><span>Delivered in {minutes(p.baseMinutes)} minutes to {area.name}, Pune · Try at your door</span></p>
        <div className="buy-row buy-sticky">
          <button className="btn" onClick={add} disabled={soldOut}>{soldOut ? "Sold out" : "Add to bag"}</button>
          <button className="wish-big" aria-pressed={wishes.includes(p.slug)} aria-label="Save to wishlist" onClick={() => toggleWish(p.slug)}><Icon name="heart" /></button>
        </div>
        <div>
          <details className="acc" open>
            <summary>Delivery</summary>
            <div className="acc-body"><PinCheck live action="Check" success={(a) => `Delivery to ${a.name}, ${a.pin} in about ${etaFor(p.baseMinutes, a)} minutes. Free over ${inr(fees.freeDeliveryMin)}.`} /></div>
          </details>
          <details className="acc">
            <summary>Description &amp; fit</summary>
            <div className="acc-body">
              {p.details.intro && <p>{p.details.intro}</p>}
              <List title="Size & fit" items={p.details.fit} />
              <List title="Specification" items={p.details.spec} />
              <List title="Wash care" items={p.details.care} />
              {chosen && <p className="tax-note">SKU: {chosen.sku}</p>}
            </div>
          </details>
          <details className="acc">
            <summary>Returns</summary>
            <div className="acc-body"><ul>
              <li>Try it on at your door — hand it back to the rider if it doesn&apos;t fit, at no cost.</li>
              <li>After delivery, return or exchange within 7 days.</li>
              <li>Prepaid orders are refunded to the original payment method; cash-on-delivery orders to a UPI ID of your choice.</li>
              <li>Items must be unworn, with tags attached.</li>
            </ul></div>
          </details>
        </div>
      </div>
      {finder && <SizeFinder onClose={() => setFinder(false)} />}
      {guide && (
        <Modal title="Size guide" onClose={() => setGuide(false)}>
          <table className="size-table">
            <thead><tr>{["Size", "Chest", "Length", "Shoulder", "Sleeve opening"].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
            <tbody>{SIZE_CHART.map(([s, ...inches]) => <tr key={s}><th scope="row">{s}</th>{inches.map((n, i) => <td key={i}>{n}</td>)}</tr>)}</tbody>
          </table>
          <p>Measurements of the tee in inches, with the chest measured all the way round. It&apos;s an oversized fit: choose your usual size for a relaxed look, or size down for a closer one.</p>
        </Modal>
      )}
    </div>
  );
}
