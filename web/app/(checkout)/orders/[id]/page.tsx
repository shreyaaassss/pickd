import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { Countdown } from "@/components/countdown";
import { Icon } from "@/components/icon";
import { PaymentCheck } from "@/components/payment-check";
import { getCatalogue } from "@/lib/catalogue";
import { shopper } from "@/lib/db";
import { addressLine, fmtPhone, inr } from "@/lib/shop";

export const metadata: Metadata = { title: "Your order", robots: { index: false } };

type Props = PageProps<"/orders/[id]">;
type OrderRow = {
  order_no: number; status: string; payment_status: string; payment_method: "upi" | "card" | "cod"; total_paise: number; eta_minutes: number; placed_at: string;
  address: { full_name: string; phone: string; line1: string; line2: string; landmark: string | null; pincode: string };
  order_items: { id: number; sku: string; product_name: string; size: string; quantity: number; unit_price_paise: number }[];
};
const PAID_BY = { upi: "UPI", card: "Card", cod: "Cash on delivery" };

export default function OrderPage({ params }: Props) {
  return <div className="wrap"><Suspense fallback={<div className="placed" aria-busy="true"><h1>Loading your order…</h1></div>}><Order params={params} /></Suspense></div>;
}

async function Order({ params }: Pick<Props, "params">) {
  const { id } = await params, me = await shopper();
  // The database only returns an order to the shopper who placed it
  const found = me && /^[0-9a-f-]{36}$/.test(id)
    ? await me.db.from("orders").select("order_no, status, payment_status, payment_method, total_paise, eta_minutes, placed_at, address, order_items(id, sku, product_name, size, quantity, unit_price_paise)").eq("id", id).maybeSingle().overrideTypes<OrderRow, { merge: false }>()
    : null;
  if (found?.error) throw new Error(`Could not load the order: ${found.error.message}`);
  const o = found?.data;
  if (!o) return <div className="placed"><h1>Order not found</h1><p>{me ? "This order belongs to another account, or the link is wrong." : "Sign in with the account you ordered from to see it."}</p><div className="btns"><Link className="btn" href="/">Continue shopping</Link></div></div>;

  const waiting = o.status === "awaiting_payment", cancelled = o.status === "cancelled";
  const { products } = await getCatalogue();
  const photo = (sku: string) => products.find((p) => p.sizes.some((s) => s.sku === sku))?.views[0].src;
  return (
    <section className="placed" aria-labelledby="placedTitle">
      {waiting ? (
        <div role="status"><h1 id="placedTitle">Confirming your payment</h1><p>This usually takes a few seconds. Keep this page open, and please don&apos;t pay again.</p><PaymentCheck orderId={id} /></div>
      ) : cancelled ? (
        <>
          <h1 id="placedTitle">Order cancelled</h1>
          <p>Order <b>PKD{o.order_no}</b>. {o.payment_status === "paid" ? `We're arranging your ${inr(o.total_paise)} refund to your original payment method.` : o.payment_status === "refunded" ? `Your ${inr(o.total_paise)} refund is on its way to your original payment method. Banks usually take 5 to 7 working days.` : o.payment_method === "cod" ? "There is nothing to pay." : "The payment wasn't completed. If money left your account, it will be returned to you."}</p>
        </>
      ) : (
        <>
          <Icon name="check" />
          <h1 id="placedTitle">Order placed</h1>
          <p>Order <b>PKD{o.order_no}</b> · {o.payment_status === "paid" ? "paid" : "paying"} by {PAID_BY[o.payment_method]}</p>
          <p className="line-meta" style={{ justifyContent: "center" }}><Icon name="bolt" />Arriving in</p>
          <Countdown placedAt={o.placed_at} minutes={o.eta_minutes} />
        </>
      )}
      <div className="box">
        <h2>Delivering to</h2>
        <p><b>{o.address.full_name}</b> · {fmtPhone(o.address.phone)}</p>
        <p className="tax-note">{addressLine({ ...o.address, pin: o.address.pincode })}</p>
      </div>
      <div className="box">
        <h2>Items ({o.order_items.reduce((n, i) => n + i.quantity, 0)})</h2>
        <div className="mini-items">
          {o.order_items.map((i) => { const src = photo(i.sku); return <div key={i.id} className="mini">{src ? <Image src={src} alt="" width={900} height={1200} sizes="56px" /> : <span />}<div><p>{i.product_name}</p><small>Size {i.size} · Qty {i.quantity}</small></div><b>{inr(i.unit_price_paise * i.quantity)}</b></div>; })}
        </div>
        <div className="rows"><div className="total"><span>{o.payment_method === "cod" ? "To pay on delivery" : "Total"}</span><span>{inr(o.total_paise)}</span></div></div>
      </div>
      <div className="btns"><Link className="btn" href="/">Continue shopping</Link></div>
    </section>
  );
}
