// Brand applications. Until the admin panel exists, this is how staff review them.
//   npm run brands                                  waiting applications, oldest first, with what to check
//   npm run brands -- approve 4                     approve: makes the brand and its owner (page address and SKU prefix from the name)
//   npm run brands -- approve 4 urban-tee UTE       ...or choose them
//   npm run brands -- reject 4 "GST is cancelled"   reject with a reason the applicant will see
//   npm run brands -- all                           the latest 30, any status
import { createClient } from "@supabase/supabase-js";

const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;
const stop = (text) => { console.error(text); process.exit(1); };
const done = (text) => { console.log(text); process.exit(0); };
if (!url || !key) stop("Keys are missing: run npm run check-env");
const db = createClient(url, key, { auth: { persistSession: false } });
const run = async (q) => { const { data, error } = await q; if (error) stop(`Database: ${error.message}`); return data; };
const when = (t) => new Date(t).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const slugFor = (name) => name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);

const [cmd, idText, ...rest] = process.argv.slice(2);
const id = Number(idText);
const waiting = async () => {
  const app = await run(db.from("brand_applications").select("id, status, brand_name").eq("id", id).maybeSingle());
  if (!app) stop(`No application #${idText}.`);
  if (app.status !== "submitted") stop(`Application #${id} is already ${app.status}.`);
  return app;
};

if (cmd === "approve") {
  if (!Number.isSafeInteger(id)) stop("Use: npm run brands -- approve <number> [page-address] [SKU-PREFIX]");
  const app = await waiting();
  const slug = rest[0] ?? slugFor(app.brand_name);
  const prefix = (rest[1] ?? slug.replace(/[^a-z]/g, "").slice(0, 3)).toUpperCase();
  if (!/^[a-z0-9-]{2,40}$/.test(slug)) stop(`"${slug}" can't be a page address: use lowercase letters, numbers and dashes`);
  if (!/^[A-Z]{2,5}$/.test(prefix)) stop(`"${prefix}" can't be a SKU prefix: use 2 to 5 letters`);
  const { error } = await db.rpc("approve_brand_application", { p_id: id, p_slug: slug, p_sku_prefix: prefix, p_by: "staff (npm run brands)" });
  if (error?.message === "BRAND_TAKEN") stop(`The page address "${slug}" or SKU prefix ${prefix} is already used. Choose others: npm run brands -- approve ${id} <page-address> <PREFIX>`);
  if (error) stop(`Database: ${error.message}`);
  done(`Approved ${app.brand_name} (#${id}): page address "${slug}", SKU prefix ${prefix}. The applicant is now its owner.`);
}
if (cmd === "reject") {
  const reason = rest.join(" ").trim();
  if (!Number.isSafeInteger(id) || reason.length < 3) stop('Use: npm run brands -- reject <number> "Reason the applicant will see"');
  await waiting();
  await run(db.from("brand_applications").update({ status: "rejected", reject_reason: reason.slice(0, 500), reviewed_by: "staff (npm run brands)", reviewed_at: new Date().toISOString() }).eq("id", id).eq("status", "submitted"));
  done(`Rejected #${id}. They'll see: "${reason}"`);
}
if (cmd && cmd !== "all") stop("Use: npm run brands  |  npm run brands -- all  |  approve <number>  |  reject <number> \"reason\"");

let q = db.from("brand_applications").select("*, service_areas(name), brands(slug)");
q = cmd === "all" ? q.order("created_at", { ascending: false }).limit(30) : q.eq("status", "submitted").order("created_at").limit(50);
const list = await run(q);
if (!list.length) done(cmd === "all" ? "No applications yet." : "No applications are waiting.");

// Certificates are private; these links open them for one hour
const link = async (path) => path ? (await db.storage.from("brand-documents").createSignedUrl(path, 3600)).data?.signedUrl ?? "(couldn't make a link)" : null;
for (const a of list) {
  console.log(`\n#${a.id}  ${a.status.toUpperCase()}  ${when(a.created_at)}  ${a.brand_name}${a.brands ? `  (page address: ${a.brands.slug})` : ""}`);
  console.log(`  Business   ${a.legal_name}`);
  console.log(`  GST        ${a.gstin}   PAN ${a.pan}`);
  console.log(`  Pickup     ${a.pickup_line1}, ${a.pickup_line2}, ${a.service_areas?.name ?? ""} ${a.pickup_pincode}`);
  console.log(`  Contact    ${a.contact_name}, ${a.contact_phone.slice(0, 5)} ${a.contact_phone.slice(5)}, ${a.contact_email}`);
  console.log(`  Sells      ${a.about.replace(/\s+/g, " ")}`);
  if (a.link) console.log(`  Link       ${a.link}`);
  console.log(`  GST doc    ${await link(a.gst_doc)}`);
  if (a.trademark_doc) console.log(`  TM doc     ${await link(a.trademark_doc)}`);
  if (a.status === "rejected") console.log(`  Rejected   ${a.reject_reason}`);
  if (a.status === "submitted") {
    console.log("  To check:");
    console.log(`    1. GST portal (Search Taxpayer by GSTIN): https://services.gst.gov.in/services/searchtp`);
    console.log(`       Status is Active, and the legal name and address match "${a.legal_name}" and the certificate.`);
    console.log(a.trademark_no
      ? `    2. Trademark ${a.trademark_no} on IP India: https://tmrsearch.ipindia.gov.in/eregister/  Owner matches, class 25 (clothing).`
      : "    2. No trademark given: check the brand name isn't someone else's registered mark: https://tmrsearch.ipindia.gov.in/eregister/");
    console.log(`    3. Then: npm run brands -- approve ${a.id}   or   npm run brands -- reject ${a.id} "reason"`);
  }
}
console.log(`\n${list.length} ${cmd === "all" ? "applications" : "waiting"}.`);
