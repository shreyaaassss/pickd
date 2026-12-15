import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Icon } from "@/components/icon";
import { SignInButton } from "@/components/sign-in-button";
import { shopper } from "@/lib/db";
import { inr } from "@/lib/shop";

export const metadata: Metadata = { title: "pickd credits", robots: { index: false } };

type Entry = { id: number; amount_paise: number; balance_after_paise: number; kind: "given" | "spent" | "returned"; note: string; created_at: string; orders: { id: string } | null };
const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

export default function CreditsPage() {
  return (
    <main id="main" className="wrap">
      <div className="bag-head"><h1 className="page-title">pickd credits</h1></div>
      <Suspense fallback={<div className="page-wait" aria-busy="true"><span className="sr-only">Loading your credits…</span></div>}><Credits /></Suspense>
    </main>
  );
}

async function Credits() {
  const me = await shopper();
  if (!me) return <div className="empty"><Icon name="tag" /><h2>Sign in to see your credits</h2><p>Credits belong to your pickd account.</p><div className="btns"><SignInButton /></div></div>;
  // The database only returns this shopper's own balance and history
  const [wallet, entries] = await Promise.all([
    me.db.from("wallets").select("balance_paise").maybeSingle(),
    me.db.from("wallet_entries").select("id, amount_paise, balance_after_paise, kind, note, created_at, orders(id)")
      .order("id", { ascending: false }).limit(100).overrideTypes<Entry[], { merge: false }>(),
  ]);
  if (wallet.error ?? entries.error) throw new Error(`Could not load the credits: ${(wallet.error ?? entries.error)!.message}`);
  const balance = wallet.data?.balance_paise ?? 0;
  return (
    <div className="credits">
      <div className="box credits-balance">
        <p>Available to spend</p>
        <b>{inr(balance)}</b>
        <p className="tax-note">pickd gives credits, for example when something goes wrong with an order. Use them at checkout. They can&apos;t be bought or turned into cash.</p>
        {balance > 0 && <div className="btns"><Link className="btn" href="/">Shop now</Link></div>}
      </div>
      <h2 className="credits-title">History</h2>
      {entries.data!.length ? (
        <ul className="credit-list">
          {entries.data!.map((e) => (
            <li key={e.id}>
              <div>
                <p>{e.note}</p>
                <small>{day.format(new Date(e.created_at))}{e.orders && <> · <Link className="text-link" href={`/orders/${e.orders.id}`}>View order</Link></>}</small>
              </div>
              <b className={e.amount_paise > 0 ? "minus" : undefined}>{e.amount_paise > 0 ? "+" : "−"} {inr(Math.abs(e.amount_paise))}</b>
            </li>
          ))}
        </ul>
      ) : <p className="lead">No credits yet. When pickd gives you some, they&apos;ll appear here.</p>}
    </div>
  );
}
