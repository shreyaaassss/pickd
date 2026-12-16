"use server";
/* Brand applications. Anyone can call these directly, so each checks the Clerk session and
   treats every field and file as untrusted. */
import { currentUser } from "@clerk/nextjs/server";
import { randomUUID } from "node:crypto";
import { clean, gstinProblem, panProblem, trademarkProblem } from "@/lib/brand-checks";
import { adminDb, shopper } from "@/lib/db";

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
