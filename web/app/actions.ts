"use server";
/* Everything the browser can ask the server to do. Anyone can call these directly,
   so each one checks the Clerk session and treats its inputs as untrusted. */
import { updateTag } from "next/cache";
import { addressProblems, cleanAddress, type AddressInput } from "@/lib/address";
import { getCatalogue } from "@/lib/catalogue";
import { answer, chatReady, type ChatTurn } from "@/lib/chat";
import { adminDb, shopper } from "@/lib/db";
import { PAYABLE, closeUnpaidOrder, onlineAmount, razorpayOrderFor, settle, type PayableOrder } from "@/lib/payments";
import { checkoutSignatureOk, razorpayKeyId } from "@/lib/razorpay";
import type { Checkout, PaymentProof } from "@/lib/razorpay-checkout";
import { toAddress, toCoupon, toFees } from "@/lib/rows";
import { MAX_QTY } from "@/lib/shop";
import { totals, withCredits } from "@/lib/totals";
import type { Address, BagLine, Coupon, MyReview, Payment } from "@/lib/types";

type Result<T> = ({ ok: true } & T) | { ok: false; error: string };
const SIGNED_OUT = { ok: false, error: "Sign in to continue" } as const;
const TRY_AGAIN = { ok: false, error: "Something went wrong. Please try again." } as const;

function failed(what: string, error: unknown) {
  console.error(`pickd: ${what} failed`, error);
  return TRY_AGAIN;
}
const validLines = (lines: unknown): BagLine[] =>
  (Array.isArray(lines) ? lines.slice(0, 100) : []).filter((l): l is BagLine =>
    typeof l?.sku === "string" && l.sku.length <= 80 && Number.isInteger(l.qty) && l.qty >= 0 && l.qty <= MAX_QTY);

type Db = NonNullable<Awaited<ReturnType<typeof shopper>>>["db"];
async function idsBySku(db: Db, skus: string[]) {
  const { data, error } = await db.from("product_variants").select("id, sku").in("sku", skus);
  if (error) throw error;
  return new Map(data.map((v) => [v.sku as string, v.id as number]));
}

type HeldFor = { seconds: number; items: BagLine[] };
async function readHold(userId: string): Promise<HeldFor | null> {
  const { data, error } = await adminDb().from("stock_holds").select("quantity, expires_at, product_variants!inner(sku)").eq("user_id", userId)
    .overrideTypes<{ quantity: number; expires_at: string; product_variants: { sku: string } }[], { merge: false }>();
  if (error) throw error;
  const seconds = data.length ? Math.floor((Date.parse(data[0].expires_at) - Date.now()) / 1000) : 0;
  return seconds > 0 ? { seconds, items: data.map((h) => ({ sku: h.product_variants.sku, qty: h.quantity })) } : null;
}

/** Brings the browser's bag and wishlist into the account, then returns the account's. Safe to repeat. */
export async function syncAccount(browserBag: BagLine[], browserWishes: string[]): Promise<Result<{ bag: BagLine[]; wishes: string[]; hold: HeldFor | null }>> {
  const me = await shopper();
  if (!me) return SIGNED_OUT;
  const { db, userId } = me;
  try {
    const readBag = async () => {
      const { data, error } = await db.from("bag_items").select("variant_id, quantity, product_variants(sku)").order("added_at").order("variant_id")
        .overrideTypes<{ variant_id: number; quantity: number; product_variants: { sku: string } | null }[], { merge: false }>();
      if (error) throw error;
      return data;
    };
    let rows = await readBag();
    const lines = validLines(browserBag).filter((l) => l.qty > 0);
    if (lines.length) {
      const ids = await idsBySku(db, lines.map((l) => l.sku));
      const have = new Map(rows.map((r) => [r.variant_id, r.quantity]));
      // Keep the larger amount rather than adding up, so repeating this never grows the bag
      const merged = new Map(lines.flatMap((l) => { const id = ids.get(l.sku); return id ? [[id, Math.max(l.qty, have.get(id) ?? 0)] as const] : []; }));
      if (merged.size) {
        const { error } = await db.from("bag_items").upsert([...merged].map(([variant_id, quantity]) => ({ user_id: userId, variant_id, quantity })));
        if (error) throw error;
        rows = await readBag();
      }
    }
    // Tees taken off sale can't be seen or bought, so they leave the bag
    const gone = rows.filter((r) => !r.product_variants).map((r) => r.variant_id);
    if (gone.length) await db.from("bag_items").delete().in("variant_id", gone);

    const slugs = (Array.isArray(browserWishes) ? browserWishes : []).filter((s) => typeof s === "string").slice(0, 200);
    if (slugs.length) {
      const { data, error } = await db.from("products").select("id").in("slug", slugs);
      if (error) throw error;
      const saved = await db.from("wishlist_items").upsert(data.map((p) => ({ user_id: userId, product_id: p.id })), { ignoreDuplicates: true });
      if (saved.error) throw saved.error;
    }
    const wishes = await db.from("wishlist_items").select("products(slug)").order("added_at")
      .overrideTypes<{ products: { slug: string } | null }[], { merge: false }>();
    if (wishes.error) throw wishes.error;
    return {
      ok: true,
      hold: await readHold(userId),
      bag: rows.flatMap((r) => (r.product_variants ? [{ sku: r.product_variants.sku, qty: r.quantity }] : [])),
      wishes: wishes.data.flatMap((w) => (w.products ? [w.products.slug] : [])),
    };
  } catch (e) { return failed("syncAccount", e); }
}

/** Sets bag lines to exact quantities; 0 removes a line. */
export async function saveBag(changes: BagLine[]): Promise<Result<object>> {
  const me = await shopper();
  if (!me) return SIGNED_OUT;
  const lines = validLines(changes);
  if (!lines.length) return { ok: true };
  try {
    const ids = await idsBySku(me.db, lines.map((l) => l.sku));
    const rows = lines.flatMap((l) => { const id = ids.get(l.sku); return id ? [{ user_id: me.userId, variant_id: id, quantity: l.qty }] : []; });
    const keep = rows.filter((r) => r.quantity > 0), drop = rows.filter((r) => !r.quantity).map((r) => r.variant_id);
    if (keep.length) { const { error } = await me.db.from("bag_items").upsert(keep); if (error) throw error; }
    if (drop.length) { const { error } = await me.db.from("bag_items").delete().in("variant_id", drop); if (error) throw error; }
    return { ok: true };
  } catch (e) { return failed("saveBag", e); }
}

export async function saveWish(slug: string, on: boolean): Promise<Result<object>> {
  const me = await shopper();
  if (!me) return SIGNED_OUT;
  const { data: product } = await me.db.from("products").select("id").eq("slug", String(slug)).maybeSingle();
  if (!product) return TRY_AGAIN;
  const { error } = on
    ? await me.db.from("wishlist_items").upsert({ user_id: me.userId, product_id: product.id }, { ignoreDuplicates: true })
    : await me.db.from("wishlist_items").delete().eq("product_id", product.id);
  return error ? failed("saveWish", error) : { ok: true };
}

async function activeCoupon(code: string): Promise<Coupon | null> {
  const { data, error } = await adminDb().from("coupons").select().eq("code", code.trim().toUpperCase()).eq("active", true).maybeSingle();
  if (error) throw error;
  return data && toCoupon(data);
}

export async function findCoupon(code: string): Promise<Result<{ coupon: Coupon }>> {
  if (typeof code !== "string" || !code.trim()) return { ok: false, error: "Enter a coupon code" };
  try {
    const coupon = code.length <= 40 ? await activeCoupon(code) : null;
    if (!coupon) return { ok: false, error: "That code isn't valid" };
    const me = coupon.firstOrderOnly ? await shopper() : null;
    if (me) {
      const { count, error } = await me.db.from("orders").select("id", { count: "exact", head: true }).not("status", "in", "(cancelled,awaiting_payment)");
      if (error) throw error;
      if (count) return { ok: false, error: `${coupon.code} is only for your first order` };
    }
    return { ok: true, coupon };
  } catch (e) { return failed("findCoupon", e); }
}

export async function getAddresses(): Promise<Result<{ addresses: Address[] }>> {
  const me = await shopper();
  if (!me) return SIGNED_OUT;
  const { data, error } = await me.db.from("addresses").select().order("created_at", { ascending: false }).order("id", { ascending: false });
  return error ? failed("getAddresses", error) : { ok: true, addresses: data.map(toAddress) };
}

export async function addAddress(input: AddressInput): Promise<Result<{ address: Address }>> {
  const me = await shopper();
  if (!me) return SIGNED_OUT;
  const a = cleanAddress(input ?? {}), { areas } = await getCatalogue();
  const bad = addressProblems(a, (pin) => areas.some((x) => x.pin === pin));
  if (bad.length) return { ok: false, error: bad.map((b) => b[1]).join(". ") + "." };
  const { data, error } = await me.db.from("addresses").insert({
    user_id: me.userId, full_name: a.name, phone: a.phone, line1: a.line1, line2: a.line2, landmark: a.landmark || null, pincode: a.pin, label: a.label,
  }).select().single();
  return error ? failed("addAddress", error) : { ok: true, address: toAddress(data) };
}

const ORDER_ERRORS: Record<string, string> = {
  BAG_EMPTY: "Your bag is empty.",
  OUT_OF_STOCK: "Something in your bag just sold out or has fewer left. Go back to your bag to update it.",
  ADDRESS_NOT_SERVED: "We can't deliver to that address. Choose another one.",
  COUPON_NOT_VALID: "Your coupon can't be used on this order. Remove it in your bag and try again.",
  PAYMENT_METHOD_UNAVAILABLE: "That payment method isn't available. Choose another one.",
};
/**
 * Keeps everything in the saved bag for this shopper for 10 minutes while they choose how to pay.
 * An unfinished payment is ended first. If that one turns out to be paid, its order is returned instead.
 */
export async function holdStock(): Promise<Result<{ hold: HeldFor } | { paidOrder: string }> | { ok: false; error: string; short: boolean }> {
  const me = await shopper();
  if (!me) return SIGNED_OUT;
  try {
    const { paid } = await closeUnpaidOrder(adminDb(), me.userId);
    if (paid) return { ok: true, paidOrder: paid };
    const { error } = await adminDb().rpc("hold_stock", { p_user_id: me.userId });
    if (error) {
      const known = ORDER_ERRORS[error.message];
      if (!known) throw error;
      return { ok: false, error: known, short: true };
    }
    const hold = await readHold(me.userId);
    return hold ? { ok: true, hold } : TRY_AGAIN;
  } catch (e) { return failed("holdStock", e); }
}

export async function releaseHold(): Promise<Result<object>> {
  const me = await shopper();
  if (!me) return SIGNED_OUT;
  try {
    await closeUnpaidOrder(adminDb(), me.userId);
    const { error } = await adminDb().rpc("release_hold", { p_user_id: me.userId });
    if (error) throw error;
    return { ok: true };
  } catch (e) { return failed("releaseHold", e); }
}

/** expectedToPay: what the button said, after any pickd credits. Nothing different is ever charged. */
type OrderInput = { key: string; addressId: number; payment: Payment; coupon: string | null; useCredits: boolean; expectedToPay: number };

type Placed = { orderId: string; checkout?: Checkout };
type ToPay = PayableOrder & { payment_method: Payment; address: { full_name: string; phone: string } };

/** Online orders still have to be paid: this is what the browser needs to open Razorpay. */
async function placed(order: ToPay): Promise<{ ok: true } & Placed> {
  if (order.status !== "awaiting_payment" || order.payment_method === "cod") return { ok: true, orderId: order.id };
  return {
    ok: true, orderId: order.id,
    checkout: {
      key: razorpayKeyId(), razorpayOrderId: await razorpayOrderFor(adminDb(), order), amount: onlineAmount(order),
      method: order.payment_method, name: order.address.full_name, phone: order.address.phone,
    },
  };
}

/** Places the order for the signed-in shopper's saved bag. Online orders wait for their payment. */
export async function placeOrder({ key, addressId, payment, coupon, useCredits, expectedToPay }: OrderInput): Promise<Result<Placed> | { ok: false; error: string; restart: true }> {
  const me = await shopper();
  if (!me) return SIGNED_OUT;
  if (!/^[0-9a-f-]{36}$/.test(key) || !Number.isInteger(addressId)) return TRY_AGAIN;
  const admin = adminDb();
  try {
    // A retry after a lost connection: the order already went through
    const before = await admin.from("orders").select(`${PAYABLE}, payment_method, address`).eq("user_id", me.userId).eq("idempotency_key", key).maybeSingle();
    if (before.error) throw before.error;
    if (before.data?.status === "cancelled") return { ok: false, error: "That payment ran out of time. Tap again to start a new one.", restart: true };
    if (before.data) return await placed(before.data as unknown as ToPay);
    // Another unfinished payment, perhaps in another tab
    const { paid } = await closeUnpaidOrder(admin, me.userId);
    if (paid) return { ok: true, orderId: paid };

    // Never charge a different amount from the one on the button
    const [bag, settings, rule, wallet] = await Promise.all([
      admin.from("bag_items").select("quantity, product_variants!inner(products!inner(price_paise, mrp_paise, base_minutes))").eq("user_id", me.userId)
        .overrideTypes<{ quantity: number; product_variants: { products: { price_paise: number; mrp_paise: number; base_minutes: number } } }[], { merge: false }>(),
      admin.from("store_settings").select().single(),
      coupon ? activeCoupon(String(coupon)) : null,
      useCredits ? admin.from("wallets").select("balance_paise").eq("user_id", me.userId).maybeSingle() : null,
    ]);
    if (bag.error ?? settings.error ?? wallet?.error) throw bag.error ?? settings.error ?? wallet!.error;
    if (!bag.data!.length) return { ok: false, error: ORDER_ERRORS.BAG_EMPTY };
    const now = totals(bag.data!.map(({ quantity, product_variants: { products: p } }) => ({ price: p.price_paise, mrp: p.mrp_paise, baseMinutes: p.base_minutes, qty: quantity })), rule, toFees(settings.data!), 0, payment);
    if (withCredits(now, wallet?.data?.balance_paise ?? 0).toPay !== expectedToPay) {
      updateTag("catalogue");
      return { ok: false, error: "Your bag, a price or your pickd credits have changed. Check the new total, then place the order again." };
    }

    const { data, error } = await admin.rpc("place_order", {
      p_user_id: me.userId, p_address_id: addressId, p_payment_method: payment, p_idempotency_key: key, p_coupon_code: coupon,
      p_use_credits: useCredits === true,
    });
    if (error) {
      const known = ORDER_ERRORS[error.message];
      if (!known) throw error;
      if (error.message === "OUT_OF_STOCK") updateTag("catalogue");
      return { ok: false, error: known };
    }
    updateTag("catalogue"); // stock just went down
    return await placed(data as ToPay);
  } catch (e) { return failed("placeOrder", e); }
}

const CHAT_DAILY = 40, CHAT_TURNS = 20, CHAT_CHARS = 1000;

/**
 * The help chat. The browser sends the conversation so far; the last turn is the shopper's new
 * message. Only signed-in shoppers can use it, with a daily allowance, because every message costs money.
 */
export async function askPickd(turns: ChatTurn[]): Promise<Result<{ reply: string }>> {
  if (!chatReady()) return { ok: false, error: "The help chat isn't switched on yet." };
  const me = await shopper();
  if (!me) return SIGNED_OUT;
  const recent = Array.isArray(turns) ? turns.slice(-CHAT_TURNS) : [];
  while (recent.length && recent[0]?.role !== "user") recent.shift();
  const valid = recent.length > 0 && recent.at(-1)!.role === "user" && recent.every((t, i) =>
    t?.role === (i % 2 ? "assistant" : "user") && typeof t.text === "string" && t.text.trim().length > 0 && t.text.length <= (t.role === "user" ? CHAT_CHARS : 4000));
  if (!valid) return { ok: false, error: `Messages can be up to ${CHAT_CHARS} characters.` };

  const { data: allowed, error } = await adminDb().rpc("use_chat_message", { p_user_id: me.userId, p_limit: CHAT_DAILY });
  if (error) return failed("askPickd (allowance)", error);
  if (!allowed) return { ok: false, error: "That's all the chat messages for today. Please come back tomorrow." };
  try {
    return { ok: true, reply: await answer(me, recent.map((t) => ({ role: t.role, text: t.text.trim() }))) };
  } catch (e) {
    return failed("askPickd", e);
  }
}

export type SupportTopic = "order" | "payment" | "return" | "size" | "other";
export type SupportInfo = { phone: string | null; orders: number[]; open: { id: number; phone: string; createdAt: string }[] };
const TOPICS: SupportTopic[] = ["order", "payment", "return", "size", "other"];

/** What the call-back form starts with: the shopper's latest phone number, recent orders and any open request. */
export async function getSupportInfo(): Promise<Result<SupportInfo>> {
  const me = await shopper();
  if (!me) return SIGNED_OUT;
  const [address, orders, open] = await Promise.all([
    me.db.from("addresses").select("phone").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    me.db.from("orders").select("order_no").order("placed_at", { ascending: false }).limit(10),
    me.db.from("support_requests").select("id, phone, created_at").eq("status", "open").order("created_at"),
  ]);
  const error = address.error ?? orders.error ?? open.error;
  if (error) return failed("getSupportInfo", error);
  return { ok: true, phone: address.data?.phone ?? null, orders: orders.data!.map((o) => o.order_no),
    open: open.data!.map((r) => ({ id: r.id, phone: r.phone, createdAt: r.created_at })) };
}

/** Asks pickd to call the shopper back. The help chat passes its conversation so staff can read it first. */
export async function requestCallback(input: { orderNo: number | null; phone: string; topic: SupportTopic; message: string; chat?: ChatTurn[] }): Promise<Result<{ id: number }>> {
  const me = await shopper();
  if (!me) return SIGNED_OUT;
  const phone = String(input?.phone ?? "").replace(/[\s-]/g, "").replace(/^(\+91|0)/, "");
  const message = String(input?.message ?? "").trim();
  if (!/^[6-9]\d{9}$/.test(phone)) return { ok: false, error: "Enter a 10-digit Indian mobile number" };
  if (!TOPICS.includes(input.topic)) return { ok: false, error: "Choose what it's about" };
  if (message.length < 3 || message.length > 1000) return { ok: false, error: "Tell us a little about the problem (up to 1,000 characters)" };
  const orderNo = input.orderNo === null ? null : Number(input.orderNo);
  if (orderNo !== null && !Number.isSafeInteger(orderNo)) return { ok: false, error: "Choose one of your orders" };
  const chat = Array.isArray(input.chat)
    ? input.chat.slice(-20).filter((t) => (t?.role === "user" || t?.role === "assistant") && typeof t.text === "string").map((t) => ({ role: t.role, text: t.text.slice(0, 2000) }))
    : null;

  const { data, error } = await adminDb().rpc("request_callback", {
    p_user_id: me.userId, p_order_no: orderNo, p_phone: phone, p_topic: input.topic, p_message: message, p_chat: chat?.length ? chat : null,
  });
  if (error?.message === "ORDER_NOT_FOUND") return { ok: false, error: "Choose one of your orders" };
  if (error?.message === "TOO_MANY_OPEN") return { ok: false, error: "You already have call-backs waiting. We'll ring you soon." };
  if (error) return failed("requestCallback", error);
  return { ok: true, id: data as number };
}

/** Counts one view of a tee for recommendations. The browser sends it at most once a day per tee. */
export async function recordView(slug: string): Promise<void> {
  if (typeof slug !== "string" || !/^[a-z0-9-]{1,80}$/.test(slug)) return;
  const { error } = await adminDb().rpc("record_view", { p_slug: slug });
  if (error) console.error(`pickd: could not count a view: ${error.message}`);
}

/** The signed-in shopper's pickd credits, in paise. */
export async function getCredits(): Promise<Result<{ balance: number }>> {
  const me = await shopper();
  if (!me) return SIGNED_OUT;
  const { data, error } = await me.db.from("wallets").select("balance_paise").maybeSingle();
  return error ? failed("getCredits", error) : { ok: true, balance: data?.balance_paise ?? 0 };
}

/** Asks Razorpay whether an order is paid. "waiting" means not yet. */
export async function checkPayment(orderId: string, proof?: PaymentProof): Promise<Result<{ waiting: boolean }>> {
  const me = await shopper();
  if (!me) return SIGNED_OUT;
  if (!/^[0-9a-f-]{36}$/.test(orderId)) return TRY_AGAIN;
  try {
    const { data, error } = await adminDb().from("orders").select(PAYABLE).eq("id", orderId).eq("user_id", me.userId).maybeSingle();
    if (error) throw error;
    if (!data) return TRY_AGAIN;
    const order = data as PayableOrder;
    if (proof && !checkoutSignatureOk(String(order.razorpay_order_id), String(proof.paymentId), proof.signature)) throw new Error("bad checkout signature");
    if (order.status !== "awaiting_payment") return { ok: true, waiting: false };
    const now = await settle(adminDb(), order);
    if (now.status !== "awaiting_payment") updateTag("catalogue");
    return { ok: true, waiting: now.status === "awaiting_payment" };
  } catch (e) { return failed("checkPayment", e); }
}

/** Whether this shopper received the tee, and what they said about it. */
export async function myReview(slug: string): Promise<Result<{ bought: boolean; mine: MyReview | null }>> {
  const me = await shopper();
  if (!me) return SIGNED_OUT;
  if (typeof slug !== "string" || slug.length > 120) return TRY_AGAIN;
  try {
    const [items, review] = await Promise.all([
      me.db.from("order_items").select("id, orders!inner(status), product_variants!inner(products!inner(slug))").eq("orders.status", "delivered").eq("product_variants.products.slug", slug).limit(1),
      adminDb().from("reviews").select("rating, body, author_name, status, products!inner(slug)").eq("user_id", me.userId).eq("products.slug", slug).maybeSingle(),
    ]);
    if (items.error ?? review.error) throw items.error ?? review.error;
    const r = review.data;
    return { ok: true, bought: !!items.data!.length, mine: r && { rating: r.rating, body: r.body ?? "", name: r.author_name, status: r.status } };
  } catch (e) { return failed("myReview", e); }
}

/** Sends a review for checking. The database refuses anyone who hasn't received the tee. */
export async function submitReview(input: { slug: string; rating: number; body: string; name: string }): Promise<Result<object>> {
  const me = await shopper();
  if (!me) return SIGNED_OUT;
  const { slug, rating, body, name } = input ?? {};
  if (typeof slug !== "string" || typeof body !== "string" || typeof name !== "string") return TRY_AGAIN;
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { ok: false, error: "Choose a star rating." };
  if (!name.trim() || name.trim().length > 40) return { ok: false, error: "Enter the name to show with your review." };
  if (body.trim().length > 1000) return { ok: false, error: "Keep your review under 1,000 characters." };
  const { error } = await adminDb().rpc("submit_review", { p_user_id: me.userId, p_slug: slug, p_rating: rating, p_body: body.trim(), p_name: name.trim() });
  if (error?.message === "NOT_A_BUYER") return { ok: false, error: "You can review this tee once your order has been delivered." };
  if (error) return failed("submitReview", error);
  updateTag("reviews"); // an edited review leaves the page until it is checked again
  return { ok: true };
}
