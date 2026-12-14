// Gives or removes powers by email. The person must have signed in to pickd at least once.
//   npm run roles                                      who has what
//   npm run roles -- add staff name@example.com        admin, staff or rider
//   npm run roles -- remove staff name@example.com
//   npm run roles -- add brand:celestial:owner name@example.com     owner or editor
import { createClient } from "@supabase/supabase-js";

const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: key, CLERK_SECRET_KEY: clerkKey } = process.env;
const stop = (text) => { console.error(text); process.exit(1); };
if (!url || !key || !clerkKey) stop("Keys are missing: run npm run check-env");
const db = createClient(url, key, { auth: { persistSession: false } });
const run = async (q) => { const { data, error } = await q; if (error) stop(`Database: ${error.message}`); return data; };
const clerk = async (query) => {
  const r = await fetch(`https://api.clerk.com/v1/users?${query}`, { headers: { Authorization: `Bearer ${clerkKey}` } });
  if (!r.ok) stop(`Clerk refused the request (${r.status})`);
  return r.json();
};
const emailOf = (u) => u?.email_addresses.find((e) => e.id === u.primary_email_address_id)?.email_address;

const [action = "list", what = "", email = ""] = process.argv.slice(2);
if (action === "list") {
  const roles = await run(db.from("user_roles").select("user_id, role"));
  const members = await run(db.from("brand_members").select("user_id, role, brands(slug)"));
  const all = [...roles.map((r) => [r.user_id, r.role]), ...members.map((m) => [m.user_id, `brand:${m.brands.slug}:${m.role}`])];
  if (!all.length) { console.log("Nobody has extra powers yet. Everyone is a customer."); process.exit(); }
  const ids = [...new Set(all.map(([id]) => id))];
  const names = new Map();
  for (let i = 0; i < ids.length; i += 100)
    for (const u of await clerk(`limit=100&${ids.slice(i, i + 100).map((id) => `user_id=${encodeURIComponent(id)}`).join("&")}`)) names.set(u.id, emailOf(u));
  for (const [id, power] of all) console.log(`${power.padEnd(26)} ${names.get(id) ?? `${id} (account not found)`}`);
  process.exit();
}
const [kind, slug, level] = what.split(":");
const isBrand = kind === "brand" && slug && (action === "remove" || ["owner", "editor"].includes(level));
if (!["add", "remove"].includes(action) || !email || !(isBrand || ["admin", "staff", "rider"].includes(what)))
  stop("Use: npm run roles -- add|remove admin|staff|rider|brand:<slug>:owner|brand:<slug>:editor <email>");
const found = (await clerk(`limit=10&email_address=${encodeURIComponent(email)}`)).filter((u) => emailOf(u)?.toLowerCase() === email.toLowerCase());
if (found.length !== 1) stop(found.length ? "More than one account uses that email" : `No pickd account has the email ${email}. Ask them to sign in once first.`);
const user_id = found[0].id;
// Never hand powers to an address nobody has proved they own
if (action === "add" && found[0].email_addresses.find((e) => e.id === found[0].primary_email_address_id)?.verification?.status !== "verified") stop("That email hasn't been verified yet");

if (isBrand) {
  const brand = await run(db.from("brands").select("id").eq("slug", slug).maybeSingle());
  if (!brand) stop(`There is no brand called ${slug}`);
  await run(action === "add" ? db.from("brand_members").upsert({ brand_id: brand.id, user_id, role: level }) : db.from("brand_members").delete().match({ brand_id: brand.id, user_id }));
} else await run(action === "add" ? db.from("user_roles").upsert({ user_id, role: what }) : db.from("user_roles").delete().match({ user_id, role: what }));
console.log(`${action === "add" ? "Added" : "Removed"} ${what} ${action === "add" ? "for" : "from"} ${email}`);
