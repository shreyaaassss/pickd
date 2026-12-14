// Marks an order as delivered, which lets the shopper review it. Porter will do this once it is connected.
//   npm run delivered -- PKD10009
import { createClient } from "@supabase/supabase-js";

const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;
const stop = (text) => { console.error(text); process.exit(1); };
if (!url || !key) stop("Keys are missing: run npm run check-env");
const number = process.argv[2]?.match(/^(?:PKD)?(\d+)$/i)?.[1] ?? stop("Use: npm run delivered -- PKD10009");
const db = createClient(url, key, { auth: { persistSession: false } });
const run = async (q) => { const { data, error } = await q; if (error) stop(`Database: ${error.message}`); return data; };

const [order] = await run(db.from("orders").update({ status: "delivered" }).eq("order_no", number).in("status", ["placed", "packed", "picked_up"]).select("id"));
if (!order) {
  const now = await run(db.from("orders").select("status").eq("order_no", number).maybeSingle());
  stop(now ? `PKD${number} is ${now.status.replace("_", " ")}, so nothing was changed.` : `There is no order PKD${number}`);
}
await run(db.from("order_events").insert({ order_id: order.id, status: "delivered", note: "Marked by pickd" }));
console.log(`PKD${number} is delivered. The shopper can now review it.`);
