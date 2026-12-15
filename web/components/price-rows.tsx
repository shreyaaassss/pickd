import { inr } from "@/lib/shop";
import type { Totals } from "@/lib/totals";

/** credits: what pickd credits pay towards this total. Credits that pay for everything also drop the cash fee. */
export function PriceRows({ t, code, totalLabel, credits }: { t: Totals; code?: string; totalLabel: string; credits?: { credits: number; full: boolean; total: number; toPay: number } }) {
  const used = credits && credits.credits > 0 ? credits : null;
  const cod = used?.full ? 0 : t.cod;
  const total = (label: string, value: number) => <div className="total"><span>{label}<small>MRP inclusive of all taxes</small></span><span>{inr(value)}</span></div>;
  return (
    <div className="rows">
      <div><span>Bag total (MRP)</span><span>{inr(t.mrp)}</span></div>
      <div><span>Discount on MRP</span><span className="minus">− {inr(t.discount)}</span></div>
      {t.coupon > 0 && <div><span>Coupon ({code})</span><span className="minus">− {inr(t.coupon)}</span></div>}
      <div><span>Delivery fee</span><span>{t.delivery ? inr(t.delivery) : <span className="minus">FREE</span>}</span></div>
      {cod > 0 && <div><span>Cash on delivery fee</span><span>{inr(cod)}</span></div>}
      {used ? <>
        <div><span>Order total</span><span>{inr(used.total)}</span></div>
        <div><span>pickd credits</span><span className="minus">− {inr(used.credits)}</span></div>
        {total(totalLabel, used.toPay)}
      </> : total(totalLabel, t.total)}
    </div>
  );
}
