import type { Coupon, Fees, Payment } from "./types";

export type PricedLine = { price: number; mrp: number; baseMinutes: number; qty: number };

/**
 * What a bag costs, in paise. The shopper sees this; place_order in the database works it out
 * again and has the final say. tests/database.test.mjs checks that the two always agree.
 */
export function totals(lines: PricedLine[], coupon: Coupon | null, fees: Fees, km = 0, payment: Payment | null = null) {
  const mrp = lines.reduce((s, l) => s + l.mrp * l.qty, 0);
  const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
  const couponShort = coupon ? Math.max(0, coupon.minSubtotal - subtotal) : 0;
  let off = 0;
  if (coupon && !couponShort) {
    off = coupon.flatOff ?? Math.min(Math.round((subtotal * (coupon.percentOff ?? 0)) / 10000) * 100, coupon.maxOff ?? subtotal);
    off = Math.min(subtotal, off);
  }
  const delivery = lines.length && subtotal - off < fees.freeDeliveryMin ? fees.delivery : 0;
  const cod = payment === "cod" ? fees.cod : 0;
  return {
    mrp, subtotal, discount: mrp - subtotal, coupon: off, couponShort, delivery, cod,
    total: subtotal - off + delivery + cod,
    saved: mrp - subtotal + off,
    toFreeDelivery: Math.max(0, fees.freeDeliveryMin - (subtotal - off)),
    eta: lines.length ? Math.min(59, Math.max(...lines.map((l) => l.baseMinutes)) + Math.round(km)) : 0,
  };
}
export type Totals = ReturnType<typeof totals>;

/**
 * What pickd credits pay towards a bag, and what is left to pay. Credits that cover everything also
 * drop the cash-on-delivery fee. place_order in the database does the same; the tests check they agree.
 */
export function withCredits(t: Totals, balance: number) {
  const goods = t.total - t.cod;
  const credits = Math.max(0, Math.min(balance, goods));
  const full = credits > 0 && credits === goods;
  const total = full ? goods : t.total;
  return { credits, full, total, toPay: total - credits };
}
