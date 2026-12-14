"use client";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { inr, offPct } from "@/lib/shop";
import type { Product } from "@/lib/types";
import { Icon } from "./icon";
import { useShop } from "./shop-provider";

const CARD_SIZES = "(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw";

export function PriceRow({ product: p }: { product: Product }) {
  return (
    <div className="price-row">
      <b><span className="sr-only">Price </span>{inr(p.price)}</b>
      <s><span className="sr-only">Original price </span>{inr(p.mrp)}</s>
      <span className="off">{offPct(p)}% off</span>
    </div>
  );
}

export function ProductCard({ product: p, index = 0 }: { product: Product; index?: number }) {
  const { minutes, wishes, toggleWish, setSheet } = useShop();
  const [flipped, setFlipped] = useState(false);
  const url = `/product/${p.slug}`;
  const [lead, other] = p.views;
  const next = flipped ? lead : other;
  return (
    <article className={`product${other ? " has-views" : ""}${flipped ? " flipped" : ""}`} style={{ animationDelay: `${Math.min(index, 10) * 40}ms` }}>
      <div className="product-media">
        <Link href={url} tabIndex={-1} aria-hidden="true">
          {lead && <Image src={lead.src} alt="" width={900} height={1200} sizes={CARD_SIZES} />}
          {other && <Image className="alt-view" src={other.src} alt="" width={900} height={1200} sizes={CARD_SIZES} />}
        </Link>
        {next && other && <button className="flip" aria-pressed={flipped} aria-label={`Show ${next.side} of ${p.name}`} onClick={() => setFlipped(!flipped)}>{next.side === "back" ? "Back" : "Front"}</button>}
        <button className="icon-btn wish" aria-label={`Save ${p.name} to wishlist`} aria-pressed={wishes.includes(p.slug)} onClick={() => toggleWish(p.slug)}><Icon name="heart" /></button>
        <span className="eta-chip"><Icon name="bolt" />{minutes(p.baseMinutes)} min</span>
        <button className="add" aria-label={`Add ${p.name} to bag`} onClick={() => setSheet({ product: p, size: null })}><Icon name="plus" /></button>
      </div>
      <div className="product-body">
        <h3 className="product-name" title={p.name}><Link href={url}>{p.name}</Link></h3>
        <PriceRow product={p} />
      </div>
    </article>
  );
}
