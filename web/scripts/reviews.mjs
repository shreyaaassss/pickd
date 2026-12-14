// Check reviews before they appear on the site.
//   npm run reviews                  reviews waiting to be checked
//   npm run reviews -- approve 12    shows on the tee's page within about a minute
//   npm run reviews -- reject 12     hides it, also after it was approved
import { createClient } from "@supabase/supabase-js";

const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;
const stop = (text) => { console.error(text); process.exit(1); };
if (!url || !key) stop("Keys are missing: run npm run check-env");
const db = createClient(url, key, { auth: { persistSession: false } });
const run = async (q) => { const { data, error } = await q; if (error) stop(`Database: ${error.message}`); return data; };
// Reviews are written by strangers: never let one control the terminal
const safe = (text) => text.replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f‪-‮⁦-⁩]/g, "");

const [action, id] = process.argv.slice(2);
if (!action) {
  const list = await run(db.from("reviews").select("id, rating, body, author_name, size, products(name), brands(name)").eq("status", "pending").order("created_at").limit(50));
  if (!list.length) console.log("No reviews are waiting.");
  for (const r of list) console.log(`#${r.id}  ${"★".repeat(r.rating)}${"☆".repeat(5 - r.rating)}  ${r.products.name} (${r.brands.name}), size ${r.size}, by ${safe(r.author_name)}\n    ${safe(r.body ?? "(no text)").replace(/\n/g, "\n    ")}\n`);
  process.exit();
}
const status = { approve: "approved", reject: "rejected" }[action];
if (!status || !/^\d+$/.test(id ?? "")) stop("Use: npm run reviews -- approve 12   or   npm run reviews -- reject 12");
const done = await run(db.from("reviews").update({ status }).eq("id", id).select("author_name"));
if (!done.length) stop(`There is no review #${id}. The shopper may have changed it: run npm run reviews to see the new one.`);
console.log(`Review #${id} by ${safe(done[0].author_name)} is ${status}.`);
