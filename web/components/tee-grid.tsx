"use client";
import { useState } from "react";
import { inTab } from "@/lib/shop";
import type { Tab } from "@/lib/types";
import { ProductCard } from "./product-card";
import { useShop } from "./shop-provider";

const PREVIEW = 12; // divisible by 6/4/3/2 columns, so no orphan row
const TABS: { tab: Tab; label: string; spoken: string }[] = [
  { tab: "all", label: "All", spoken: "Celestial" }, { tab: "back", label: "Back Print", spoken: "back print" },
  { tab: "front", label: "Front Print", spoken: "front print" }, { tab: "black", label: "Black", spoken: "black" },
  { tab: "white", label: "White", spoken: "white" },
];

export function TeeGrid() {
  const { products, tab, setTab } = useShop();
  const [expanded, setExpanded] = useState(false);
  const list = products.filter((p) => inTab(p, tab));
  const shown = expanded || tab !== "all" ? list : list.slice(0, PREVIEW);
  return (
    <section className="section" id="tees">
      {/* Landing spots for links such as /#tees-back */}
      {TABS.slice(1).map((t) => <span key={t.tab} id={`tees-${t.tab}`} className="tee-anchor" />)}
      <div className="wrap trend-head">
        <span className="eyebrow">From cosmos to your closet</span>
        <h2 className="split-title"><span>Celestial</span> <b>Store</b></h2>
        <div className="tabs" role="group" aria-label="Filter tees">
          {TABS.map((t) => <button key={t.tab} aria-pressed={t.tab === tab} onClick={() => setTab(t.tab)}>{t.label}</button>)}
        </div>
      </div>
      <div className="grid" id="teeGrid">{shown.map((p, i) => <ProductCard key={p.slug} product={p} index={i} />)}</div>
      <p className="sr-only" aria-live="polite">Showing {shown.length} {TABS.find((t) => t.tab === tab)!.spoken} tees</p>
      <div className="wrap center">
        <button className="btn btn-outline" id="teeMore" aria-controls="teeGrid" aria-expanded={expanded} hidden={tab !== "all" || list.length <= PREVIEW} onClick={() => setExpanded(!expanded)}>
          {expanded ? "Show fewer" : `Show all ${products.length} designs`}
        </button>
      </div>
    </section>
  );
}
