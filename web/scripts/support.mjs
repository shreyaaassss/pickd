// The call-back list. Until the admin panel exists, this is how staff see who to ring.
//   npm run support                              open requests, oldest first, with the chat if there was one
//   npm run support -- done 12 "Refund sent"     close request 12 with a note
//   npm run support -- all                       the latest 30, open or closed
import { createClient } from "@supabase/supabase-js";

const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: key, CLERK_SECRET_KEY: clerkKey } = process.env;
const stop = (text) => { console.error(text); process.exit(1); };
if (!url || !key || !clerkKey) stop("Keys are missing: run npm run check-env");
const db = createClient(url, key, { auth: { persistSession: false } });
const run = async (q) => { const { data, error } = await q; if (error) stop(`Database: ${error.message}`); return data; };
const when = (t) => new Date(t).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const TOPIC = { order: "Order", payment: "Payment or refund", return: "Return or exchange", size: "Sizes and fit", other: "Other" };

const [cmd, id, ...note] = process.argv.slice(2);
if (cmd === "done") {
  if (!/^\d+$/.test(id ?? "")) stop('Use: npm run support -- done <number> "What you did"');
  const rows = await run(db.from("support_requests").update({ status: "done", closed_at: new Date().toISOString(), staff_note: note.join(" ").slice(0, 500) || null })
    .eq("id", Number(id)).eq("status", "open").select("id"));
  stop(rows.length ? `Closed request #${id}.` : `No open request #${id}.`);
}
if (cmd && cmd !== "all") stop('Use: npm run support  |  npm run support -- all  |  npm run support -- done <number> "note"');

let q = db.from("support_requests").select("id, user_id, phone, topic, message, chat, status, staff_note, created_at, orders(order_no)");
q = cmd === "all" ? q.order("created_at", { ascending: false }).limit(30) : q.eq("status", "open").order("created_at").limit(100);
const list = await run(q);
if (!list.length) stop(cmd === "all" ? "No requests yet." : "No one is waiting for a call.");

// Names and emails come from Clerk, which holds the accounts
const ids = [...new Set(list.map((r) => r.user_id))];
const r = await fetch(`https://api.clerk.com/v1/users?limit=100&${ids.map((u) => `user_id=${encodeURIComponent(u)}`).join("&")}`, { headers: { Authorization: `Bearer ${clerkKey}` } });
const people = new Map((r.ok ? await r.json() : []).map((u) => [u.id, [u.first_name, u.last_name].filter(Boolean).join(" ") || u.email_addresses[0]?.email_address || u.id]));

for (const x of list) {
  console.log(`\n#${x.id}  ${x.status === "open" ? "OPEN" : "done"}  ${when(x.created_at)}  ${people.get(x.user_id) ?? x.user_id}`);
  console.log(`  Call ${x.phone.slice(0, 5)} ${x.phone.slice(5)}  ·  ${TOPIC[x.topic]}${x.orders ? `  ·  PKD${x.orders.order_no}` : ""}`);
  console.log(`  "${x.message}"`);
  for (const t of x.chat ?? []) console.log(`    ${t.role === "user" ? "Shopper" : "Chat   "}: ${t.text.replace(/\s+/g, " ").slice(0, 200)}`);
  if (x.staff_note) console.log(`  Note: ${x.staff_note}`);
}
console.log(`\n${list.length} ${cmd === "all" ? "requests" : "waiting"}. Close one with: npm run support -- done <number> "What you did"`);
