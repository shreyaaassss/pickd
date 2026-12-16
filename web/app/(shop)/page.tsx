import Image from "next/image";
import { Hero } from "@/components/hero";
import { Icon } from "@/components/icon";
import { ProductCard } from "@/components/product-card";
import { TeeGrid } from "@/components/tee-grid";
import { TeeLink } from "@/components/tee-link";
import { getCatalogue } from "@/lib/catalogue";
import { getRanking } from "@/lib/ranking";
import { offPct, trending } from "@/lib/shop";
import type { Tab } from "@/lib/types";

const STYLES: { tab: Tab; img: string; label: string }[] = [
  { tab: "back", img: "tee-horses", label: "Back Print" }, { tab: "front", img: "tee-the-eyes", label: "Front Print" },
  { tab: "black", img: "tee-forged-by-fate", label: "Black Tees" }, { tab: "white", img: "tee-gods-creation", label: "White Tees" },
];
const EDITS: { tab: Tab; img: string; tag: string; title: string }[] = [
  { tab: "back", img: "tee-athena", tag: "Statement backs", title: "The Back-Print Edit" },
  { tab: "black", img: "tee-chamomile", tag: "Head to toe", title: "All Black" },
  { tab: "white", img: "tee-death-game-front", tag: "Easy everyday", title: "Clean Whites" },
];
const PROMISES = [
  ["bolt", "60-min delivery", "Across serviceable pincodes"], ["return", "Doorstep try-on", "Keep what fits, return the rest"],
  ["lock", "Secure payments", "UPI, cards & COD"], ["headset", "24/7 support", "We're here to help"],
];

export default async function Home() {
  const [{ products }, rank] = await Promise.all([getCatalogue(), getRanking()]);
  return (
    <main id="main">
      <Hero />
      <section className="section wrap">
        <h2 className="split-title"><span>Shop by</span> <b>Style</b></h2>
        <div className="cats cats-photo">
          {STYLES.map((s) => (
            <TeeLink key={s.tab} tab={s.tab} className="cat"><Image src={`/img/${s.img}.jpg`} alt="" width={900} height={1200} sizes="(max-width: 860px) 50vw, 25vw" /><span>{s.label}</span></TeeLink>
          ))}
        </div>
      </section>
      <TeeLink tab="all" className="promo-band">
        <span className="promo-left">{products.length} designs<br />one label<br />Celestial</span>
        <Image src="/img/tee-sunflower-quote.jpg" alt="" width={900} height={1200} sizes="400px" />
        <span className="promo-right"><b>Up to<br />{Math.max(...products.map(offPct))}% off</b><span className="promo-cta">Shop Celestial <Icon name="arrow" /></span></span>
      </TeeLink>
      <section className="edits" aria-label="Edits">
        {EDITS.map((e) => (
          <TeeLink key={e.tab} tab={e.tab} className="edit">
            <Image src={`/img/${e.img}.jpg`} alt="" width={900} height={1200} sizes="(max-width: 860px) 100vw, 33vw" />
            <span className="edit-copy"><span className="edit-tag">{e.tag}</span><span className="edit-title">{e.title}</span></span>
          </TeeLink>
        ))}
      </section>
      {/* Only once views, sales or reviews set some tees apart; until then it would repeat the grid below */}
      {new Set(rank.values()).size > 1 && <section className="section" aria-labelledby="trendTitle">
        <div className="wrap trend-head">
          <span className="eyebrow">Popular right now</span>
          <h2 className="split-title" id="trendTitle"><span>Trending</span> <b>now</b></h2>
        </div>
        <div className="grid">{trending(products, rank).slice(0, 4).map((p, i) => <ProductCard key={p.slug} product={p} index={i} />)}</div>
      </section>}
      <TeeGrid />
      <section className="promise wrap" aria-label="Why pickd">
        {PROMISES.map(([icon, title, text]) => <div key={icon}><Icon name={icon} /><span><b>{title}</b>{text}</span></div>)}
      </section>
    </main>
  );
}
