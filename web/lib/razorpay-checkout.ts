"use client";
/** What the server hands the browser so it can open Razorpay's payment window. */
export type Checkout = { key: string; razorpayOrderId: string; amount: number; method: "upi" | "card"; name: string; phone: string };
export type PaymentProof = { paymentId: string; signature: string };
type Response = { razorpay_payment_id: string; razorpay_signature: string };
type RazorpayWindow = { open(): void };
declare global { interface Window { Razorpay?: new (options: object) => RazorpayWindow } }

let script: Promise<void> | undefined;
export const loadRazorpay = () => (script ??= new Promise<void>((done, fail) => {
  const s = document.createElement("script");
  s.src = "https://checkout.razorpay.com/v1/checkout.js";
  s.onload = () => done();
  s.onerror = () => { script = undefined; s.remove(); fail(new Error("Razorpay didn't load")); };
  document.head.append(s);
}));

/** Opens the payment window. Gives the proof of payment, or null when the shopper closes it. */
export async function openRazorpay(c: Checkout, email?: string): Promise<PaymentProof | null> {
  await loadRazorpay();
  return new Promise((done) => {
    new window.Razorpay!({
      key: c.key, order_id: c.razorpayOrderId, amount: c.amount, currency: "INR", name: "pickd",
      prefill: { name: c.name, contact: `+91${c.phone}`, email, method: c.method },
      // Only the way to pay that was chosen on our page
      config: { display: { blocks: { chosen: { name: c.method === "upi" ? "Pay by UPI" : "Pay by card", instruments: [{ method: c.method }] } }, sequence: ["block.chosen"], preferences: { show_default_blocks: false } } },
      theme: { color: "#0B0B0B" },
      timeout: 600, // the stock is kept for 15 minutes
      modal: { confirm_close: true, ondismiss: () => done(null) },
      handler: (r: Response) => done({ paymentId: r.razorpay_payment_id, signature: r.razorpay_signature }),
    }).open();
  });
}
