// The help chat with a pretend Claude and a pretend database. Run: npm test
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
// "server-only" refuses to load outside Next, so it is left out here
register("data:text/javascript," + encodeURIComponent(`export const resolve = (s, c, next) => s === "server-only" ? { url: "data:text/javascript,", shortCircuit: true } : next(s, c);`));
const { default: Anthropic } = await import("@anthropic-ai/sdk");
const { reply } = await import("../lib/chat.ts");

const catalogue = {
  products: [{ slug: "athena", name: "Athena Tee", colour: "Black", printSide: "back", price: 129900, mrp: 159900, sizes: [{ size: "S", stock: 0 }, { size: "M", stock: 4 }] }],
  areas: [{ pin: "411045", name: "Baner", km: 9 }],
  fees: { freeDeliveryMin: 49900, delivery: 4900, cod: 2900, codEnabled: true },
  coupons: [{ code: "PICKD10", description: "10% off on orders above ₹1,499 (up to ₹300)" }],
};

// Claude's side: each test lists what Claude says in turn; every request it receives is kept
let script, requests;
const claude = new Anthropic({
  apiKey: "test", maxRetries: 0,
  fetch: async (_url, init) => {
    requests.push(JSON.parse(init.body));
    const content = script.shift();
    const stop = content.some((b) => b.type === "tool_use") ? "tool_use" : content.stop ?? "end_turn";
    return Response.json({ id: `msg_${requests.length}`, type: "message", role: "assistant", model: "claude-opus-5-5", content, stop_reason: stop, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } });
  },
});
const says = (text) => [{ type: "text", text }];
const calls = (name, input) => [{ type: "tool_use", id: `tu_${name}`, name, input }];
const toolResult = (i) => requests[i].messages.at(-1).content[0];

// The database's side: remembers each query and answers with what the test put in `rows`
let rows, queries;
const me = { userId: "user_1", db: { from(table) {
  const q = { table, filters: [] };
  queries.push(q);
  const chain = new Proxy({}, { get: (_, k) =>
    k === "then" ? (ok, no) => Promise.resolve({ data: rows[table] ?? null, error: null }).then(ok, no)
      : (...args) => { if (k === "eq") q.filters.push(args); return chain; } });
  return chain;
} } };

beforeEach(() => { script = []; requests = []; queries = []; rows = {}; });

test("looks up the shopper's own order and answers from it", async () => {
  rows.orders = { order_no: 10012, status: "picked_up", payment_method: "upi", payment_status: "paid", total_paise: 134800, credits_paise: 0, eta_minutes: 31,
    placed_at: "2026-12-16T09:00:00Z", order_items: [{ product_name: "Athena Tee", size: "M", quantity: 1 }],
    order_events: [{ status: "placed", note: null, created_at: "2026-12-16T09:00:00Z" }, { status: "picked_up", note: "Rider: Amit", created_at: "2026-12-16T09:20:00Z" }] };
  script = [calls("get_order", { order_no: "pkd10012" }), says("PKD10012 is out for delivery.")];
  assert.equal(await reply(claude, me, catalogue, [{ role: "user", text: "Where is PKD10012?" }]), "PKD10012 is out for delivery.");
  assert.deepEqual(queries.map((q) => [q.table, q.filters]), [["orders", [["order_no", 10012]]]]);
  const result = JSON.parse(toolResult(1).content);
  assert.equal(result.status, "out for delivery");
  assert.equal(result.total, "₹1,348");
  assert.match(result.timeline.at(-1), /out for delivery \(Rider: Amit\)/);
});

test("an order that isn't the shopper's, or a made-up number, is answered without guessing", async () => {
  script = [calls("get_order", { order_no: "99999" }), says("I can't find that order.")];
  await reply(claude, me, catalogue, [{ role: "user", text: "Where is PKD99999?" }]);
  assert.equal(toolResult(1).content, "No order PKD99999 on this shopper's account.");

  script = [calls("get_order", { order_no: "'; drop table orders" }), says("That doesn't look like an order number.")];
  await reply(claude, me, catalogue, [{ role: "user", text: "Order '; drop table orders" }]);
  assert.match(toolResult(3).content, /^Error/);
  assert.equal(queries.length, 1, "a bad number never reaches the database");
});

test("credits, pincodes, stock and sizes come from the shop's data", async () => {
  rows.wallets = { balance_paise: 30000 };
  rows.wallet_entries = [{ amount_paise: 30000, note: "Welcome credits", created_at: "2026-12-15T10:00:00Z" }];
  script = [calls("get_my_credits", {}), calls("check_pincode", { pincode: "411 045" }), calls("check_stock", { tee: "Athena" }), calls("suggest_size", { chest_inches: 40 }), says("Done.")];
  await reply(claude, me, catalogue, [{ role: "user", text: "Tell me things" }]);
  assert.match(toolResult(1).content, /"balance":"₹300"/);
  assert.match(toolResult(2).content, /^Yes: Baner/);
  assert.equal(toolResult(3).content, "Athena Tee: in stock in M. Page: /product/athena");
  assert.match(toolResult(4).content, /^(S|M|L|XL|XXL)\b/);
});

test("Claude is told the shop's rules and given only tools that read", async () => {
  script = [says("Hi!")];
  await reply(claude, me, catalogue, [{ role: "user", text: "hi" }]);
  const [req] = requests;
  assert.deepEqual(req.tools.map((t) => t.name).sort(), ["check_pincode", "check_stock", "get_my_credits", "get_order", "list_my_orders", "suggest_size"]);
  assert.match(req.system, /can.t cancel or change an order, issue a refund or give credits.*Talk to a person/);
  assert.match(req.system, /Delivery costs ₹49, and is free on orders of ₹499 or more/);
  assert.match(req.system, /PICKD10/);
  assert.equal(req.model, "claude-opus-5-5");
});

test("a declined or empty answer becomes a polite apology", async () => {
  script = [Object.assign(says(""), { stop: "refusal" })];
  assert.equal(await reply(claude, me, catalogue, [{ role: "user", text: "x" }]), "Sorry, I can't help with that here.");
  script = [[]];
  assert.equal(await reply(claude, me, catalogue, [{ role: "user", text: "x" }]), "Sorry, I can't help with that here.");
});
