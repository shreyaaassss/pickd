// Gives pickd credits, and shows anyone's balance. Until the admin panel exists, this is how staff do it.
//   npm run credits -- name@example.com                          balance and history
//   npm run credits -- give name@example.com 200 "Late delivery on PKD10012"    rupees, and the reason they'll see
import { createClient } from "@supabase/supabase-js";

const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: key, CLERK_SECRET_KEY: clerkKey } = process.env;
const stop = (text) => { console.error(text); process.exit(1); };
if (!url || !key || !clerkKey) stop("Keys are missing: run npm run check-env");
const db = createClient(url, key, { auth: { persistSession: false } });
const run = async (q) => { const { data, error } = await q; if (error) stop(error.message === "CREDITS_NOT_VALID" ? "Give between ₹1 and ₹5,000, with a reason of at least 3 letters." : `Database: ${error.message}`); return data; };
const rupees = (paise) => `₹${(paise / 100).toLocaleString("en-IN")}`;

const args = process.argv.slice(2), giving = args[0] === "give";
const [email, amount, reason] = giving ? args.slice(1) : args;
if (!email || (giving && (!amount || !reason))) stop('Use: npm run credits -- name@example.com\n     npm run credits -- give name@example.com 200 "Reason they will see"');

const r = await fetch(`https://api.clerk.com/v1/users?limit=10&email_address=${encodeURIComponent(email)}`, { headers: { Authorization: `Bearer ${clerkKey}` } });
if (!r.ok) stop(`Clerk refused the request (${r.status})`);
const emailOf = (u) => u.email_addresses.find((e) => e.id === u.primary_email_address_id)?.email_address;
const found = (await r.json()).filter((u) => emailOf(u)?.toLowerCase() === email.toLowerCase());
if (found.length !== 1) stop(found.length ? "More than one account uses that email" : `No pickd account has the email ${email}.`);
const userId = found[0].id;

if (giving) {
  const paise = Math.round(Number(amount) * 100);
  if (!Number.isFinite(paise)) stop("The amount must be a number of rupees, like 200");
  const balance = await run(db.rpc("give_credits", { p_user_id: userId, p_amount_paise: paise, p_note: reason, p_by: "staff (npm run credits)" }));
  console.log(`Gave ${rupees(paise)} to ${email}. Their balance is now ${rupees(balance)}.`);
  process.exit();
}
const wallet = await run(db.from("wallets").select("balance_paise").eq("user_id", userId).maybeSingle());
const entries = await run(db.from("wallet_entries").select("amount_paise, note, created_at").eq("user_id", userId).order("id", { ascending: false }).limit(20));
console.log(`${email} has ${rupees(wallet?.balance_paise ?? 0)} in pickd credits.`);
for (const e of entries) console.log(`  ${e.created_at.slice(0, 10)}  ${(e.amount_paise > 0 ? "+" : "−") + rupees(Math.abs(e.amount_paise))}`.padEnd(26) + e.note);
