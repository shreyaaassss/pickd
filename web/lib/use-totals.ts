"use client";
import { useShop } from "@/components/shop-provider";
import { totals } from "./totals";
import type { Payment } from "./types";

export function useTotals(payment: Payment | null = null) {
  const { items, coupon, fees, area } = useShop();
  return totals(items.map((i) => ({ price: i.product.price, mrp: i.product.mrp, baseMinutes: i.product.baseMinutes, qty: i.qty })), coupon, fees, area.km, payment);
}
