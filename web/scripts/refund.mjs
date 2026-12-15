// Cancels an order before it leaves, puts its stock back, returns any pickd credits and refunds online payments in full.
//   npm run refund                    orders that are still owed a refund
//   npm run refund -- PKD10001        cancel and refund. Safe to repeat if it stops halfway.
import { createClient } from "@supabase/supabase-js";
import { PAYABLE, onlineAmount, settle } from "../lib/payments.ts";
import { balance } from "../lib/razorpay.ts";

const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;
const stop = (text) => { console.error(text); process.exit(1); };
if (!url || !key) stop("Keys are missing: run npm run check-env");
const db = createClient(url, key, { auth: { persistSession: false } });
const run = async (q) => { const { data, error } = await q; if (error) stop(`Database: ${error.message}`); return data; };
const rupees = (paise) => `₹${(paise / 100).toLocaleString("en-IN")}`;

const no = process.argv[2];
if (!no) {
  const owed = await run(db.from("orders").select("order_no, total_paise, credits_paise").eq("status", "cancelled").eq("payment_status", "paid"));
  console.log(owed.length ? owed.map((o) => `PKD${o.order_no}  ${rupees(onlineAmount(o))}`).join("\n") : "No refunds are owed.");
  process.exit();
}
const number = no.match(/^(?:PKD)?(\d+)$/i)?.[1] ?? stop("Use: npm run refund -- PKD10001");
const find = () => run(db.from("orders").select(`${PAYABLE}, payment_method`).eq("order_no", number).maybeSingle());
if (!(await find())) stop(`There is no order PKD${number}`);
await run(db.rpc("close_orders", { p_ids: [(await find()).id], p_from: ["awaiting_payment", "placed", "packed"], p_note: "Cancelled by pickd" }));
const order = await find();
if (order.status !== "cancelled") stop(`PKD${number} is ${order.status}, so it can't be cancelled any more.`);
const { payment_status } = await settle(db, order).catch(async (e) => {
  const have = await balance().catch(() => null);
  stop(`PKD${number} is cancelled, but ${rupees(onlineAmount(order))} is NOT refunded yet. ${e.message}\n` + (have !== null && have < onlineAmount(order)
    ? `Your Razorpay balance is ${rupees(have)}, which is less than the refund. Add money or wait for another payment, then run this again.`
    : "Run this again in a few minutes."));
});
const credits = order.credits_paise ? ` ${rupees(order.credits_paise)} went back to their pickd credits.` : "";
const paidOnline = order.payment_method !== "credits" && payment_status === "refunded";
console.log(`PKD${number} is cancelled.${credits} ${paidOnline ? `${rupees(onlineAmount(order))} is refunded to the original payment method.` : order.payment_method === "credits" ? "" : "Nothing was paid online, so there is nothing to refund."}`.trim());
