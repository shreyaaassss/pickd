"use client";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useUser } from "@clerk/nextjs";
import { checkPayment, getAddresses, getCredits, holdStock, placeOrder } from "@/app/actions";
import { loadRazorpay, openRazorpay } from "@/lib/razorpay-checkout";
import { addressLine, fmtPhone, inr, newKey } from "@/lib/shop";
import type { Address, Payment } from "@/lib/types";
import { startHold } from "@/lib/use-bag";
import { useLocal } from "@/lib/use-local";
import { withCredits } from "@/lib/totals";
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
  const [wallet, setWallet] = useState<{ userId: string; balance: number } | null>(null);
  const [useCredits, setUseCredits] = useState(true);
  const userId = user?.id;

  // pickd credits: if they can't be loaded, checkout simply goes on without them
  useEffect(() => {
    if (!userId) return;
    let stale = false;
    getCredits().catch(() => null).then((r) => { if (!stale && r?.ok) setWallet({ userId, balance: r.balance }); });
    return () => { stale = true; };
  }, [userId, attempt]);
  const balance = wallet && wallet.userId === userId ? wallet.balance : 0;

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
          : step === "payment" && address ? <PaymentStep address={address} payment={payment} setPayment={setPayment} onPlaced={() => setPaying(false)}
              balance={balance} useCredits={useCredits} setUseCredits={setUseCredits} />
          : <AddressStep addresses={addresses} picked={address} onPick={setPickedId} onNext={() => setPaying(true)}
              onAdded={(a) => { setBook({ userId: userId!, list: [a, ...addresses] }); setPickedId(a.id); setPaying(true); }} />}
        </div>
        <Summary payment={step === "payment" ? payment : null} address={step === "login" ? undefined : address} credits={step === "payment" && useCredits ? balance : 0} />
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

/** Holds the bag's sizes while the payment step is open, and gives them back when the shopper leaves it. */
function useHold(onPaid: (orderId: string) => void) {
  const { setHold, endHold, refreshStock } = useShop();
  const [short, setShort] = useState("");
  const holdAgain = useCallback(async () => {
    const res = await holdStock().catch(() => null);
    if (res?.ok && "paidOrder" in res) onPaid(res.paidOrder);
    else if (res?.ok) { setHold(startHold(res.hold)); setShort(""); }
    else if (res && "short" in res) { setShort(res.error); refreshStock().catch(() => {}); }
    // Any other failure: carry on without a hold, since placing the order checks the stock again
  }, [setHold, refreshStock, onPaid]);
  useEffect(() => {
    // Waiting a tick lets a quick back-and-forth cancel itself
    const t = setTimeout(holdAgain, 0);
    return () => { clearTimeout(t); endHold(); };
  }, [holdAgain, endHold]);
  return { short, holdAgain };
}

function HoldStatus({ holdAgain, short }: { holdAgain: () => void; short: string }) {
  const { hold, endHold } = useShop();
  const [left, setLeft] = useState<number | null>(null);
  const until = hold?.until;
  useEffect(() => {
    if (!until) return;
    const tick = () => setLeft(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
    const first = setTimeout(tick, 0), timer = setInterval(tick, 1000);
    const end = setTimeout(endHold, Math.max(0, until - Date.now()));
    return () => { clearTimeout(first); clearInterval(timer); clearTimeout(end); };
  }, [until, endHold]);
  if (short) return <p className="field-error" role="alert">{short}</p>;
  if (left === null) return <p className="line-meta">Holding your sizes…</p>;
  if (left > 0 && hold) return <p className="line-meta"><Icon name="lock" /><span>Your sizes are held for <b role="timer" aria-live="off">{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</b></span></p>;
  return <div className="hold-over" role="status"><p>Your hold has ended. You can still order while stock lasts.</p><button type="button" className="text-link" onClick={holdAgain}>Hold again</button></div>;
}

type PaymentProps = {
  address: Address; payment: Payment; setPayment: (p: Payment) => void; onPlaced: () => void;
  balance: number; useCredits: boolean; setUseCredits: (on: boolean) => void;
};
function PaymentStep({ address, payment: wanted, setPayment, onPlaced, balance, useCredits, setUseCredits }: PaymentProps) {
  const { fees, coupon, bagOrdered, reloadBag } = useShop();
  const { user } = useUser();
  const router = useRouter();
  const finish = useRef((orderId: string) => { router.push(`/orders/${orderId}`); bagOrdered(); onPlaced(); });
  const [onPaid] = useState(() => (orderId: string) => finish.current(orderId));
  const { short, holdAgain } = useHold(onPaid);
  const payment = wanted === "cod" && !fees.codEnabled ? "upi" : wanted;
  const t = useTotals(payment);
  const c = withCredits(t, useCredits ? balance : 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const key = useRef<string>(null); // the same for every retry of this order, so it can only be placed once

  const place = async () => {
    if (busy) return;
    setBusy(true); setError("");
    key.current ??= newKey();
    const res = await placeOrder({ key: key.current, addressId: address.id, payment, coupon: t.coupon ? coupon!.code : null, useCredits: c.credits > 0, expectedToPay: c.toPay })
      .catch(() => ({ ok: false as const, error: "We lost the connection. Tap again: you won't be charged or ordered twice." }));
    if (!res.ok) {
      setBusy(false); setError(res.error); reloadBag();
      if ("restart" in res) key.current = null;
      return;
    }
    key.current = null;
    if (res.checkout) {
      const proof = await openRazorpay(res.checkout, user?.primaryEmailAddress?.emailAddress).catch(() => "unavailable" as const);
      if (!proof || proof === "unavailable") {
        await holdAgain(); // ends this order and holds the sizes again, or finds that it was paid after all
        setBusy(false);
        setError(proof ? "The payment window didn't open. Check your connection and try again." : "Payment not completed. Your bag is saved, so you can try again.");
        return;
      }
      // If this can't confirm it, the order page keeps asking
      await checkPayment(res.orderId, proof).catch(() => {});
    }
    onPaid(res.orderId);
  };
  useEffect(() => { if (payment !== "cod" && !c.full) loadRazorpay().catch(() => {}); }, [payment, c.full]);
  const option = (value: Payment, icon: string, title: string, text: string) => (
    <label className="opt"><input type="radio" name="pay" checked={payment === value} onChange={() => setPayment(value)} />
      <span><b><Icon name={icon} className="pay-icon" />{title}</b><p>{text}</p></span></label>
  );
  return (
    <section className="co-step" aria-labelledby="stepTitle">
      <Title>Choose payment</Title>
      {balance > 0 && (
        <label className="opt credits-opt"><input type="checkbox" checked={useCredits} disabled={busy} onChange={(e) => setUseCredits(e.target.checked)} />
          <span><b><Icon name="tag" className="pay-icon" />Use pickd credits</b><p>{inr(balance)} available{useCredits ? ` · ${c.full ? "pays for this whole order" : `pays ${inr(c.credits)} of this order`}` : ""}</p></span></label>
      )}
      {c.full ? <p className="lead">Your credits pay for this whole order, so there&apos;s nothing else to pay.</p> : <fieldset className="pay-list" disabled={busy}><legend className="sr-only">{c.credits ? "Pay the rest with" : "Payment method"}</legend>
        {option("upi", "phone", "UPI", "Pay with any UPI app")}
        {option("card", "card", "Credit / debit card", "Enter your card in Razorpay's secure window")}
        {fees.codEnabled && option("cod", "cash", "Cash on delivery", `Pay cash or UPI to the rider · ${inr(fees.cod)} handling fee`)}
      </fieldset>}
      <p className="demo-note">Test checkout: no real money is taken and nothing is shipped.</p>
      {!busy && <HoldStatus holdAgain={holdAgain} short={short} />}
      <p className="field-error" role="alert">{error}</p>
      {short && <Link className="btn btn-outline" href="/bag">Update your bag</Link>}
      <button className="btn" onClick={place} disabled={busy || !!short} aria-busy={busy}>{busy ? (payment === "cod" || c.full ? "Placing your order…" : "Waiting for your payment…") : c.full ? "Place order · paid with credits" : `${payment === "cod" ? "Place order" : "Pay"} · ${inr(c.toPay)}`}</button>
    </section>
  );
}

function Summary({ payment, address, credits }: { payment: Payment | null; address?: Address; credits: number }) {
  const { items, bagCount, coupon, findArea, area } = useShop();
  const t = useTotals(payment);
  const c = withCredits(t, credits);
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
        <PriceRows t={t} code={coupon?.code} totalLabel="To pay" credits={c} />
        {t.saved > 0 && <p className="save-note">You&apos;re saving {inr(t.saved)}</p>}
      </div>
      <p className="line-meta"><Icon name="bolt" />Arrives in about {eta} min after you order</p>
    </aside>
  );
}
