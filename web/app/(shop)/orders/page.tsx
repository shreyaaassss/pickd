import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Icon } from "@/components/icon";
import { OrderItems, type OrderItem } from "@/components/order-items";
import { SignInButton } from "@/components/sign-in-button";
import { getCatalogue } from "@/lib/catalogue";
import { shopper } from "@/lib/db";
import { inr } from "@/lib/shop";

export const metadata: Metadata = { title: "My orders", robots: { index: false } };

type Row = { id: string; order_no: number; status: string; payment_status: string; payment_method: string; total_paise: number; placed_at: string; order_items: OrderItem[] };
const STATUS: Record<string, string> = { awaiting_payment: "Waiting for payment", placed: "Order placed", packed: "Packed", picked_up: "On the way", delivered: "Delivered" };
const statusOf = (o: Row) => STATUS[o.status] ?? `Cancelled${o.payment_method === "credits" ? " · credits returned" : o.payment_status === "refunded" ? " · refunded" : o.payment_status === "paid" ? " · refund being arranged" : ""}`;
const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

export default function OrdersPage() {
  return (
    <main id="main" className="wrap">
      <div className="bag-head"><h1 className="page-title">My orders</h1></div>
      <Suspense fallback={<div className="page-wait" aria-busy="true"><span className="sr-only">Loading your orders…</span></div>}><Orders /></Suspense>
    </main>
  );
}

async function Orders() {
  const me = await shopper();
  if (!me) return <div className="empty"><Icon name="bag" /><h2>Sign in to see your orders</h2><p>Use the account you ordered from.</p><div className="btns"><SignInButton /></div></div>;
  // The database only returns this shopper's own orders. Payments that were never finished are left out.
  const { data, error } = await me.db.from("orders")
    .select("id, order_no, status, payment_status, payment_method, total_paise, placed_at, order_items(id, sku, product_name, size, quantity, unit_price_paise)")
    .or("status.neq.cancelled,payment_status.neq.failed").order("placed_at", { ascending: false }).limit(50).overrideTypes<Row[], { merge: false }>();
  if (error) throw new Error(`Could not load the orders: ${error.message}`);
  if (!data.length) return <div className="empty"><Icon name="bag" /><h2>No orders yet</h2><p>Your orders will appear here once you place one.</p><div className="btns"><Link className="btn" href="/">Start shopping</Link></div></div>;
  const { products } = await getCatalogue();
  return (
    <ul className="orders">
      {data.map((o) => (
        <li key={o.id} className="box">
          <div className="order-head">
            <div><h2>{statusOf(o)}</h2><p>PKD{o.order_no} · {day.format(new Date(o.placed_at))}</p></div>
            <Link className="text-link review-link" href={`/orders/${o.id}`}>View order<span className="sr-only"> PKD{o.order_no}</span></Link>
          </div>
          <OrderItems items={o.order_items} products={products} delivered={o.status === "delivered"} />
          <p className="order-total"><span>Total</span><b>{inr(o.total_paise)}</b></p>
        </li>
      ))}
    </ul>
  );
}
