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
const place = (user, addr, { pay = "upi", coupon = null, key = randomUUID() } = {}) =>
  rows("select * from public.place_order($1, $2, $3, $4, $5)", [user, addr, pay, key, coupon]).then((r) => r[0]);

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
  assert.equal((await place(A, addr, { coupon: "FIRST100" })).total_paise, 119900);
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
  const { totals } = await import("../lib/totals.ts");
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
    await db.query("delete from orders"); await db.query("delete from bag_items");
    const lines = new Map(Array.from({ length: 1 + pick(4) }, () => [pick(all.length), 1 + pick(5)]));
    for (const [n, qty] of lines) await db.query("insert into bag_items (user_id, variant_id, quantity) values ($1, $2, $3)", [A, all[n].id, qty]);
    const coupon = coupons[pick(coupons.length)], pay = ["upi", "card", "cod"][pick(3)];
    const t = totals([...lines].map(([n, qty]) => ({ ...all[n], qty })), coupon, fees, 6.4, pay);
    if (t.couponShort) continue;
    const o = await place(A, addr, { pay, coupon: coupon?.code ?? null });
    assert.deepEqual([o.total_paise, o.coupon_paise, o.delivery_paise, o.eta_minutes], [t.total, t.coupon, t.delivery, t.eta]);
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
