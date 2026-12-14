"use client";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { getAddresses, placeOrder } from "@/app/actions";
import { addressLine, fmtPhone, inr, newKey } from "@/lib/shop";
import type { Address, Payment } from "@/lib/types";
import { useLocal } from "@/lib/use-local";
import { useTotals } from "@/lib/use-totals";
import { useAccount } from "./account";
import { AddressForm } from "./address-form";
import { Icon } from "./icon";
import { PriceRows } from "./price-rows";
import { useShop } from "./shop-provider";
import { TeeLink } from "./tee-link";

type Step = "login" | "address" | "payment";
const STEPS: [Step, string][] = [["login", "Sign in"], ["address", "Address"], ["payment", "Payment"]];

/** Step heading that takes focus when the shopper moves between steps, so screen readers follow. */
function Title({ children, focus = true }: { children: string; focus?: boolean }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (focus) { ref.current?.focus({ preventScroll: true }); scrollTo({ top: 0 }); } }, [focus]);
  return <h1 ref={ref} id="stepTitle" tabIndex={-1}>{children}</h1>;
}

export function CheckoutView() {
  const { isLoaded, isSignedIn, user, open, signOut } = useAccount();
  const { items, bagReady, bagFailed, reloadBag } = useShop();
  const [paying, setPaying] = useState(false);
  const [book, setBook] = useState<{ userId: string; list: Address[] } | null>(null);
  const [bookFailed, setBookFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [pickedId, setPickedId] = useLocal<number | null>("pickd-address", null);
  const [payment, setPayment] = useLocal<Payment>("pickd-pay", "upi");
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    let stale = false;
    getAddresses().catch(() => null).then((r) => {
      if (stale) return;
      setBookFailed(!r?.ok);
      if (r?.ok) setBook({ userId, list: r.addresses });
    });
    return () => { stale = true; };
  }, [userId, attempt]);

  // Ask for sign-in once when a signed-out shopper arrives with something in the bag
  const asked = useRef(false);
  const ask = isLoaded && !isSignedIn && items.length > 0;
  useEffect(() => {
    if (!ask || asked.current) return;
    asked.current = true;
    open();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when "ask" turns on
  }, [ask]);

  const addresses = book && book.userId === userId ? book.list : null;
  const address = addresses?.find((a) => a.id === pickedId) ?? addresses?.[0];
  const step: Step = !isSignedIn ? "login" : paying && address ? "payment" : "address";
  const at = STEPS.findIndex(([s]) => s === step);

  if (bagReady && !items.length) return (
    <div className="wrap checkout"><div className="empty" style={{ gridColumn: "1/-1" }}><Icon name="bag" /><h1>Your bag is empty</h1><p>Add something you love, then check out here.</p><div className="btns"><TeeLink tab="all" className="btn">Start shopping</TeeLink></div></div></div>
  );
  const loading = (text: string) => <section className="co-step" aria-busy="true"><Title focus={false}>{text}</Title></section>;
  const failed = bagFailed || (bookFailed && !addresses);

  return (
    <>
      <ol className="steps" aria-label="Checkout progress">
        {STEPS.map(([s, label], i) => <li key={s} className={i < at ? "done" : i === at ? "now" : undefined} aria-current={i === at ? "step" : undefined}><span>{i + 1}</span><b>{label}</b></li>)}
      </ol>
      <div className="wrap checkout">
        <div className="co-step">
          {step !== "login" && user && <div className="done-row"><span><Icon name="check" />Signed in as {user.primaryEmailAddress?.emailAddress ?? user.username ?? "your account"}</span><button onClick={() => { setPaying(false); signOut(); }}>Switch account</button></div>}
          {step === "payment" && address && <div className="done-row"><span><Icon name="check" />Deliver to {address.name}, {address.pin}</span><button onClick={() => setPaying(false)}>Change</button></div>}

          {!isLoaded ? loading("Loading checkout…")
          : step === "login" ? (
            <section className="co-step" aria-labelledby="stepTitle">
              <Title focus={false}>Sign in to check out</Title>
              <p className="lead">Sign in or create a pickd account to place your order. Your bag is saved.</p>
              <button className="btn" type="button" onClick={open}>Sign in or create account</button>
              <p className="hint tax-note">By continuing, you agree to pickd&apos;s Terms &amp; Conditions and Privacy Policy.</p>
            </section>
          ) : failed ? (
            <section className="co-step"><Title>Checkout didn&apos;t load</Title><p className="lead">Check your connection and try again. Your bag is saved.</p><button className="btn" onClick={() => { if (bagFailed) reloadBag(); setAttempt(attempt + 1); }}>Try again</button></section>
          ) : !bagReady || !addresses ? loading("Loading your details…")
          : step === "payment" && address ? <PaymentStep address={address} payment={payment} setPayment={setPayment} onPlaced={() => setPaying(false)} />
          : <AddressStep addresses={addresses} picked={address} onPick={setPickedId} onNext={() => setPaying(true)}
              onAdded={(a) => { setBook({ userId: userId!, list: [a, ...addresses] }); setPickedId(a.id); setPaying(true); }} />}
        </div>
        <Summary payment={step === "payment" ? payment : null} address={step === "login" ? undefined : address} />
      </div>
    </>
  );
}

function AddressStep({ addresses, picked, onPick, onNext, onAdded }: { addresses: Address[]; picked?: Address; onPick: (id: number) => void; onNext: () => void; onAdded: (a: Address) => void }) {
  const { setPin } = useShop();
  const [adding, setAdding] = useState(false);
  if (adding || !addresses.length) return (
    <section className="co-step" aria-labelledby="stepTitle">
      <Title key="add">Add delivery address</Title>
      <AddressForm onAdded={(a) => { setAdding(false); onAdded(a); }} onCancel={addresses.length ? () => setAdding(false) : undefined} />
    </section>
  );
  return (
    <section className="co-step" aria-labelledby="stepTitle">
      <Title key="pick">Select delivery address</Title>
      <fieldset className="addr-list"><legend className="sr-only">Saved addresses</legend>
        {addresses.map((a) => (
          <label key={a.id} className="opt"><input type="radio" name="addr" checked={a.id === picked?.id} onChange={() => onPick(a.id)} />
            <span><b>{a.name}<span className="tag">{a.label}</span></b><p>{addressLine(a)}</p><p>{fmtPhone(a.phone)}</p></span></label>
        ))}
      </fieldset>
      <button type="button" className="btn btn-outline" onClick={() => setAdding(true)}><Icon name="plus" />Add a new address</button>
      <button type="button" className="btn" onClick={() => { if (picked) setPin(picked.pin); onNext(); }}>Deliver here</button>
    </section>
  );
}

function PaymentStep({ address, payment: wanted, setPayment, onPlaced }: { address: Address; payment: Payment; setPayment: (p: Payment) => void; onPlaced: () => void }) {
  const { fees, coupon, bagOrdered, reloadBag } = useShop();
  const payment = wanted === "cod" && !fees.codEnabled ? "upi" : wanted;
  const t = useTotals(payment);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const key = useRef<string>(null); // the same for every retry of this order, so it can only be placed once

  const place = async () => {
    if (busy) return;
    setBusy(true); setError("");
    key.current ??= newKey();
    const res = await placeOrder({ key: key.current, addressId: address.id, payment, coupon: t.coupon ? coupon!.code : null, expectedTotal: t.total })
      .catch(() => ({ ok: false as const, error: "We lost the connection. Tap again: you won't be charged or ordered twice." }));
    setBusy(false);
    if (!res.ok) { setError(res.error); reloadBag(); return; }
    key.current = null;
    router.push(`/orders/${res.orderId}`);
    bagOrdered(); onPlaced();
  };
  const option = (value: Payment, icon: string, title: string, text: string) => (
    <label className="opt"><input type="radio" name="pay" checked={payment === value} onChange={() => setPayment(value)} />
      <span><b><Icon name={icon} className="pay-icon" />{title}</b><p>{text}</p></span></label>
  );
  return (
    <section className="co-step" aria-labelledby="stepTitle">
      <Title>Choose payment</Title>
      <fieldset className="pay-list" disabled={busy}><legend className="sr-only">Payment method</legend>
        {option("upi", "phone", "UPI", "Pay with any UPI app")}
        {option("card", "card", "Credit / debit card", "You'll enter card details on your bank's secure page")}
        {fees.codEnabled && option("cod", "cash", "Cash on delivery", `Pay cash or UPI to the rider · ${inr(fees.cod)} handling fee`)}
      </fieldset>
      <p className="demo-note">Demo checkout: your order is saved, but no payment is taken and nothing is shipped.</p>
      <p className="field-error" role="alert">{error}</p>
      <button className="btn" onClick={place} disabled={busy} aria-busy={busy}>{busy ? "Placing your order…" : `Place order · ${inr(t.total)}`}</button>
    </section>
  );
}

function Summary({ payment, address }: { payment: Payment | null; address?: Address }) {
  const { items, bagCount, coupon, findArea, area } = useShop();
  const t = useTotals(payment);
  // Once an address is chosen, the estimate is for that address
  const km = Math.round((address && findArea(address.pin) ? findArea(address.pin)! : area).km);
  const eta = items.length ? Math.min(59, Math.max(...items.map((i) => i.product.baseMinutes)) + km) : 0;
  if (!items.length) return null;
  return (
    <aside className="summary" aria-label="Order summary">
      <div className="box">
        <h2>Order summary ({bagCount})</h2>
        <div className="mini-items">
          {items.map((i) => <div key={i.sku} className="mini"><Image src={i.product.views[0].src} alt="" width={900} height={1200} sizes="56px" /><div><p>{i.product.name}</p><small>Size {i.size} · Qty {i.qty}</small></div><b>{inr(i.product.price * i.qty)}</b></div>)}
        </div>
        <PriceRows t={t} code={coupon?.code} totalLabel="To pay" />
        {t.saved > 0 && <p className="save-note">You&apos;re saving {inr(t.saved)}</p>}
      </div>
      <p className="line-meta"><Icon name="bolt" />Arrives in about {eta} min after you order</p>
    </aside>
  );
}
