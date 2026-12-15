// What happens to the money in every case, with a pretend Razorpay. Run: npm test
import { test, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { register } from "node:module";
// "server-only" refuses to load outside Next, so it is left out here
register("data:text/javascript," + encodeURIComponent(`export const resolve = (s, c, next) => s === "server-only" ? { url: "data:text/javascript,", shortCircuit: true } : next(s, c);`));
process.env.RAZORPAY_KEY_ID = "rzp_test_x"; process.env.RAZORPAY_KEY_SECRET = "secret";
const { settle } = await import("../lib/payments.ts");
const { checkoutSignatureOk, webhookSignatureOk } = await import("../lib/razorpay.ts");

const realFetch = globalThis.fetch;
after(() => { globalThis.fetch = realFetch; });
let payments, refunds, down, row;
const reset = () => { payments = []; refunds = []; down = null; row = { id: "o1", status: "awaiting_payment", payment_status: "pending", total_paise: 129900, razorpay_order_id: "order_1", razorpay_payment_id: null }; };
beforeEach(reset);
const pays = (id, status, more) => payments.push({ id, status, amount: 129900, amount_refunded: 0, currency: "INR", method: "upi", ...more });
globalThis.fetch = async (url, { method }) => {
  const [, kind, id, action] = new URL(url).pathname.replace("/v1", "").split("/"), p = payments.find((x) => x.id === id);
  if (down === (action ?? kind)) return Response.json({ error: { description: "down" } }, { status: 502 });
  if (kind === "orders") return Response.json({ items: structuredClone(payments) });
  if (method === "GET") return Response.json(p);
  if (action === "capture") { if (p.status !== "authorized") return Response.json({ error: {} }, { status: 400 }); p.status = "captured"; return Response.json(p); }
  if (p.amount_refunded) return Response.json({ error: {} }, { status: 400 });
  p.amount_refunded = p.amount; p.status = "refunded"; refunds.push(id); return Response.json({ id: `rfnd_${id}` });
};
// The same rules as confirm_payment and record_refund, which database.test.mjs tests for real
const db = { rpc: async (name, a) => {
  if (name === "record_refund") row = { ...row, payment_status: "refunded" };
  else if (!row.razorpay_payment_id) row = { ...row, razorpay_payment_id: a.p_payment_id, payment_status: "paid", status: row.status === "awaiting_payment" ? "placed" : row.status };
  return { data: { ...row }, error: null };
} };
const result = async () => { const o = await settle(db, { ...row }); return [o.status, o.payment_status, refunds.join()]; };

test("a payment places the order, whether or not Razorpay had already taken the money", async () => {
  pays("p0", "failed"); pays("p1", "captured");
  assert.deepEqual(await result(), ["placed", "paid", ""]); assert.deepEqual(await result(), ["placed", "paid", ""]);
  reset(); pays("p1", "authorized");
  assert.deepEqual(await result(), ["placed", "paid", ""]); assert.equal(payments[0].status, "captured");
});
test("no payment, a failed one or the wrong amount never places an order", async () => {
  assert.deepEqual(await result(), ["awaiting_payment", "pending", ""]);
  pays("p1", "failed"); pays("p2", "created"); pays("p3", "authorized", { amount: 100 }); pays("p4", "authorized", { currency: "USD" });
  assert.deepEqual(await result(), ["awaiting_payment", "pending", ""]);
});
test("paying after the order was cancelled is refunded once", async () => {
  row.status = "cancelled"; pays("p1", "captured");
  assert.deepEqual(await result(), ["cancelled", "refunded", "p1"]); assert.deepEqual(await result(), ["cancelled", "refunded", "p1"]);
});
test("an approved payment for a cancelled order is never taken", async () => {
  row.status = "cancelled"; pays("p1", "authorized");
  await result(); assert.equal(payments[0].status, "authorized"); assert.deepEqual(refunds, []);
});
test("paying twice refunds only the second payment", async () => {
  pays("p1", "captured"); pays("p2", "captured");
  assert.deepEqual(await result(), ["placed", "paid", "p2"]); assert.deepEqual(await result(), ["placed", "paid", "p2"]);
});
test("a refund that fails halfway is finished on the next try", async () => {
  row.status = "cancelled"; pays("p1", "captured"); down = "refund";
  await assert.rejects(result()); assert.equal(row.payment_status, "paid"); down = null;
  assert.deepEqual(await result(), ["cancelled", "refunded", "p1"]);
});
test("if Razorpay can't be reached nothing is assumed", async () => {
  pays("p1", "captured"); down = "payments";
  await assert.rejects(result()); assert.equal(row.status, "awaiting_payment");
});
test("only messages signed with the right secret are accepted", () => {
  const sign = (s, k) => createHmac("sha256", k).update(s).digest("hex");
  assert.ok(checkoutSignatureOk("order_1", "p1", sign("order_1|p1", "secret")));
  for (const bad of [sign("order_1|p2", "secret"), sign("order_1|p1", "x"), "", null, undefined, {}]) assert.equal(checkoutSignatureOk("order_1", "p1", bad), false);
  assert.ok(webhookSignatureOk("{}", sign("{}", "hook"), "hook")); assert.equal(webhookSignatureOk("{} ", sign("{}", "hook"), "hook"), false);
});
test("with pickd credits, only the rest is expected online, and paying the full total is refused", async () => {
  row.credits_paise = 30000;
  pays("p1", "authorized");
  assert.deepEqual(await result(), ["awaiting_payment", "pending", ""], "₹1,299 is too much when ₹300 came from credits");
  assert.equal(payments[0].status, "authorized", "never taken");
  pays("p2", "authorized", { amount: 99900 });
  assert.deepEqual(await result(), ["placed", "paid", ""]);
});
