// Brands' products and design reports. Until the admin panel exists, this is how staff review them.
//   npm run products                                   products waiting for review, oldest first
//   npm run products -- approve 42                     put it on sale
//   npm run products -- reject 42 "Photo is blurry"    send it back with a note the brand will see
//   npm run products -- recent                         the latest 20 to go live without review, to spot-check
//   npm run products -- reports                        open design reports
//   npm run products -- takedown 7 "Copies X's art"    remove the reported product and close the report
//   npm run products -- keep 7 "Brand showed a licence"   close the report, product stays
import { createClient } from "@supabase/supabase-js";

const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;
const stop = (text) => { console.error(text); process.exit(1); };
const done = (text) => { console.log(text); process.exit(0); };
if (!url || !key) stop("Keys are missing: run npm run check-env");
const db = createClient(url, key, { auth: { persistSession: false } });
const run = async (q) => { const { data, error } = await q; if (error) stop(`Database: ${error.message}`); return data; };
const when = (t) => new Date(t).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const inr = (p) => `₹${(p / 100).toLocaleString("en-IN")}`;
const photo = (path) => path.startsWith("brands/") ? `${url}/storage/v1/object/public/product-photos/${path}` : `(Celestial's own photo: ${path})`;
const SOURCES = { own: "Own team", freelancer: "Freelancer", licensed: "LICENSED", stock: "Stock art", ai: "Made with AI", public_domain: "Public domain" };
const now = () => new Date().toISOString();

const [cmd, idText, ...rest] = process.argv.slice(2);
const id = Number(idText);
const note = rest.join(" ").trim();

if (cmd === "approve" || cmd === "reject") {
  if (!Number.isSafeInteger(id)) stop(`Use: npm run products -- ${cmd} <number>${cmd === "reject" ? ' "note for the brand"' : ""}`);
  if (cmd === "reject" && note.length < 3) stop('Add a note the brand will see: npm run products -- reject 42 "Photo is blurry"');
  const p = await run(db.from("products").select("id, name, status").eq("id", id).maybeSingle());
  if (!p) stop(`No product #${id}.`);
  if (p.status !== "in_review") stop(`Product #${id} is ${p.status.replace("_", " ")}, not waiting for review.`);
  await run(db.from("products").update(cmd === "approve"
    ? { status: "active", reviewed_at: now(), review_note: null }
    : { status: "rejected", reviewed_at: now(), review_note: note.slice(0, 500) }).eq("id", id).eq("status", "in_review"));
  done(cmd === "approve" ? `${p.name} (#${id}) is on sale. The shop shows it within a minute.` : `Sent ${p.name} (#${id}) back. The brand sees: "${note}"`);
}

if (cmd === "takedown" || cmd === "keep") {
  if (!Number.isSafeInteger(id) || note.length < 3) stop(`Use: npm run products -- ${cmd} <report number> "note"`);
  const r = await run(db.from("design_reports").select("id, status, product_id, products(name)").eq("id", id).maybeSingle());
  if (!r) stop(`No report #${id}.`);
  if (r.status !== "open") stop(`Report #${id} is already closed.`);
  if (cmd === "takedown") await run(db.from("products").update({ status: "archived", review_note: `Taken down: ${note}`.slice(0, 500) }).eq("id", r.product_id));
  await run(db.from("design_reports").update({ status: cmd === "takedown" ? "removed" : "kept", staff_note: note.slice(0, 500), closed_at: now() }).eq("id", id));
  done(cmd === "takedown" ? `Took down ${r.products.name}. Email the reporter and the brand to let them know.` : `Closed report #${id}; ${r.products.name} stays on sale. Email the reporter.`);
}

if (cmd === "reports") {
  const list = await run(db.from("design_reports").select("*, products(id, slug, name, status, design_source, brands(name))").eq("status", "open").order("created_at"));
  if (!list.length) done("No open design reports.");
  for (const r of list) {
    console.log(`\nReport #${r.id}  ${when(r.created_at)}  about ${r.products.name} (#${r.products.id}) by ${r.products.brands.name}`);
    console.log(`  From       ${r.owner_name}, ${r.email}`);
    if (r.link) console.log(`  Original   ${r.link}`);
    console.log(`  Says       ${r.message.replace(/\s+/g, " ")}`);
    console.log(`  Brand said the design is: ${SOURCES[r.products.design_source] ?? "not given"}`);
    console.log(`  Then: npm run products -- takedown ${r.id} "reason"   or   npm run products -- keep ${r.id} "reason"`);
  }
  done(`\n${list.length} open.`);
}

if (cmd && cmd !== "recent") stop("Use: npm run products  |  recent  |  approve <n>  |  reject <n> \"note\"  |  reports  |  takedown <n> \"note\"  |  keep <n> \"note\"");

let q = db.from("products").select("id, slug, name, colour, print_side, details, price_paise, mrp_paise, status, design_source, licence_doc, submitted_at, created_at, brands(name), product_images(side, path, position), product_variants(size, stock, position)");
q = cmd === "recent"
  ? q.eq("status", "active").is("submitted_at", null).not("rights_by", "is", null).order("created_at", { ascending: false }).limit(20)
  : q.eq("status", "in_review").order("submitted_at").limit(50);
const list = await run(q);
if (!list.length) done(cmd === "recent" ? "No products went live without review." : "No products are waiting for review.");

for (const p of list) {
  console.log(`\n#${p.id}  ${p.brands.name}  ${p.name}  (${p.colour}, print ${p.print_side ?? "none"})  ${inr(p.price_paise)}${p.mrp_paise > p.price_paise ? ` (MRP ${inr(p.mrp_paise)})` : ""}`);
  console.log(`  Sent       ${when(p.submitted_at ?? p.created_at)}`);
  console.log(`  About      ${(p.details.intro ?? "").replace(/\s+/g, " ")}`);
  console.log(`  Sizes      ${p.product_variants.sort((a, b) => a.position - b.position).map((v) => `${v.size} ${v.stock}`).join(", ")}`);
  console.log(`  Design     ${SOURCES[p.design_source] ?? "not given"}`);
  if (p.licence_doc) console.log(`  Licence    ${(await db.storage.from("brand-documents").createSignedUrl(p.licence_doc, 3600)).data?.signedUrl ?? "(couldn't make a link)"}`);
  for (const i of p.product_images.sort((a, b) => a.position - b.position)) {
    const src = photo(i.path);
    console.log(`  ${i.side.padEnd(10)} ${src}`);
    if (src.startsWith("http")) console.log(`             Google Lens: https://lens.google.com/uploadbyurl?url=${encodeURIComponent(src)}`);
  }
  console.log("  To check:");
  console.log("    1. Photos are clear, show the real tee, and match the name and colour.");
  console.log("    2. Google Lens: the print shouldn't turn up as someone else's artwork, character, logo or a celebrity.");
  if (p.design_source === "licensed") console.log("    3. The licence names this brand, covers clothing and India, and hasn't expired.");
  console.log(`    Then: npm run products -- approve ${p.id}   or   npm run products -- reject ${p.id} "note"`);
}
console.log(`\n${list.length} ${cmd === "recent" ? "recently live" : "waiting"}.`);
