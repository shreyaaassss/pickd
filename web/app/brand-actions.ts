"use server";
/* Brand applications. Anyone can call these directly, so each checks the Clerk session and
   treats every field and file as untrusted. */
import { currentUser } from "@clerk/nextjs/server";
import { randomUUID } from "node:crypto";
import { updateTag } from "next/cache";
import { getAccess } from "@/lib/access";
import { clean, gstinProblem, panProblem, trademarkProblem } from "@/lib/brand-checks";
import { MAX_STOCK, SIZES, needsReview, productProblems, productSlug, readProductForm } from "@/lib/brand-products";
import { adminDb, shopper } from "@/lib/db";
import { can } from "@/lib/roles";

type Result = { ok: true } | { ok: false; error: string; field?: string };
const MAX_FILE = 2 * 1024 * 1024;
const KINDS = [
  { type: "application/pdf", ext: "pdf", magic: [0x25, 0x50, 0x44, 0x46] }, // %PDF
  { type: "image/jpeg", ext: "jpg", magic: [0xff, 0xd8, 0xff] },
  { type: "image/png", ext: "png", magic: [0x89, 0x50, 0x4e, 0x47] },
];

const text = (form: FormData, key: string) => { const v = form.get(key); return typeof v === "string" ? v.trim() : ""; };

/** Reads a certificate, trusting its first bytes rather than its name or the type the browser claims. */
async function readFile(form: FormData, key: string, label: string, required: boolean) {
  const file = form.get(key);
  if (!(file instanceof File) || file.size === 0) return required ? { error: `Add your ${label}` } : { none: true as const };
  if (file.size > MAX_FILE) return { error: `The ${label} must be under 2 MB` };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = KINDS.find((k) => k.magic.every((b, i) => bytes[i] === b));
  return kind ? { bytes, kind } : { error: `The ${label} must be a PDF, JPG or PNG` };
}

export async function applyAsBrand(form: FormData): Promise<Result> {
  const me = await shopper();
  if (!me) return { ok: false, error: "Sign in to apply" };
  const user = await currentUser();
  const email = user?.primaryEmailAddress;
  if (!email || email.verification?.status !== "verified") return { ok: false, error: "Verify your email address in your account first" };

  const f = {
    brand_name: text(form, "brand_name"), legal_name: text(form, "legal_name"), pan: clean(text(form, "pan")), gstin: clean(text(form, "gstin")),
    contact_name: text(form, "contact_name"), contact_phone: text(form, "contact_phone").replace(/[\s-]/g, "").replace(/^(\+91|0)/, ""),
    pickup_line1: text(form, "pickup_line1"), pickup_line2: text(form, "pickup_line2"), pickup_pincode: text(form, "pickup_pincode"),
    trademark_no: text(form, "trademark_no") || null, about: text(form, "about"), link: text(form, "link") || null,
  };
  const problems: [string, string | null][] = [
    ["brand_name", f.brand_name.length < 2 || f.brand_name.length > 60 ? "Enter your brand's name" : null],
    ["legal_name", f.legal_name.length < 2 || f.legal_name.length > 120 ? "Enter the business name on your GST certificate" : null],
    ["pan", panProblem(f.pan)],
    ["gstin", gstinProblem(f.gstin, f.pan)],
    ["contact_name", f.contact_name.length < 2 || f.contact_name.length > 120 ? "Enter who we should talk to" : null],
    ["contact_phone", /^[6-9]\d{9}$/.test(f.contact_phone) ? null : "Enter a 10-digit Indian mobile number"],
    ["pickup_line1", f.pickup_line1.length < 3 || f.pickup_line1.length > 200 ? "Enter the building and street" : null],
    ["pickup_line2", f.pickup_line2.length < 3 || f.pickup_line2.length > 200 ? "Enter the area" : null],
    ["pickup_pincode", /^\d{6}$/.test(f.pickup_pincode) ? null : "Enter a 6-digit pincode"],
    ["trademark_no", trademarkProblem(f.trademark_no ?? "")],
    ["about", f.about.length < 20 || f.about.length > 1000 ? "Tell us what you sell in 20 to 1,000 characters" : null],
    ["link", !f.link || (/^https:\/\/[^\s]+\.[^\s]+$/.test(f.link) && f.link.length <= 200) ? null : "A link starts with https://"],
    ["authorised", form.get("authorised") === "yes" ? null : "Confirm you can act for this business"],
  ];
  const bad = problems.find(([, p]) => p);
  if (bad) return { ok: false, field: bad[0], error: bad[1]! };

  const db = adminDb();
  const { data: area } = await db.from("service_areas").select("pincode").eq("pincode", f.pickup_pincode).eq("active", true).maybeSingle();
  if (!area) return { ok: false, field: "pickup_pincode", error: "Your pickup address must be within pickd's delivery area in Pune" };
  const { data: waiting } = await db.from("brand_applications").select("id").eq("user_id", me.userId).eq("status", "submitted").maybeSingle();
  if (waiting) return { ok: false, error: "Your application is already with us" };

  const gst = await readFile(form, "gst_doc", "GST certificate", true);
  if ("error" in gst) return { ok: false, field: "gst_doc", error: gst.error! };
  const tm = await readFile(form, "trademark_doc", "trademark certificate", false);
  if ("error" in tm) return { ok: false, field: "trademark_doc", error: tm.error! };

  // Files first, then the row; if the row can't be saved, the files are removed again
  const saved: string[] = [];
  const store = async (file: { bytes: Uint8Array; kind: (typeof KINDS)[number] }) => {
    const path = `applications/${me.userId}/${randomUUID()}.${file.kind.ext}`;
    const { error } = await db.storage.from("brand-documents").upload(path, file.bytes, { contentType: file.kind.type });
    if (error) throw error;
    saved.push(path);
    return path;
  };
  try {
    const gst_doc = await store(gst as { bytes: Uint8Array; kind: (typeof KINDS)[number] });
    const trademark_doc = "none" in tm ? null : await store(tm as { bytes: Uint8Array; kind: (typeof KINDS)[number] });
    const { error } = await db.from("brand_applications").insert({ ...f, user_id: me.userId, contact_email: email.emailAddress, gst_doc, trademark_doc, authorised: true });
    if (error?.code === "23505") {
      await db.storage.from("brand-documents").remove(saved);
      return error.message.includes("gstin")
        ? { ok: false, field: "gstin", error: "An application with this GST number is already waiting or approved" }
        : { ok: false, error: "Your application is already with us" };
    }
    if (error) throw error;
    return { ok: true };
  } catch (e) {
    if (saved.length) await db.storage.from("brand-documents").remove(saved);
    console.error("pickd: applyAsBrand failed", e);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

// ---------- Brand dashboard ----------

type Saved = { ok: true; id: number; live: boolean } | { ok: false; error: string; field?: string };
const PHOTO_MAX = 1024 * 1024;
const PHOTO_SIDES = ["front", "back", "detail"] as const;
const isWebp = (b: Uint8Array) => b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50;

/** The brand, if this person may manage it. Staff and admins may act for any brand. */
async function myBrand(brandId: number) {
  const me = await getAccess();
  if (!me || !Number.isSafeInteger(brandId) || !can(me, { brand: brandId })) return null;
  const { data } = await adminDb().from("brands").select("id, slug, name, sku_prefix, status").eq("id", brandId).maybeSingle();
  return data?.status === "active" ? { ...data, userId: me.userId } : null;
}

async function readPhoto(form: FormData, side: string) {
  const file = form.get(`photo_${side}`);
  if (!(file instanceof File) || file.size === 0) return null;
  if (file.size > PHOTO_MAX) return { error: `The ${side} photo must be under 1 MB` };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = isWebp(bytes) ? { type: "image/webp", ext: "webp" } : KINDS.filter((k) => k.ext !== "pdf").find((k) => k.magic.every((b, i) => bytes[i] === b));
  return kind ? { bytes, type: kind.type, ext: kind.ext } : { error: `The ${side} photo must be a JPG, PNG or WebP` };
}

/** Adds a product, or changes one that isn't on sale yet. It goes to staff review unless the brand has proven itself. */
export async function saveBrandProduct(form: FormData): Promise<Saved> {
  const brand = await myBrand(Number(form.get("brand_id")));
  if (!brand) return { ok: false, error: "You can't add products for this brand" };
  const idText = text(form, "product_id");
  const productId = idText ? Number(idText) : null;
  if (productId !== null && !Number.isSafeInteger(productId)) return { ok: false, error: "That product doesn't exist" };

  const input = readProductForm((k) => text(form, k));
  const bad = productProblems(input)[0];
  if (bad) return { ok: false, field: bad[0], error: bad[1] };

  const db = adminDb();
  const existing = productId === null ? null
    : (await db.from("products").select("slug, status, licence_doc, product_images(side, path)").eq("id", productId).eq("brand_id", brand.id).maybeSingle()).data;
  if (productId !== null && !existing) return { ok: false, error: "That product doesn't exist" };
  if (existing && !["draft", "in_review", "rejected"].includes(existing.status)) return { ok: false, error: "Products on sale can only have their stock changed" };

  // Photos: a new one replaces that side; the front photo is required
  const photos: { side: string; bytes: Uint8Array; type: string; ext: string }[] = [];
  for (const side of PHOTO_SIDES) {
    const p = await readPhoto(form, side);
    if (p && "error" in p) return { ok: false, field: `photo_${side}`, error: p.error! };
    if (p) photos.push({ side, ...(p as { bytes: Uint8Array; type: string; ext: string }) });
  }
  const kept = (existing?.product_images ?? []).filter((i) => !photos.some((p) => p.side === i.side) && form.get(`remove_${i.side}`) !== "yes");
  if (!photos.some((p) => p.side === "front") && !kept.some((i) => i.side === "front")) return { ok: false, field: "photo_front", error: "Add a front photo" };

  let licence: Awaited<ReturnType<typeof readFile>> | null = null;
  if (input.source === "licensed") {
    licence = await readFile(form, "licence_doc", "licence", !existing?.licence_doc);
    if ("error" in licence) return { ok: false, field: "licence_doc", error: licence.error! };
  }

  const { count: live } = await db.from("products").select("id", { count: "exact", head: true }).eq("brand_id", brand.id).eq("status", "active");
  const status = needsReview(input.source!, live ?? 0) ? "in_review" : "active";

  const uploaded: { bucket: string; path: string }[] = [];
  try {
    const images = [...kept];
    for (const p of photos) {
      const path = `brands/${brand.id}/${randomUUID()}.${p.ext}`;
      const { error } = await db.storage.from("product-photos").upload(path, p.bytes, { contentType: p.type });
      if (error) throw error;
      uploaded.push({ bucket: "product-photos", path });
      images.push({ side: p.side as "front", path });
    }
    images.sort((a, b) => PHOTO_SIDES.indexOf(a.side as "front") - PHOTO_SIDES.indexOf(b.side as "front"));
    let licence_doc: string | null = null;
    if (licence && "bytes" in licence && licence.bytes && licence.kind) {
      licence_doc = `licences/${brand.id}/${randomUUID()}.${licence.kind.ext}`;
      const { error } = await db.storage.from("brand-documents").upload(licence_doc, licence.bytes, { contentType: licence.kind.type });
      if (error) throw error;
      uploaded.push({ bucket: "brand-documents", path: licence_doc });
    }
    const slug = existing?.slug ?? await freeSlug(productSlug(brand.slug, input.name));
    const { data: id, error } = await db.rpc("save_brand_product", {
      p_brand: brand.id, p_id: productId,
      p: {
        slug, name: input.name, colour: input.colour, print_side: input.printSide,
        details: { intro: input.intro, ...(input.spec.length && { spec: input.spec }), ...(input.care.length && { care: input.care }) },
        price: input.price, mrp: input.mrp, status, design_source: input.source, licence_doc, rights_by: brand.userId,
        sku_prefix: brand.sku_prefix, sizes: input.sizes, images: photos.length || kept.length !== (existing?.product_images.length ?? 0) || !existing ? images : null,
      },
    });
    if (error) throw error;
    if (status === "active") updateTag("catalogue");
    return { ok: true, id: id as number, live: status === "active" };
  } catch (e) {
    for (const u of uploaded) await db.storage.from(u.bucket).remove([u.path]);
    console.error("pickd: saveBrandProduct failed", e);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

async function freeSlug(base: string) {
  const { data } = await adminDb().from("products").select("slug").like("slug", `${base}%`);
  const taken = new Set((data ?? []).map((r) => r.slug));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

/** Stock can be changed at any time, also on products already on sale. */
export async function setBrandStock(brandId: number, productId: number, stock: Record<string, number>): Promise<Result> {
  const brand = await myBrand(brandId);
  if (!brand) return { ok: false, error: "You can't change this brand's stock" };
  const entries = Object.entries(stock);
  if (!entries.length || entries.some(([size, n]) => !(SIZES as readonly string[]).includes(size) || !Number.isInteger(n) || n < 0 || n > MAX_STOCK))
    return { ok: false, error: `Stock is a whole number from 0 to ${MAX_STOCK}` };
  const db = adminDb();
  const { data: product } = await db.from("products").select("id, status").eq("id", productId).eq("brand_id", brand.id).maybeSingle();
  if (!product) return { ok: false, error: "That product doesn't exist" };
  for (const [size, n] of entries) {
    const { error } = await db.from("product_variants").update({ stock: n }).eq("product_id", productId).eq("size", size);
    if (error) { console.error("pickd: setBrandStock failed", error); return { ok: false, error: "Something went wrong. Please try again." }; }
  }
  if (product.status === "active") updateTag("catalogue");
  return { ok: true };
}

// ---------- Design reports ----------

/** Anyone signed in can report a design that copies their work. Staff read these with npm run products -- reports. */
export async function reportDesign(input: { slug: string; ownerName: string; link: string; message: string }): Promise<Result> {
  const me = await shopper();
  if (!me) return { ok: false, error: "Sign in to report a design" };
  const user = await currentUser();
  const email = user?.primaryEmailAddress;
  if (!email || email.verification?.status !== "verified") return { ok: false, error: "Verify your email address in your account first" };
  const ownerName = String(input.ownerName ?? "").trim(), message = String(input.message ?? "").trim(), link = String(input.link ?? "").trim();
  if (ownerName.length < 2 || ownerName.length > 120) return { ok: false, field: "owner_name", error: "Enter who owns the design" };
  if (link && !(/^https:\/\/\S+\.\S+$/.test(link) && link.length <= 300)) return { ok: false, field: "link", error: "A link starts with https://" };
  if (message.length < 10 || message.length > 2000) return { ok: false, field: "message", error: "Tell us what was copied, in 10 to 2,000 characters" };
  const db = adminDb();
  const { data: product } = await db.from("products").select("id").eq("slug", String(input.slug)).eq("status", "active").maybeSingle();
  if (!product) return { ok: false, error: "That product isn't on sale" };
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { count } = await db.from("design_reports").select("id", { count: "exact", head: true }).eq("user_id", me.userId).gte("created_at", since);
  if ((count ?? 0) >= 5) return { ok: false, error: "You've sent 5 reports today. Email us if there are more." };
  const { error } = await db.from("design_reports").insert({ product_id: product.id, user_id: me.userId, email: email.emailAddress, owner_name: ownerName, link: link || null, message });
  if (error) { console.error("pickd: reportDesign failed", error); return { ok: false, error: "Something went wrong. Please try again." }; }
  return { ok: true };
}
