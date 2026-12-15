import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { capture, createRazorpayOrder, paymentsFor, refund } from "./razorpay.ts";

export type PayableOrder = {
  id: string; status: string; payment_status: string; total_paise: number; credits_paise?: number;
  razorpay_order_id: string | null; razorpay_payment_id: string | null;
};
export const PAYABLE = "id, status, payment_status, total_paise, credits_paise, razorpay_order_id, razorpay_payment_id";
/** What is paid online: the total, less any pickd credits. */
export const onlineAmount = (o: Pick<PayableOrder, "total_paise" | "credits_paise">) => o.total_paise - (o.credits_paise ?? 0);

/**
 * Brings an order in line with what Razorpay says really happened. Safe to run at any time, from anywhere:
 * the browser and the webhook only ever trigger this, and nothing they claim is taken as fact.
 *  - paid, and we're waiting for it: the order is placed
 *  - paid, but the order was cancelled, or was already paid by another payment: refunded
 */
export async function settle(db: SupabaseClient, order: PayableOrder): Promise<PayableOrder> {
  if (!order.razorpay_order_id) return order;
  for (let p of await paymentsFor(order.razorpay_order_id)) {
    const exact = p.currency === "INR" && p.amount === onlineAmount(order);
    if (p.status === "authorized" && exact && order.status === "awaiting_payment") p = await capture(p);
    if (p.status === "captured" && exact && !order.razorpay_payment_id) {
      const { data, error } = await db.rpc("confirm_payment", { p_order_id: order.id, p_payment_id: p.id, p_amount_paise: p.amount, p_method: p.method });
      if (error) throw error;
      order = data as PayableOrder;
    }
    const ours = order.razorpay_payment_id === p.id;
    if (p.status === "refunded" && ours && order.payment_status === "paid") order = await recordRefund(db, order, "refunded in Razorpay");
    if (p.status !== "captured" || (ours && order.status !== "cancelled")) continue;
    const refundId = await refund(p);
    if (ours) order = await recordRefund(db, order, refundId);
    console.warn(`pickd: refunded ${p.id} for order ${order.id}`);
  }
  return order;
}
async function recordRefund(db: SupabaseClient, order: PayableOrder, refundId: string) {
  const { error } = await db.rpc("record_refund", { p_order_id: order.id, p_refund_id: refundId });
  if (error) throw error;
  return { ...order, payment_status: "refunded" };
}

/** Ends this shopper's unfinished payment, if any. Returns the order's id when it turns out to be paid. */
export async function closeUnpaidOrder(db: SupabaseClient, userId: string): Promise<{ paid?: string; closed?: boolean }> {
  const { data, error } = await db.from("orders").select(PAYABLE).eq("user_id", userId).eq("status", "awaiting_payment").maybeSingle();
  if (error) throw error;
  if (!data) return {};
  const order = await settle(db, data as PayableOrder);
  if (order.status !== "awaiting_payment") return order.status === "cancelled" ? {} : { paid: order.id };
  const closing = await db.rpc("close_orders", { p_ids: [order.id], p_from: ["awaiting_payment"], p_note: "Payment not completed" });
  if (closing.error) throw closing.error;
  return { closed: true };
}

/** The Razorpay order to pay. Made once for each of our orders. */
export async function razorpayOrderFor(db: SupabaseClient, order: PayableOrder): Promise<string> {
  if (order.razorpay_order_id) return order.razorpay_order_id;
  const { id } = await createRazorpayOrder(onlineAmount(order), order.id);
  const { data, error } = await db.from("orders").update({ razorpay_order_id: id }).eq("id", order.id).eq("status", "awaiting_payment").is("razorpay_order_id", null).select("id");
  if (error) throw error;
  if (!data.length) throw new Error("The order changed while its payment was being set up");
  return id;
}
