// Runs the real migration and seed in an in-memory Postgres. Run: npm test
import { test, before, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const dir = new URL("../supabase/", import.meta.url);
const db = new PGlite();
const A = "user_shopperA", B = "user_shopperB";

before(async () => {
  // What Supabase provides before our migration runs, including its open default grants
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create function auth.jwt() returns jsonb language sql stable as
      $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    grant usage on schema public, auth to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;`);
  for (const f of readdirSync(new URL("migrations/", dir)).sort())
    await db.exec(readFileSync(new URL(`migrations/${f}`, dir), "utf8"));
  await db.exec(readFileSync(new URL("seed.sql", dir), "utf8"));
});
beforeEach(() => db.exec("begin"));
afterEach(() => db.exec("rollback; reset role"));

const as = async (role, user) => {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claims', $1, true)", [user ? JSON.stringify({ sub: user, role }) : ""]);
  await db.exec(`set local role ${role}`);
};
const rows = async (sql, p) => (await db.query(sql, p)).rows;
const refuses = async (re, sql, p) => {
  await db.exec("savepoint s");
  await assert.rejects(db.query(sql, p), re);
  await db.exec("rollback to s");
};
const variant = async (sku) => (await rows("select id, stock from public.product_variants where sku = $1", [sku]))[0];
async function shop(user, items, pin = "411038") {
  await as("service_role");
  for (const [sku, qty] of items) {
    await db.query("update public.product_variants set stock = 10 where sku = $1", [sku]);
    await db.query("insert into public.bag_items (user_id, variant_id, quantity) values ($1, $2, $3)", [user, (await variant(sku)).id, qty]);
  }
  return (await rows(`insert into public.addresses (user_id, full_name, phone, line1, line2, pincode)
    values ($1, 'Test Shopper', '9876543210', 'Flat 1', 'Main Road', $2) returning id`, [user, pin]))[0].id;
}
const place = (user, addr, { pay = "upi", coupon = null, key = randomUUID(), credits = false } = {}) =>
  rows("select * from public.place_order($1, $2, $3, $4, $5, $6)", [user, addr, pay, key, coupon, credits]).then((r) => r[0]);

test("the whole demo catalogue is loaded and every photo exists", async () => {
  const [c] = await rows(`select (select count(*)::int from products) p, (select count(*)::int from product_variants) v,
    (select count(*)::int from service_areas) s`);
  assert.deepEqual(c, { p: 18, v: 90, s: 70 });
  for (const { path } of await rows("select path from product_images"))
    assert.ok(existsSync(new URL(`../../assets/${path}`, import.meta.url)), path);
});

test("visitors see only active products and no private tables", async () => {
  await db.exec("update products set status = 'draft' where slug = 'athena'");
  await as("anon");
  assert.equal((await rows("select id from products")).length, 17);
  assert.equal((await rows("select id from product_variants")).length, 85);
  for (const t of ["orders", "addresses", "bag_items", "profiles", "user_roles", "brand_members", "coupons"])
    await refuses(/permission denied/, `select * from public.${t}`);
});

test("shoppers cannot see or change each other's data", async () => {
  const addr = await shop(A, [["CEL-ATHENA-BLK-M", 1]]);
  await place(A, addr);
  await as("authenticated", B);
  for (const t of ["orders", "order_items", "order_events", "addresses"])
    assert.equal((await rows(`select * from public.${t}`)).length, 0, t);
  await refuses(/row-level security/, `insert into addresses (user_id, full_name, phone, line1, line2, pincode)
    values ('${A}', 'x', '9876543210', 'x', 'x', '411038')`);
  await as("authenticated", A);
  assert.equal((await rows("select * from orders")).length, 1);
  assert.equal((await rows("select * from order_items")).length, 1);
  await refuses(/row-level security/, `update addresses set user_id = '${B}'`);
});

test("shoppers cannot change prices, stock, orders or their own role", async () => {
  await as("authenticated", A);
  await refuses(/permission denied/, "update products set price_paise = 100");
  await refuses(/permission denied/, "update product_variants set stock = 999");
  await refuses(/permission denied/, "update orders set total_paise = 1");
  await refuses(/permission denied/, `insert into user_roles values ('${A}', 'admin')`);
  await refuses(/permission denied/, "select public.place_order($1, 1, 'upi', $2)", [A, randomUUID()]);
});

test("an order uses database prices, takes stock and empties the bag", async () => {
  const addr = await shop(A, [["CEL-ATHENA-BLK-M", 2], ["CEL-GODS-PLAN-WHT-L", 1]]);
  const o = await place(A, addr, { pay: "cod", coupon: "pickd10" });
  // 2 x 1299 + 899 = 3497; 10% is capped at 300; free delivery; COD fee 29
  assert.equal(o.subtotal_paise, 349700);
  assert.equal(o.coupon_paise, 30000);
  assert.equal(o.delivery_paise, 0);
  assert.equal(o.total_paise, 322600);
  assert.equal(o.eta_minutes, 39); // Athena 33 min + 6 km to Kothrud
  assert.equal((await variant("CEL-ATHENA-BLK-M")).stock, 8);
  assert.equal((await rows("select * from bag_items where user_id = $1", [A])).length, 0);
});

test("a double tap makes one order and takes stock once", async () => {
  const addr = await shop(A, [["CEL-ATHENA-BLK-M", 1]]);
  const key = randomUUID();
  const [x, y] = [await place(A, addr, { key }), await place(A, addr, { key })];
  assert.equal(x.id, y.id);
  assert.equal((await variant("CEL-ATHENA-BLK-M")).stock, 9);
});

test("bad orders are refused and change nothing", async () => {
  const addr = await shop(A, [["CEL-ATHENA-BLK-M", 3]]);
  const call = (user, a, pay, coupon = null) =>
    ["select public.place_order($1, $2, $3, $4, $5)", [user, a, pay, randomUUID(), coupon]];
  await refuses(/ADDRESS_NOT_SERVED/, ...call(B, addr, "upi")); // someone else's address
  await refuses(/COUPON_NOT_VALID/, ...call(A, addr, "upi", "FREE"));
  await refuses(/PAYMENT_METHOD_UNAVAILABLE/, ...call(A, addr, "barter"));
  await db.exec("update product_variants set stock = 2 where sku = 'CEL-ATHENA-BLK-M'");
  await refuses(/OUT_OF_STOCK/, ...call(A, addr, "upi"));
  assert.equal((await variant("CEL-ATHENA-BLK-M")).stock, 2);
  await db.exec("delete from bag_items");
  await refuses(/BAG_EMPTY/, ...call(A, addr, "upi"));
});

test("the first-order coupon works once", async () => {
  const addr = await shop(A, [["CEL-ATHENA-BLK-M", 1]]);
  const first = await place(A, addr, { coupon: "FIRST100" });
  assert.equal(first.total_paise, 119900);
  await pay(first);
  await shop(A, [["CEL-ATHENA-BLK-M", 1]]);
  await refuses(/COUPON_NOT_VALID/, "select public.place_order($1, $2, 'upi', $3, 'FIRST100')", [A, addr, randomUUID()]);
});

test("the delivery fee applies below the free-delivery amount", async () => {
  const addr = await shop(A, [["CEL-GODS-PLAN-WHT-L", 1]]);
  await db.exec("update products set price_paise = 39900 where slug = 'gods-plan'");
  const o = await place(A, addr);
  assert.equal(o.delivery_paise, 4900);
  assert.equal(o.total_paise, 44800);
});

test("addresses outside the delivery area are refused", async () => {
  await as("authenticated", A);
  await refuses(/foreign key/, `insert into addresses (full_name, phone, line1, line2, pincode)
    values ('x', '9876543210', 'x', 'x', '560102')`);
});

test("the total shown in the bag always equals the total the database charges", async () => {
  const { totals, withCredits } = await import("../lib/totals.ts");
  const { toCoupon, toFees } = await import("../lib/rows.ts");
  const addr = await shop(A, []);
  await db.exec(`insert into coupons (code, description, percent_off) values ('ODD7', 'test', 7);
    insert into coupons (code, description, flat_off_paise) values ('BIG', 'test', 500000);
    update products set price_paise = 12345 where slug = 'gods-plan'`);
  const fees = toFees((await rows("select * from store_settings"))[0]);
  const coupons = [null, ...(await rows("select * from coupons")).map(toCoupon)];
  const all = await rows(`select v.id, p.price_paise price, p.mrp_paise mrp, p.base_minutes "baseMinutes"
    from product_variants v join products p on p.id = v.product_id order by v.id`);
  await db.exec("update product_variants set stock = 10000");
  let seed = 7; const pick = (n) => (seed = (seed * 48271) % 2147483647) % n;
  let checked = 0;
  for (let i = 0; i < 150; i++) {
    await db.query("delete from wallet_entries"); await db.query("delete from wallets");
    await db.query("delete from orders"); await db.query("delete from bag_items");
    const lines = new Map(Array.from({ length: 1 + pick(4) }, () => [pick(all.length), 1 + pick(5)]));
    for (const [n, qty] of lines) await db.query("insert into bag_items (user_id, variant_id, quantity) values ($1, $2, $3)", [A, all[n].id, qty]);
    const coupon = coupons[pick(coupons.length)], pay = ["upi", "card", "cod"][pick(3)];
    const t = totals([...lines].map(([n, qty]) => ({ ...all[n], qty })), coupon, fees, 6.4, pay);
    if (t.couponShort) continue;
    // Sometimes with credits: none, a little, or more than enough
    const balance = [0, 0, 5000, 100000, 2000000][pick(5)], credits = balance > 0 && pick(4) > 0;
    if (balance) await db.query("insert into wallets (user_id, balance_paise) values ($1, $2)", [A, balance]);
    const c = withCredits(t, credits ? balance : 0);
    const o = await place(A, addr, { pay, coupon: coupon?.code ?? null, credits });
    assert.deepEqual([o.total_paise, o.credits_paise, o.coupon_paise, o.delivery_paise, o.eta_minutes], [c.total, c.credits, t.coupon, t.delivery, t.eta]);
    checked++;
  }
  assert.ok(checked > 80, `${checked} bags compared`);
});

test("each role can do its own job and nothing more", async () => {
  const { can } = await import("../lib/roles.ts");
  const who = {
    customer: { roles: [], brands: [] }, rider: { roles: ["rider"], brands: [] }, staff: { roles: ["staff"], brands: [] }, admin: { roles: ["admin"], brands: [] },
    owner: { roles: [], brands: [{ id: 1, role: "owner" }] }, editor: { roles: [], brands: [{ id: 1, role: "editor" }] },
  };
  const needs = { admin: "admin", staff: "staff", rider: "rider", brand1: { brand: 1 }, own1: { brand: 1, owner: true }, brand2: { brand: 2 } };
  const allowed = Object.fromEntries(Object.entries(who).map(([n, a]) => [n, Object.keys(needs).filter((k) => can(a, needs[k])).join(" ")]));
  assert.deepEqual(allowed, {
    customer: "", rider: "rider", staff: "staff brand1 brand2", admin: "admin staff rider brand1 own1 brand2", owner: "brand1 own1", editor: "brand1",
  });
});

test("nobody can give themselves a role or a brand", async () => {
  await as("authenticated", A);
  await refuses(/permission denied/, "insert into user_roles (user_id, role) values ($1, 'admin')", [A]);
  await refuses(/permission denied/, "insert into brand_members (brand_id, user_id, role) values (1, $1, 'owner')", [A]);
  await refuses(/permission denied/, "update brands set status = 'active'");
});

const held = async (sku) => (await rows("select stock, held from product_variants where sku = $1", [sku]))[0];
const hold = (user) => rows("select hold_stock($1) as until", [user]).then((r) => r[0].until);
const ATHENA = "CEL-ATHENA-BLK-M", HORSES = "CEL-HORSES-BLK-L";

test("a size held while someone pays can't be held or bought by anyone else", async () => {
  const a = await shop(A, [[ATHENA, 2]]), b = await shop(B, [[ATHENA, 1]]);
  await db.query("update product_variants set stock = 2 where sku = $1", [ATHENA]);
  const minutes = (new Date(await hold(A)) - Date.now()) / 60000;
  assert.ok(minutes > 9 && minutes <= 10.1, `${minutes}`);
  assert.deepEqual(await held(ATHENA), { stock: 2, held: 2 });
  await refuses(/OUT_OF_STOCK/, "select hold_stock($1)", [B]);
  await refuses(/OUT_OF_STOCK/, "select * from place_order($1, $2, 'upi', $3)", [B, b, randomUUID()]);
  await place(A, a); // the hold becomes the order
  assert.deepEqual(await held(ATHENA), { stock: 0, held: 0 });
  assert.equal((await rows("select * from stock_holds")).length, 0);
});

test("holding again follows the bag and never counts twice", async () => {
  await shop(A, [[ATHENA, 2], [HORSES, 1]]);
  await hold(A); await hold(A);
  assert.equal((await held(ATHENA)).held, 2);
  await db.query("update bag_items set quantity = 1 where user_id = $1 and variant_id = $2", [A, (await variant(ATHENA)).id]);
  await db.query("delete from bag_items where user_id = $1 and variant_id = $2", [A, (await variant(HORSES)).id]);
  await hold(A);
  assert.equal((await held(ATHENA)).held, 1);
  assert.equal((await held(HORSES)).held, 0);
  await db.query("select release_hold($1)", [A]);
  assert.equal((await held(ATHENA)).held, 0);
});

test("a hold is all or nothing, and an empty bag holds nothing", async () => {
  await shop(A, [[ATHENA, 1], [HORSES, 1]]);
  await db.query("update product_variants set stock = 0 where sku = $1", [HORSES]);
  await refuses(/OUT_OF_STOCK/, "select hold_stock($1)", [A]);
  assert.equal((await held(ATHENA)).held, 0);
  await refuses(/BAG_EMPTY/, "select hold_stock($1)", [B]);
});

test("an expired hold frees the size, with or without the clean-up job", async () => {
  await shop(A, [[ATHENA, 1]]); const b = await shop(B, [[ATHENA, 1]]);
  await db.query("update product_variants set stock = 1 where sku = $1", [ATHENA]);
  const expire = () => db.query("update stock_holds set expires_at = now() - interval '1 minute' where user_id = $1", [A]);
  await hold(A);
  assert.equal((await rows("select release_expired_holds() n"))[0].n, 0);
  await expire();
  assert.equal((await rows("select release_expired_holds() n"))[0].n, 1);
  assert.equal((await held(ATHENA)).held, 0);
  await hold(A); await expire();
  await place(B, b);
  assert.deepEqual(await held(ATHENA), { stock: 0, held: 0 });
});

test("visitors see how many are held but not who holds them, and can't hold stock themselves", async () => {
  for (const role of ["anon", "authenticated"]) {
    await as(role, A);
    assert.equal((await rows("select held from product_variants where sku = $1", [ATHENA])).length, 1);
    await refuses(/permission denied/, "select * from stock_holds");
    await refuses(/permission denied/, "select hold_stock($1)", [A]);
    await refuses(/permission denied/, "select release_hold($1)", [B]);
    await refuses(/permission denied/, "select release_expired_holds()");
  }
});

const pay = (o, id = `pay_${o.id}`, amount = o.total_paise, method = "upi") =>
  rows("select * from confirm_payment($1, $2, $3, $4)", [o.id, id, amount, method]).then((r) => r[0]);
const bagOf = (user) => rows("select quantity from bag_items where user_id = $1 order by variant_id", [user]).then((r) => r.map((x) => x.quantity));
const orderNow = (o) => rows("select status, payment_status, razorpay_payment_id from orders where id = $1", [o.id]).then((r) => r[0]);

test("an online order reserves stock, and is placed only when the exact amount is paid", async () => {
  const a = await shop(A, [[ATHENA, 2]]), before = (await held(ATHENA)).stock;
  const o = await place(A, a, { pay: "card" });
  assert.equal(o.status, "awaiting_payment");
  assert.equal((await held(ATHENA)).stock, before - 2);
  assert.deepEqual(await bagOf(A), [2], "the bag is kept until the payment arrives");
  await refuses(/WRONG_PAYMENT/, "select confirm_payment($1, 'pay_x', $2, 'upi')", [o.id, o.total_paise - 1]);
  const paid = await pay(o);
  assert.deepEqual([paid.status, paid.payment_status, paid.payment_method], ["placed", "paid", "upi"]);
  assert.deepEqual(await bagOf(A), []);
  await pay(o); await pay(o, "pay_other"); // repeated messages change nothing
  assert.equal((await orderNow(o)).razorpay_payment_id, `pay_${o.id}`);
  assert.equal((await held(ATHENA)).stock, before - 2);
  assert.equal((await rows("select * from order_events where order_id = $1", [o.id])).length, 2);
});

test("what was added to the bag while paying stays there", async () => {
  const a = await shop(A, [[ATHENA, 1]]), o = await place(A, a);
  await db.query("update bag_items set quantity = 3 where user_id = $1", [A]);
  await db.query("insert into bag_items (user_id, variant_id, quantity) values ($1, $2, 1)", [A, (await variant(HORSES)).id]);
  await pay(o);
  assert.deepEqual((await bagOf(A)).sort(), [1, 2]);
});

test("an unfinished payment gives the stock back once, and paying late is owed a refund", async () => {
  const a = await shop(A, [[ATHENA, 2]]), before = (await held(ATHENA)).stock, o = await place(A, a);
  const tidy = () => rows("select cancel_unpaid_orders() n").then((r) => r[0].n);
  assert.equal(await tidy(), 0, "not before its time is up");
  await db.query("update orders set pay_by = now() - interval '1 minute' where id = $1", [o.id]);
  assert.equal(await tidy(), 1); assert.equal(await tidy(), 0);
  assert.equal((await held(ATHENA)).stock, before);
  assert.deepEqual(await bagOf(A), [2]);
  assert.deepEqual([(await orderNow(o)).status, (await orderNow(o)).payment_status], ["cancelled", "failed"]);
  const late = await pay(o);
  assert.deepEqual([late.status, late.payment_status], ["cancelled", "paid"]);
  assert.equal((await held(ATHENA)).stock, before);
  await db.query("select record_refund($1, 'rfnd_1')", [o.id]); await db.query("select record_refund($1, 'rfnd_2')", [o.id]);
  assert.equal((await orderNow(o)).payment_status, "refunded");
  assert.equal((await rows("select * from order_events where order_id = $1 and status = 'refunded'", [o.id])).length, 1);
});

test("a first-order coupon can be used again after an unfinished payment", async () => {
  const a = await shop(A, [[ATHENA, 1]]), o = await place(A, a, { coupon: "FIRST100" });
  await refuses(/COUPON_NOT_VALID/, "select place_order($1, $2, 'upi', $3, 'FIRST100')", [A, a, randomUUID()]);
  await refuses(/orders_one_unpaid_idx/, "select place_order($1, $2, 'upi', $3)", [A, a, randomUUID()]);
  await db.query("select close_orders(array[$1::uuid], array['awaiting_payment'], 'x')", [o.id]);
  assert.equal((await place(A, a, { coupon: "FIRST100" })).coupon_code, "FIRST100");
});

test("staff can cancel a paid order, but not one that has left", async () => {
  const a = await shop(A, [[ATHENA, 1]]), before = (await held(ATHENA)).stock, o = await place(A, a);
  await pay(o);
  const cancel = () => rows("select close_orders(array[$1::uuid], array['placed', 'packed'], 'x') n", [o.id]).then((r) => r[0].n);
  await db.query("update orders set status = 'picked_up' where id = $1", [o.id]);
  assert.equal(await cancel(), 0);
  await db.query("update orders set status = 'packed' where id = $1", [o.id]);
  assert.equal(await cancel(), 1);
  assert.deepEqual([(await orderNow(o)).status, (await orderNow(o)).payment_status], ["cancelled", "paid"]);
  assert.equal((await held(ATHENA)).stock, before);
});

test("shoppers can't mark an order paid, refunded or cancelled", async () => {
  const id = randomUUID();
  for (const role of ["anon", "authenticated"]) {
    await as(role, A);
    await refuses(/permission denied/, "select confirm_payment($1, 'p', 1, 'upi')", [id]);
    await refuses(/permission denied/, "select record_refund($1, 'r')", [id]);
    await refuses(/permission denied/, "select close_orders(array[$1::uuid], array['placed'], 'x')", [id]);
    await refuses(/permission denied/, "select cancel_unpaid_orders()");
  }
});

const review = (user, { slug = "athena", rating = 5, body = "Great print", name = "Asha" } = {}) =>
  rows("select public.submit_review($1, $2, $3, $4, $5)", [user, slug, rating, body, name]);
const deliver = async (user) => {
  const o = await place(user, await shop(user, [["CEL-ATHENA-BLK-M", 1]]), { pay: "cod" });
  await db.query("update public.orders set status = 'delivered' where id = $1", [o.id]);
  return o;
};

test("only someone whose order was delivered can review, and only that tee", async () => {
  const o = await place(A, await shop(A, [["CEL-ATHENA-BLK-M", 1]]), { pay: "cod" });
  for (const status of ["placed", "picked_up", "cancelled"]) {
    await db.query("update public.orders set status = $2 where id = $1", [o.id, status]);
    await refuses(/NOT_A_BUYER/, "select public.submit_review($1, 'athena', 5, '', 'Asha')", [A]);
  }
  await db.query("update public.orders set status = 'delivered' where id = $1", [o.id]);
  await review(A);
  await refuses(/NOT_A_BUYER/, "select public.submit_review($1, 'athena', 5, '', 'Bo')", [B]);
  await refuses(/NOT_A_BUYER/, "select public.submit_review($1, 'renaissance', 5, '', 'Asha')", [A]);
  for (const bad of [0, 6]) await refuses(/check constraint/, "select public.submit_review($1, 'athena', $2, '', 'Asha')", [A, bad]);
  await refuses(/check constraint/, "select public.submit_review($1, 'athena', 5, '', '  ')", [A]);
});

test("a review is public only after approval, and an edit hides it again", async () => {
  await deliver(A); await review(A, { rating: 4 });
  const [first] = await rows("select id, size, status, brand_id from public.reviews");
  assert.equal(first.status, "pending"); assert.equal(first.size, "M"); assert.ok(first.brand_id);
  const seen = async () => { await as("anon"); const n = (await rows("select id, body, author_name from public.reviews")).length, r = await rows("select average::float, total from public.product_ratings where slug = 'athena'"); await as("service_role"); return [n, r]; };
  assert.deepEqual(await seen(), [0, []]);
  await db.query("update public.reviews set status = 'approved' where id = $1", [first.id]);
  assert.deepEqual(await seen(), [1, [{ average: 4, total: 1 }]]);
  await review(A, { body: "  ", rating: 2 });
  assert.deepEqual(await seen(), [0, []]);
  const all = await rows("select id, body, rating from public.reviews");
  assert.equal(all.length, 1); assert.equal(all[0].body, null); assert.notEqual(all[0].id, first.id);
});

test("shoppers cannot write or approve reviews themselves, or see who wrote one", async () => {
  await deliver(A); await review(A); await db.exec("update public.reviews set status = 'approved'");
  for (const role of ["anon", "authenticated"]) {
    await as(role, role === "authenticated" ? A : null);
    for (const sql of ["select user_id from public.reviews", "select status from public.reviews", "select * from public.reviews", "update public.reviews set rating = 5",
      "delete from public.reviews", "insert into public.reviews (user_id, product_id, brand_id, size, rating, author_name) values ('x', 1, 1, 'M', 5, 'x')", "select public.submit_review('user_shopperA', 'athena', 5, '', 'x')"])
      await refuses(/permission denied/, sql);
  }
});

// ---------- pickd credits ----------
const give = (user, paise, note = "Sorry for the wait") =>
  rows("select give_credits($1, $2, $3, 'user_staff') b", [user, paise, note]).then((r) => r[0].b);
const balanceOf = (user) => rows("select balance_paise b from wallets where user_id = $1", [user]).then((r) => r[0]?.b ?? 0);
const entriesOf = (user) => rows("select amount_paise, balance_after_paise, kind from wallet_entries where user_id = $1 order by id", [user])
  .then((r) => r.map((e) => [e.kind, e.amount_paise, e.balance_after_paise]));

test("credits pay part of an order, and only the rest is paid online", async () => {
  await give(A, 30000);
  const a = await shop(A, [[ATHENA, 1]]), o = await place(A, a, { pay: "card", credits: true });
  assert.deepEqual([o.status, o.payment_method, o.credits_paise], ["awaiting_payment", "card", 30000]);
  assert.equal(await balanceOf(A), 0);
  await refuses(/WRONG_PAYMENT/, "select confirm_payment($1, 'pay_x', $2, 'upi')", [o.id, o.total_paise]);
  const paid = await pay(o, undefined, o.total_paise - 30000);
  assert.deepEqual([paid.status, paid.payment_status], ["placed", "paid"]);
  assert.deepEqual(await entriesOf(A), [["given", 30000, 30000], ["spent", -30000, 0]]);
});

test("credits that cover the whole order place it at once, with no cash fee", async () => {
  await give(A, 500000);
  const a = await shop(A, [[ATHENA, 1]]), o = await place(A, a, { pay: "cod", credits: true });
  assert.deepEqual([o.status, o.payment_method, o.payment_status, o.cod_paise, o.credits_paise], ["placed", "credits", "paid", 0, o.total_paise]);
  assert.ok(o.paid_at && !o.pay_by);
  assert.deepEqual(await bagOf(A), []);
  assert.equal(await balanceOf(A), 500000 - o.total_paise);
});

test("credits are only used when asked, and an empty balance changes nothing", async () => {
  await give(A, 30000);
  const a = await shop(A, [[ATHENA, 1]]), o = await place(A, a, { pay: "cod" });
  assert.deepEqual([o.credits_paise, o.payment_method], [0, "cod"]);
  assert.equal(await balanceOf(A), 30000);
  const b = await shop(B, [[HORSES, 1]]), p = await place(B, b, { pay: "upi", credits: true });
  assert.deepEqual([p.credits_paise, p.status], [0, "awaiting_payment"]);
});

test("cancelling gives the credits back, and an order paid only with credits owes nothing more", async () => {
  await give(A, 500000);
  const a = await shop(A, [[ATHENA, 1]]), o = await place(A, a, { pay: "upi", credits: true });
  assert.equal(await db.query("select close_orders(array[$1::uuid], array['placed'], 'x')", [o.id]).then(() => balanceOf(A)), 500000);
  assert.deepEqual((await rows("select status, payment_status from orders where id = $1", [o.id]))[0], { status: "cancelled", payment_status: "refunded" });
  assert.deepEqual((await entriesOf(A)).map((e) => e[0]), ["given", "spent", "returned"]);
  // Cancelling twice returns nothing twice
  await db.query("select close_orders(array[$1::uuid], array['placed', 'cancelled'], 'x')", [o.id]);
  assert.equal((await entriesOf(A)).length, 3);
});

test("credits come back when an online payment is never finished", async () => {
  await give(A, 30000);
  const a = await shop(A, [[ATHENA, 1]]), o = await place(A, a, { credits: true });
  await db.query("update orders set pay_by = now() - interval '1 minute' where id = $1", [o.id]);
  await db.query("select cancel_unpaid_orders()");
  assert.equal(await balanceOf(A), 30000);
  assert.equal((await orderNow(o)).payment_status, "failed");
});

test("credits can't go below zero, and bad gifts are refused", async () => {
  for (const [paise, note] of [[0, "Thanks"], [50, "Thanks"], [500001, "Thanks"], [1000, ""], [1000, "  "]])
    await refuses(/CREDITS_NOT_VALID/, "select give_credits($1, $2, $3, 'user_staff')", [A, paise, note]);
  await refuses(/CREDITS_NOT_VALID/, "select give_credits('', 1000, 'Thanks', 'user_staff')");
  await give(A, 1000);
  await refuses(/NOT_ENOUGH_CREDITS/, "select move_credits($1, -1001, 'spent', 'x', null, null)", [A]);
  await refuses(/balance_paise_check|violates check/, "update wallets set balance_paise = -1 where user_id = $1", [A]);
  assert.equal(await balanceOf(A), 1000);
});

test("shoppers see only their own credits and can't give, move or change any", async () => {
  await give(A, 1000); await give(B, 2000);
  await as("authenticated", A);
  assert.deepEqual(await rows("select user_id, balance_paise from wallets"), [{ user_id: A, balance_paise: 1000 }]);
  assert.deepEqual((await rows("select user_id from wallet_entries")).map((r) => r.user_id), [A]);
  await refuses(/permission denied/, "update wallets set balance_paise = 999999");
  await refuses(/permission denied/, "insert into wallet_entries (user_id, amount_paise, balance_after_paise, kind, note) values ($1, 5, 5, 'given', 'x')", [A]);
  await refuses(/permission denied/, "select give_credits($1, 1000, 'Free money', $1)", [A]);
  await refuses(/permission denied/, "select move_credits($1, 1000, 'given', 'x', null, null)", [A]);
  await refuses(/permission denied/, "select place_order($1, 1, 'upi', $2, null, true)", [A, randomUUID()]);
  await as("anon");
  await refuses(/permission denied/, "select * from wallets");
  await refuses(/permission denied/, "select * from wallet_entries");
});

// ---------- Recommendations ----------
const ranking = () => rows("select * from public.ranked_products()");
const rankOf = async (slug) => (await ranking()).findIndex((r) => r.slug === slug);
const view = (slug, times = 1) => Promise.all(Array.from({ length: times }, () => db.query("select public.record_view($1)", [slug])));

// Every size of every tee in stock, so only the activity in each test differs
const level = async () => { await as("service_role"); await db.exec("update product_variants set stock = 10"); };
const skuOf = async (slug) => (await rows("select v.sku from product_variants v join products p on p.id = v.product_id where p.slug = $1 order by v.position limit 1", [slug]))[0].sku;

test("with no activity, tees rank by how many sizes are left, and sold-out tees go last", async () => {
  await level();
  assert.equal(new Set((await ranking()).map((x) => x.score)).size, 1, "all level");
  await db.query("update product_variants set stock = 0 where sku like 'CEL-ATHENA-%'");
  await db.query("update product_variants set stock = 0 where sku = $1", [await skuOf("horses")]);
  const r = await ranking();
  assert.equal(r.at(-1).slug, "athena");
  assert.equal(Number(r.at(-1).score), 0);
  assert.equal(r.at(-2).slug, "horses", "one size sold out");
});

test("views, sales and good reviews each move a tee up", async () => {
  await level();
  await view("horses", 5);
  assert.equal(await rankOf("horses"), 0, "most viewed");
  const addr = await shop(A, [[await skuOf("athena"), 1]]);
  await place(A, addr, { pay: "cod" });
  await as("service_role");
  assert.equal(await rankOf("athena"), 0, "a sale counts for more than a few views");
  assert.equal(await rankOf("horses"), 1);
  await db.query(`insert into reviews (user_id, product_id, brand_id, size, rating, author_name, status)
    select 'u' || g, p.id, p.brand_id, 'M', 5, 'Fan', 'approved' from products p, generate_series(1, 4) g where p.slug = 'chamomile'`);
  const r = await ranking();
  assert.equal(r[2].slug, "chamomile", "well rated beats unrated");
  assert.equal(Number(r[2].rating), 4.57, "4 five-star reviews, pulled towards 4");
});

test("cancelled and unpaid orders don't count as sales, and old ones fade out", async () => {
  const sku = "CEL-ATHENA-BLK-M";
  const addr = await shop(A, [[sku, 2]]);
  const o = await place(A, addr, { pay: "card" });
  await as("service_role");
  assert.equal(o.status, "awaiting_payment");
  assert.equal((await ranking()).find((r) => r.slug === "athena").sold, 0, "unpaid");
  await db.query("update orders set status = 'placed' where id = $1", [o.id]);
  assert.equal((await ranking()).find((r) => r.slug === "athena").sold, 2);
  assert.equal((await rows("select * from ranked_products(now() + interval '31 days')")).find((r) => r.slug === "athena").sold, 0, "older than 30 days");
  await db.query("update orders set status = 'cancelled' where id = $1", [o.id]);
  assert.equal((await ranking()).find((r) => r.slug === "athena").sold, 0, "cancelled");
});

test("views are counted per day, unknown tees are ignored, and shoppers can't count or read them", async () => {
  await as("service_role");
  await view("athena", 3); await view("no-such-tee");
  assert.deepEqual(await rows("select v.views from product_views v join products p on p.id = v.product_id"), [{ views: 3 }]);
  assert.equal((await rows("select * from ranked_products(now() + interval '15 days')")).find((r) => r.slug === "athena").views, 0, "older than 14 days");
  for (const role of ["anon", "authenticated"]) {
    await as(role, role === "anon" ? null : A);
    await refuses(/permission denied/, "select public.record_view('athena')");
    await refuses(/permission denied/, "select * from public.ranked_products()");
    await refuses(/permission denied/, "select * from public.product_views");
  }
});

test("each shopper gets a daily allowance of chat messages, and only the server can use it", async () => {
  await as("service_role");
  const use = (user) => rows("select public.use_chat_message($1, 3) ok", [user]).then((r) => r[0].ok);
  assert.deepEqual([await use(A), await use(A), await use(A), await use(A), await use(A)], [true, true, true, false, false]);
  assert.equal(await use(B), true, "one shopper's messages don't use up another's");
  assert.deepEqual(await rows("select messages from chat_usage where user_id = $1", [A]), [{ messages: 3 }]);
  await db.query("update chat_usage set day = day - 1 where user_id = $1", [A]);
  assert.equal(await use(A), true, "a new day starts a new allowance");
  for (const role of ["anon", "authenticated"]) {
    await as(role, A);
    await refuses(/permission denied/, "select public.use_chat_message($1, 1000)", [A]);
    await refuses(/permission denied/, "select * from chat_usage");
  }
});

test("shoppers ask for a call back about their own orders, at most 2 open at once", async () => {
  const addr = await shop(A, [["CEL-ATHENA-BLK-M", 1]]);
  const { order_no } = await place(A, addr, { pay: "cod" });
  await as("service_role");
  const ask = (user, no, msg = "Where is it?") => rows("select public.request_callback($1, $2, '9876543210', 'order', $3, null) id", [user, no, msg]).then((r) => r[0].id);
  const first = await ask(A, order_no);
  await refuses(/ORDER_NOT_FOUND/, "select public.request_callback($1, $2, '9876543210', 'order', 'Hi there', null)", [B, order_no]);
  await refuses(/violates check/, "select public.request_callback($1, null, '12345', 'order', 'Hi there', null)", [A]);
  await ask(A, null, "A question");
  await refuses(/TOO_MANY_OPEN/, "select public.request_callback($1, null, '9876543210', 'other', 'Third', null)", [A]);
  assert.ok(await ask(B, null), "another shopper isn't held back");
  await db.query("update support_requests set status = 'done' where id = $1", [first]);
  assert.ok(await ask(A, null, "Once one is closed, another is allowed"));

  await as("authenticated", B);
  assert.deepEqual((await rows("select user_id from support_requests")).map((r) => r.user_id), [B], "shoppers see only their own");
  await refuses(/permission denied/, "update support_requests set status = 'done'");
  await refuses(/permission denied/, "insert into support_requests (user_id, phone, topic, message) values ($1, '9876543210', 'other', 'hi there')", [B]);
  await refuses(/permission denied/, "select public.request_callback($1, null, '9876543210', 'other', 'Hi there', null)", [B]);
});

test("brand applications: checked by the database, one waiting per person, approval makes the brand and its owner", async () => {
  await as("service_role");
  const app = (user, gstin = "27AAPFU0939F1ZV", pan = "AAPFU0939F", extra = "") => db.query(`insert into brand_applications
    (user_id, brand_name, legal_name, pan, gstin, contact_name, contact_phone, contact_email, pickup_line1, pickup_line2, pickup_pincode, about, gst_doc, authorised)
    values ($1, 'Urban Tee', 'Urban Tee LLP', $3, $2, 'Asha', '9876543210', 'asha@example.com', 'Shop 4, Lane 2', 'Baner Road', '411045',
            'Graphic tees made in Pune${extra}', 'applications/x/1.pdf', true) returning id`, [user, gstin, pan]).then((r) => r.rows[0].id);
  await refuses(/violates check/, "insert into brand_applications (user_id, brand_name, legal_name, pan, gstin, contact_name, contact_phone, contact_email, pickup_line1, pickup_line2, pickup_pincode, about, gst_doc, authorised) values ('u', 'Urban Tee', 'Urban Tee LLP', 'AAPFU0939G', '27AAPFU0939F1ZV', 'Asha', '9876543210', 'a@b.co', 'Shop 4', 'Baner', '411045', 'Graphic tees made in Pune', 'applications/x', true)");
  await refuses(/violates foreign key/, "insert into brand_applications (user_id, brand_name, legal_name, pan, gstin, contact_name, contact_phone, contact_email, pickup_line1, pickup_line2, pickup_pincode, about, gst_doc, authorised) values ('u', 'Urban Tee', 'Urban Tee LLP', 'AAPFU0939F', '27AAPFU0939F1ZV', 'Asha', '9876543210', 'a@b.co', 'Shop 4', 'Baner', '110001', 'Graphic tees made in Pune', 'applications/x', true)");

  const first = await app(A);
  const fails = async (re, run, why) => { await db.exec("savepoint s"); await assert.rejects(run(), re, why); await db.exec("rollback to s"); };
  await fails(/brand_applications_one_open/, () => app(A, "29AAGCB7383J1Z4", "AAGCB7383J"), "one waiting application per person");
  await fails(/brand_applications_one_gstin/, () => app(B), "the same business can't apply twice at once");

  const brand = (await rows("select public.approve_brand_application($1, 'urban-tee', 'UTE', 'staff') id", [first]))[0].id;
  assert.deepEqual(await rows("select slug, name, status from brands where id = $1", [brand]), [{ slug: "urban-tee", name: "Urban Tee", status: "active" }]);
  assert.deepEqual(await rows("select user_id, role from brand_members where brand_id = $1", [brand]), [{ user_id: A, role: "owner" }]);
  await refuses(/APPLICATION_NOT_WAITING/, "select public.approve_brand_application($1, 'other', 'OTH', 'staff')", [first]);
  const second = await app(B, "29AAGCB7383J1Z4", "AAGCB7383J");
  await refuses(/BRAND_TAKEN/, "select public.approve_brand_application($1, 'urban-tee', 'XYZ', 'staff')", [second]);
  await refuses(/violates check/, "update brand_applications set status = 'rejected' where id = $1", [second]);
  await db.query("update brand_applications set status = 'rejected', reject_reason = 'GST is cancelled' where id = $1", [second]);
  assert.ok(await app(B, "29AAGCB7383J1Z4", "AAGCB7383J"), "after a rejection they can apply again");

  await as("authenticated", B);
  assert.deepEqual((await rows("select user_id from brand_applications")).map((r) => r.user_id), [B, B], "applicants see only their own");
  await refuses(/permission denied/, "update brand_applications set status = 'approved'");
  await refuses(/permission denied/, "select public.approve_brand_application(1, 'x', 'XX', 'me')");
});

test("brand products: saved in one step, checked, and hidden from shoppers until approved", async () => {
  await as("service_role");
  const brand = (await rows("insert into brands (slug, name, sku_prefix, status) values ('urban', 'Urban', 'URB', 'active') returning id"))[0].id;
  const base = { slug: "urban-moon", name: "Moon", colour: "Black", print_side: "back", details: { intro: "A tee" }, price: 99900, mrp: 99900,
    status: "in_review", design_source: "own", rights_by: A, sku_prefix: "URB",
    sizes: [{ size: "M", stock: 5 }, { size: "L", stock: 0 }], images: [{ side: "front", path: "brands/1/a.jpg" }] };
  const save = (id, p) => rows("select public.save_brand_product($1, $2, $3) id", [brand, id, JSON.stringify(p)]).then((r) => r[0].id);

  const id = await save(null, base);
  assert.deepEqual(await rows("select status, design_source, submitted_at is not null sent from products where id = $1", [id]), [{ status: "in_review", design_source: "own", sent: true }]);
  assert.deepEqual((await rows("select sku, stock from product_variants where product_id = $1 order by position", [id])), [{ sku: `URB-${id}-M`, stock: 5 }, { sku: `URB-${id}-L`, stock: 0 }]);

  await as("anon");
  assert.equal((await rows("select 1 from products where id = $1", [id])).length, 0, "shoppers can't see it while in review");
  await as("service_role");

  // Edits replace sizes; images kept when not sent
  await save(id, { ...base, sizes: [{ size: "S", stock: 3 }], images: null });
  assert.deepEqual(await rows("select size from product_variants where product_id = $1", [id]), [{ size: "S" }]);
  assert.equal((await rows("select 1 from product_images where product_id = $1", [id])).length, 1);

  const fail = async (re, run) => { await db.exec("savepoint p"); await assert.rejects(run(), re); await db.exec("rollback to p"); };
  await fail(/products_licence_given/, () => save(null, { ...base, slug: "urban-lic", design_source: "licensed" }));
  await fail(/products_rights_given/, () => save(null, { ...base, slug: "urban-none", design_source: null }));
  await fail(/PRODUCT_NOT_FOUND/, () => rows("select public.save_brand_product(1, $1, $2)", [id, JSON.stringify(base)]));
  await fail(/products_rejected_note/, () => rows("update products set status = 'rejected' where id = $1", [id]));

  await db.query("update products set status = 'active' where id = $1", [id]);
  await fail(/PRODUCT_LOCKED/, () => save(id, base));
  await as("anon");
  assert.equal((await rows("select 1 from products where id = $1", [id])).length, 1, "on sale once approved");

  await as("authenticated", A);
  await refuses(/permission denied/, "select public.save_brand_product(1, null, '{}')");
  await refuses(/permission denied/, "select * from design_reports");
});
