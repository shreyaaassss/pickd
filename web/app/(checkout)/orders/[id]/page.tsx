import type { Metadata } from "next";
import Link from "next/link";
import { SupportButton } from "@/components/support";
import { Suspense } from "react";
import { Countdown } from "@/components/countdown";
import { Icon } from "@/components/icon";
import { OrderItems, type OrderItem } from "@/components/order-items";
import { PaymentCheck } from "@/components/payment-check";
import { getCatalogue } from "@/lib/catalogue";
import { shopper } from "@/lib/db";
import { addressLine, fmtPhone, inr } from "@/lib/shop";

export const metadata: Metadata = { title: "Your order", robots: { index: false } };

type Props = PageProps<"/orders/[id]">;
type OrderRow = {
  order_no: number; status: string; payment_status: string; payment_method: "upi" | "card" | "cod" | "credits"; total_paise: number; credits_paise: number; eta_minutes: number; placed_at: string;
  address: { full_name: string; phone: string; line1: string; line2: string; landmark: string | null; pincode: string };
  order_items: OrderItem[];
};
const PAID_BY = { upi: "UPI", card: "Card", cod: "Cash on delivery", credits: "pickd credits" };

export default function OrderPage({ params }: Props) {
  return <div className="wrap"><Suspense fallback={<div className="placed" aria-busy="true"><h1>Loading your order…</h1></div>}><Order params={params} /></Suspense></div>;
}

async function Order({ params }: Pick<Props, "params">) {
  const { id } = await params, me = await shopper();
  // The database only returns an order to the shopper who placed it
  const found = me && /^[0-9a-f-]{36}$/.test(id)
    ? await me.db.from("orders").select("order_no, status, payment_status, payment_method, total_paise, credits_paise, eta_minutes, placed_at, address, order_items(id, sku, product_name, size, quantity, unit_price_paise)").eq("id", id).maybeSingle().overrideTypes<OrderRow, { merge: false }>()
    : null;
  if (found?.error) throw new Error(`Could not load the order: ${found.error.message}`);
  const o = found?.data;
  if (!o) return <div className="placed"><h1>Order not found</h1><p>{me ? "This order belongs to another account, or the link is wrong." : "Sign in with the account you ordered from to see it."}</p><div className="btns"><Link className="btn" href="/">Continue shopping</Link></div></div>;

  const waiting = o.status === "awaiting_payment", cancelled = o.status === "cancelled", delivered = o.status === "delivered";
  // Credits pay first; the rest is paid online or in cash
  const rest = o.total_paise - o.credits_paise, onlyCredits = o.payment_method === "credits";
  const creditsBack = o.credits_paise ? ` ${inr(o.credits_paise)} is back in your pickd credits.` : "";
  const paidBy = onlyCredits ? PAID_BY.credits : `${PAID_BY[o.payment_method]}${o.credits_paise ? " and pickd credits" : ""}`;
  const { products } = await getCatalogue();
  return (
    <section className="placed" aria-labelledby="placedTitle">
      {waiting ? (
        <div role="status"><h1 id="placedTitle">Confirming your payment</h1><p>This usually takes a few seconds. Keep this page open, and please don&apos;t pay again.</p><PaymentCheck orderId={id} /></div>
      ) : cancelled ? (
        <>
          <h1 id="placedTitle">Order cancelled</h1>
          <p>Order <b>PKD{o.order_no}</b>. {onlyCredits ? "" : o.payment_status === "paid" ? `We're arranging your ${inr(rest)} refund to your original payment method.` : o.payment_status === "refunded" ? `Your ${inr(rest)} refund is on its way to your original payment method. Banks usually take 5 to 7 working days.` : o.payment_method === "cod" ? "There is nothing to pay." : "The payment wasn't completed. If money left your account, it will be returned to you."}{creditsBack}</p>
        </>
      ) : (
        <>
          <Icon name="check" />
          <h1 id="placedTitle">{delivered ? "Delivered" : "Order placed"}</h1>
          <p>Order <b>PKD{o.order_no}</b> · {delivered || o.payment_status === "paid" ? "paid" : "paying"} by {paidBy}</p>
          {delivered ? <p>How is it? Your review helps other shoppers.</p> : <>
            <p className="line-meta" style={{ justifyContent: "center" }}><Icon name="bolt" />Arriving in</p>
            <Countdown placedAt={o.placed_at} minutes={o.eta_minutes} />
          </>}
        </>
      )}
      <div className="box">
        <h2>Delivering to</h2>
        <p><b>{o.address.full_name}</b> · {fmtPhone(o.address.phone)}</p>
        <p className="tax-note">{addressLine({ ...o.address, pin: o.address.pincode })}</p>
      </div>
      <div className="box">
        <h2>Items ({o.order_items.reduce((n, i) => n + i.quantity, 0)})</h2>
        <OrderItems items={o.order_items} products={products} delivered={delivered} />
        <div className="rows">
          {o.credits_paise > 0 && !onlyCredits && <><div><span>Order total</span><span>{inr(o.total_paise)}</span></div><div><span>Paid with pickd credits</span><span className="minus">− {inr(o.credits_paise)}</span></div></>}
          <div className="total"><span>{o.payment_method === "cod" && !delivered ? "To pay on delivery" : onlyCredits ? "Paid with pickd credits" : "Total"}</span><span>{inr(onlyCredits ? o.total_paise : rest)}</span></div>
        </div>
      </div>
      <div className="box support-box">
        <h2>Need help with this order?</h2>
        <p className="tax-note">Talk to a person: call us, or we&apos;ll call you back.</p>
        <SupportButton orderNo={o.order_no}>Talk to a person</SupportButton>
      </div>
      <div className="btns"><Link className="btn" href="/">Continue shopping</Link><Link className="btn btn-outline" href="/orders">My orders</Link></div>
    </section>
  );
}
