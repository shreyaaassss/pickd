import { inr } from "@/lib/shop";
import type { Totals } from "@/lib/totals";

export function PriceRows({ t, code, totalLabel }: { t: Totals; code?: string; totalLabel: string }) {
  return (
    <div className="rows">
      <div><span>Bag total (MRP)</span><span>{inr(t.mrp)}</span></div>
      <div><span>Discount on MRP</span><span className="minus">− {inr(t.discount)}</span></div>
      {t.coupon > 0 && <div><span>Coupon ({code})</span><span className="minus">− {inr(t.coupon)}</span></div>}
      <div><span>Delivery fee</span><span>{t.delivery ? inr(t.delivery) : <span className="minus">FREE</span>}</span></div>
      {t.cod > 0 && <div><span>Cash on delivery fee</span><span>{inr(t.cod)}</span></div>}
      <div className="total"><span>{totalLabel}<small>MRP inclusive of all taxes</small></span><span>{inr(t.total)}</span></div>
    </div>
  );
}
