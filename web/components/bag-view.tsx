"use client";
import Image from "next/image";
import Link from "next/link";
import { useRef, useState } from "react";
import { findCoupon } from "@/app/actions";
import { MAX_QTY, inr, offPct } from "@/lib/shop";
import type { BagItem } from "@/lib/use-bag";
import { useTotals } from "@/lib/use-totals";
import { Icon } from "./icon";
import { PriceRows } from "./price-rows";
import { ProductCard } from "./product-card";
import { useShop } from "./shop-provider";
import { TeeLink } from "./tee-link";

export function BagView() {
  const { products, items, wishes } = useShop();
  const wished = wishes.flatMap((s) => products.find((p) => p.slug === s) ?? []);
  const also = products.filter((p) => !items.some((i) => i.product.slug === p.slug)).slice(0, 4);
  return (
    <>
      <main id="main" className="wrap" tabIndex={-1}><Bag wished={wished.length} /></main>
      {!!wished.length && (
        <section className="section" id="wishlist" aria-labelledby="wlTitle">
          <div className="wrap trend-head"><h2 className="split-title" id="wlTitle"><span>Your</span> <b>Wishlist</b></h2></div>
          <div className="grid">{wished.map((p, i) => <ProductCard key={p.slug} product={p} index={i} />)}</div>
        </section>
      )}
      <section className="section" aria-labelledby="alsoTitle">
        <div className="wrap trend-head"><h2 className="split-title" id="alsoTitle"><span>You may</span> <b>also like</b></h2></div>
        <div className="grid">{also.map((p, i) => <ProductCard key={p.slug} product={p} index={i} />)}</div>
      </section>
    </>
  );
}

function Bag({ wished }: { wished: number }) {
  const { items, bagCount, bagReady, bagFailed, reloadBag, showToast, coupon } = useShop();
  const t = useTotals();
  if (bagFailed) return (
    <div className="empty"><Icon name="bag" /><h1>Your bag didn&apos;t load</h1><p>Check your connection and try again. Nothing has been lost.</p><div className="btns"><button className="btn" onClick={reloadBag}>Try again</button></div></div>
  );
  if (!bagReady) return <div className="empty" aria-busy="true"><Icon name="bag" /><h1>Loading your bag…</h1></div>;
  if (!items.length) return (
    <>
      <div className="bag-head"><h1 className="page-title">Bag</h1></div>
      <div className="empty">
        <Icon name="bag" /><h2>Your bag is empty</h2><p>Fresh drops are a tap away — and at your door in under an hour.</p>
        <div className="btns"><TeeLink tab="all" className="btn">Start shopping</TeeLink>{!!wished && <a className="btn btn-outline" href="#wishlist">Add from wishlist</a>}</div>
      </div>
    </>
  );
  const problem = items.some((i) => i.qty > i.stock);
  return (
    <>
      <div className="bag-head">
        <h1 className="page-title">Bag <small>({bagCount} {bagCount === 1 ? "item" : "items"})</small></h1>
        <p className="line-meta"><Icon name="bolt" />Everything arrives together in about {t.eta} min</p>
      </div>
      <div className="bag">
        <ul>{items.map((i) => <Line key={i.sku} item={i} />)}</ul>
        <aside className="summary" aria-label="Order summary">
          <Coupons />
          <div className="box">
            <h2>Order summary</h2>
            <PriceRows t={t} code={coupon?.code} totalLabel="Total" />
            {t.saved > 0 && <p className="save-note">You&apos;re saving {inr(t.saved)} on this order</p>}
          </div>
          {t.toFreeDelivery > 0 && <p className="free-note">Add {inr(t.toFreeDelivery)} more for free delivery.</p>}
          {problem
            ? <button className="btn" onClick={() => showToast("Update the sold-out items in your bag first")}>Select address to continue</button>
            : <Link className="btn" href="/checkout">Select address to continue</Link>}
          <div className="trust"><span><Icon name="lock" />Secure payments</span><span><Icon name="return" />Try at your door</span></div>
        </aside>
      </div>
    </>
  );
}

function Line({ item: { product: p, sku, size, stock, qty } }: { item: BagItem }) {
  const { minutes, setQty, changeSize, setWish, showToast } = useShop();
  const url = `/product/${p.slug}`;
  // The row disappears, so move keyboard focus somewhere sensible
  const leave = (e: React.MouseEvent, text: string) => { e.currentTarget.closest("main")?.focus({ preventScroll: true }); setQty(sku, 0); showToast(text); };
  return (
    <li className="line">
      <Link href={url} tabIndex={-1} aria-hidden="true"><Image src={p.views[0].src} alt="" width={900} height={1200} sizes="120px" /></Link>
      <div>
        <h2 className="line-name"><Link href={url}>{p.name}</Link></h2>
        <div className="price-row"><b>{inr(p.price * qty)}</b><s>{inr(p.mrp * qty)}</s><span className="off">{offPct(p)}% off</span></div>
        <div className="line-opts">
          <label>Size
            <select className="select" aria-label={`Size for ${p.name}`} value={sku} onChange={(e) => { changeSize(sku, e.target.value); showToast("Size changed"); }}>
              {p.sizes.map((s) => <option key={s.sku} value={s.sku} disabled={!s.stock && s.size !== size}>{s.size}{s.stock ? "" : " (sold out)"}</option>)}
            </select>
          </label>
          <div className="qty" role="group" aria-label={`Quantity for ${p.name}`}>
            <button aria-label="Decrease quantity" disabled={qty <= 1} onClick={() => setQty(sku, qty - 1)}><Icon name="minus" /></button>
            <output aria-live="polite" aria-label="Quantity">{qty}</output>
            <button aria-label="Increase quantity" disabled={qty >= Math.min(MAX_QTY, stock)} onClick={() => setQty(sku, qty + 1)}><Icon name="plus" /></button>
          </div>
        </div>
        {qty > stock
          ? <p className="field-error" role="alert">{stock ? `Only ${stock} left in this size. Reduce the quantity to continue.` : "This size is sold out. Choose another size or remove it."}</p>
          : <p className="line-meta"><Icon name="bolt" />Arrives in {minutes(p.baseMinutes)} min</p>}
        <div className="line-actions">
          <button onClick={(e) => { setWish(p.slug, true); leave(e, "Moved to wishlist"); }}>Move to wishlist</button>
          <button onClick={(e) => leave(e, "Removed from bag")}>Remove</button>
        </div>
      </div>
    </li>
  );
}

function Coupons() {
  const { coupons, coupon, setCoupon, showToast } = useShop();
  const t = useTotals();
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const applied = !!coupon && !t.couponShort;

  const apply = async (code: string) => {
    setBusy(true);
    const res = await findCoupon(code).catch(() => ({ ok: false as const, error: "Couldn't check that code. Try again." }));
    setBusy(false);
    if (!res.ok) { setError(res.error); input.current?.focus(); return; }
    const short = res.coupon.minSubtotal - t.subtotal;
    if (short > 0) { setError(`Add ${inr(short)} more to use ${res.coupon.code}`); input.current?.focus(); return; }
    setError(""); setTyped(""); setCoupon(res.coupon); showToast(`${res.coupon.code} applied`);
  };
  return (
    <div className="box">
      <h2>Coupons</h2>
      {applied ? (
        <div className="applied"><span><b>{coupon.code}</b> applied — you save {inr(t.coupon)}</span><button className="text-link" onClick={() => { setCoupon(null); showToast("Coupon removed"); }}>Remove</button></div>
      ) : (
        <form className="coupon-form" noValidate onSubmit={(e) => { e.preventDefault(); apply(typed); }}>
          <label htmlFor="couponIn" className="sr-only">Coupon code</label>
          <input ref={input} id="couponIn" placeholder="Enter coupon code" autoComplete="off" aria-describedby="couponMsg" value={typed} onChange={(e) => setTyped(e.target.value)} />
          <button className="btn btn-outline" type="submit" disabled={busy}>Apply</button>
        </form>
      )}
      <p className="field-error" id="couponMsg" role="alert">{error || (coupon && t.couponShort ? `Add ${inr(t.couponShort)} more to use ${coupon.code}` : "")}</p>
      <div className="coupon-list">
        {coupons.filter((c) => !applied || c.code !== coupon.code).map((c) => (
          <div key={c.code} className="coupon"><div><code>{c.code}</code><p>{c.description}</p></div><button aria-label={`Apply ${c.code}`} disabled={busy} onClick={() => apply(c.code)}>Apply</button></div>
        ))}
      </div>
    </div>
  );
}
