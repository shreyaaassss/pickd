import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

export type RazorpayPayment = {
  id: string; order_id: string | null; amount: number; amount_refunded: number; currency: string; method: string;
  status: "created" | "authorized" | "captured" | "refunded" | "failed";
};
const keys = () => {
  const id = process.env.RAZORPAY_KEY_ID?.trim(), secret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!id || !secret) throw new Error("Razorpay keys are missing: run npm run check-env");
  return { id, secret };
};
/** The public half. The browser needs it to open Razorpay's window. */
export const razorpayKeyId = () => keys().id;

async function call<T>(path: string, body?: object, headers?: Record<string, string>): Promise<T> {
  const { id, secret } = keys();
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    method: body ? "POST" : "GET", cache: "no-store", signal: AbortSignal.timeout(15_000), body: body && JSON.stringify(body),
    headers: { Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`, "Content-Type": "application/json", ...headers },
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`Razorpay ${path.split("/")[1]} ${res.status}: ${data?.error?.description ?? "no details"}`);
  return data as T;
}

export const createRazorpayOrder = (amount: number, receipt: string) =>
  call<{ id: string }>("/orders", { amount, currency: "INR", receipt, notes: { pickd_order: receipt } });
export const paymentsFor = (razorpayOrderId: string) =>
  call<{ items: RazorpayPayment[] }>(`/orders/${encodeURIComponent(razorpayOrderId)}/payments?count=100`).then((r) => r.items);
const fetchPayment = (id: string) => call<RazorpayPayment>(`/payments/${encodeURIComponent(id)}`);

/** Takes the money for an approved payment. If someone else just did, returns it as it is now. */
export const capture = (p: RazorpayPayment) =>
  call<RazorpayPayment>(`/payments/${encodeURIComponent(p.id)}/capture`, { amount: p.amount, currency: p.currency }).catch(async (e) => {
    const now = await fetchPayment(p.id);
    if (now.status === "authorized") throw e;
    return now;
  });

/** Refunds in full. Safe to repeat: the fixed key means Razorpay makes only one refund. */
export const refund = (p: RazorpayPayment) =>
  call<{ id: string }>(`/payments/${encodeURIComponent(p.id)}/refund`, { amount: p.amount, speed: "normal" }, { "X-Refund-Idempotency": `pickd-full-${p.id}` })
    .then((r) => r.id)
    .catch(async (e) => {
      const now = await fetchPayment(p.id);
      if (now.amount_refunded < now.amount) throw e;
      return "refunded in Razorpay";
    });

/** Money in the Razorpay account, in paise. Refunds are paid out of this. */
export const balance = () => call<{ balance: number }>("/balance").then((r) => r.balance);

const signed = (text: string, signature: unknown, secret: string) => {
  const want = Buffer.from(createHmac("sha256", secret).update(text).digest("hex")), got = Buffer.from(String(signature));
  return want.length === got.length && timingSafeEqual(want, got);
};
export const checkoutSignatureOk = (razorpayOrderId: string, paymentId: string, signature: unknown) => signed(`${razorpayOrderId}|${paymentId}`, signature, keys().secret);
export const webhookSignatureOk = (rawBody: string, signature: unknown, secret: string) => signed(rawBody, signature, secret);
