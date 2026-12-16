import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaTool } from "@anthropic-ai/sdk/helpers/beta/json-schema";
import type { shopper } from "./db.ts";
import { HUB, etaFor, inr } from "./shop.ts";
import { FITS, SIZE_CHART, adviseSize, type FitChoice } from "./sizing.ts";
import type { Catalogue } from "./types.ts";

/**
 * The help chat: Claude answers from the shop's own rules and, through read-only tools, from the
 * signed-in shopper's own orders and credits. The tools read with the shopper's own database
 * session, so the database itself stops them seeing anyone else's data.
 */

/** Claude Opus 5.5 unless PICKD_CHAT_MODEL names another (claude-haiku-5-5 costs far less). */
const MODEL = process.env.PICKD_CHAT_MODEL || "claude-opus-5-5";
// Server-side fallback on a declined answer exists only for these models
const HAS_FALLBACK = /^claude-(opus-5-5|sonnet-5-5|fable-5-2)$/.test(MODEL);

export const chatReady = () => Boolean(process.env.ANTHROPIC_API_KEY);
export type ChatTurn = { role: "user" | "assistant"; text: string };
type Shopper = NonNullable<Awaited<ReturnType<typeof shopper>>>;

const SORRY = "Sorry, I can't help with that here.";
const date = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
const STATUS: Record<string, string> = {
  awaiting_payment: "waiting for payment", placed: "placed, being prepared", packed: "packed, waiting for a rider",
  picked_up: "out for delivery", delivered: "delivered", cancelled: "cancelled",
};

/** Everything here changes rarely, so the same text is reused (and cached) across chats. */
function instructions({ products, fees, coupons, areas }: Catalogue) {
  const tees = products.map((p) => `- ${p.name} (${p.slug}): ${p.colour}, ${p.printSide ? `${p.printSide} print` : "print"}, ${inr(p.price)} (MRP ${inr(p.mrp)})`).join("\n");
  const chart = SIZE_CHART.map(([s, chest, length, shoulder, sleeve]) => `- ${s}: chest ${chest} in, length ${length} in, shoulder ${shoulder} in, sleeve opening ${sleeve} in`).join("\n");
  return `You are the help chat on pickd, a quick-commerce fashion shop in Pune, India. pickd sells Celestial graphic tees and delivers them in under an hour.

How to answer:
- Be warm, brief and plain: two to four short sentences, or a short list. Plain text only, no markdown headings, tables or bold.
- Answer only about pickd: its tees, sizes, delivery, payments, orders, refunds and pickd credits. For anything else, say you can only help with pickd.
- Use the tools for anything about this shopper's orders, credits, a pincode, stock or a size. Never guess an order's status, a refund, a balance or stock.
- Only state rules written below. If something isn't covered, say you don't know rather than guess.
- You can look things up but can't change anything: you can't cancel or change an order, issue a refund or give credits. If the shopper needs that, or you can't resolve their problem, say so plainly and tell them to tap "Talk to a person" at the top of this chat to call pickd or get a call back.
- Prices are in Indian rupees. Order numbers look like PKD10012.

Delivery
- pickd delivers within ${HUB.radiusKm} km of ${HUB.name}, Pune (${HUB.pin}), to ${areas.length} pincodes across Pune and Pimpri-Chinchwad, usually in 20 to 59 minutes depending on distance. Use check_pincode for a specific pincode.
- Delivery costs ${inr(fees.delivery)}, and is free on orders of ${inr(fees.freeDeliveryMin)} or more.
- Shoppers can try the tee on at the door and hand it back to the rider if it doesn't fit, at no cost.
- After delivery, a tee can be returned or exchanged within 7 days.

Payments and refunds
- Pay by UPI or card through Razorpay${fees.codEnabled ? `, or cash on delivery with a ${inr(fees.cod)} handling fee` : ""}. pickd credits can pay all or part of an order.
- An order paid online is confirmed only once the payment is checked. An unfinished payment is released after a short time and any money taken is returned.
- Prepaid orders are refunded to the original payment method; banks usually take 5 to 7 working days. Cash-on-delivery orders are refunded to a UPI ID of the shopper's choice. Credits used on a cancelled order go back to the shopper's pickd credits.
- pickd credits are given by pickd, for example when something goes wrong. They can't be bought or turned into cash. The pickd credits page shows the balance and history.

Coupons
${coupons.map((c) => `- ${c.code}: ${c.description}`).join("\n") || "- None at the moment."}

Sizes (Celestial's chart; tees are cut oversized)
${chart}
- Use suggest_size when the shopper gives a chest measurement. The product page also has a size finder.

The tees
${tees}`;
}

/** Read-only tools for one shopper. Each returns short JSON text for Claude to read. */
function toolsFor(me: Shopper, { products, areas }: Catalogue) {
  const ORDER = "order_no, status, payment_method, payment_status, total_paise, credits_paise, eta_minutes, placed_at, order_items(product_name, size, quantity)";
  type Row = { order_no: number; status: string; payment_method: string; payment_status: string; total_paise: number; credits_paise: number; eta_minutes: number; placed_at: string; order_items: { product_name: string; size: string; quantity: number }[] };
  const describe = (o: Row) => ({
    order: `PKD${o.order_no}`, placed: date.format(new Date(o.placed_at)), status: STATUS[o.status] ?? o.status,
    payment: `${o.payment_method === "credits" ? "pickd credits" : o.payment_method}, ${o.payment_status}`,
    total: inr(o.total_paise), ...(o.credits_paise ? { paid_with_credits: inr(o.credits_paise) } : {}),
    delivery_estimate_minutes: o.eta_minutes, items: o.order_items.map((i) => `${i.quantity} x ${i.product_name} (${i.size})`),
  });
  const failed = (what: string, error: { message: string }) => { console.error(`pickd chat: ${what}: ${error.message}`); return "Error: couldn't read that just now."; };

  return [
    betaTool({
      name: "list_my_orders", description: "The signed-in shopper's 10 most recent orders, newest first, with status, payment and items.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      run: async () => {
        const { data, error } = await me.db.from("orders").select(ORDER).order("placed_at", { ascending: false }).limit(10).overrideTypes<Row[], { merge: false }>();
        return error ? failed("orders", error) : JSON.stringify(data.length ? data.map(describe) : "This shopper has no orders yet.");
      },
    }),
    betaTool({
      name: "get_order", description: "One of the shopper's orders by number, with its full timeline. Use for questions about a specific order.",
      inputSchema: { type: "object", properties: { order_no: { type: "string", description: "e.g. PKD10012 or 10012" } }, required: ["order_no"], additionalProperties: false },
      run: async ({ order_no }) => {
        const no = String(order_no).match(/^(?:PKD)?\s*(\d{1,9})$/i)?.[1];
        if (!no) return "Error: an order number looks like PKD10012.";
        const { data, error } = await me.db.from("orders").select(`${ORDER}, order_events(status, note, created_at)`).eq("order_no", Number(no)).maybeSingle()
          .overrideTypes<Row & { order_events: { status: string; note: string | null; created_at: string }[] }, { merge: false }>();
        if (error) return failed("order", error);
        if (!data) return `No order PKD${no} on this shopper's account.`;
        const timeline = [...data.order_events].sort((a, b) => a.created_at.localeCompare(b.created_at))
          .map((e) => `${date.format(new Date(e.created_at))}: ${STATUS[e.status] ?? e.status}${e.note ? ` (${e.note})` : ""}`);
        return JSON.stringify({ ...describe(data), timeline });
      },
    }),
    betaTool({
      name: "get_my_credits", description: "The shopper's pickd credits balance and their 10 latest credit movements.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      run: async () => {
        const [wallet, entries] = await Promise.all([
          me.db.from("wallets").select("balance_paise").maybeSingle(),
          me.db.from("wallet_entries").select("amount_paise, note, created_at").order("id", { ascending: false }).limit(10),
        ]);
        if (wallet.error ?? entries.error) return failed("credits", (wallet.error ?? entries.error)!);
        return JSON.stringify({
          balance: inr(wallet.data?.balance_paise ?? 0),
          history: entries.data!.map((e) => `${date.format(new Date(e.created_at))}: ${e.amount_paise > 0 ? "+" : "-"}${inr(Math.abs(e.amount_paise))}, ${e.note}`),
        });
      },
    }),
    betaTool({
      name: "check_pincode", description: "Whether pickd delivers to a 6-digit Pune pincode, and roughly how far it is.",
      inputSchema: { type: "object", properties: { pincode: { type: "string" } }, required: ["pincode"], additionalProperties: false },
      run: async ({ pincode }) => {
        const pin = String(pincode).replace(/\s/g, "");
        if (!/^\d{6}$/.test(pin)) return "Error: a pincode has 6 digits.";
        const area = areas.find((a) => a.pin === pin);
        return area ? `Yes: ${area.name}, ${area.km} km from the hub, delivery in about ${etaFor(20, area)} minutes.`
          : `No: pickd doesn't deliver to ${pin} yet. It delivers within ${HUB.radiusKm} km of ${HUB.name}, Pune.`;
      },
    }),
    betaTool({
      name: "check_stock", description: "Which sizes of a tee can be bought right now. Takes the tee's id from the list of tees.",
      inputSchema: { type: "object", properties: { tee: { type: "string", description: "The tee's id, e.g. athena" } }, required: ["tee"], additionalProperties: false },
      run: async ({ tee }) => {
        const p = products.find((x) => x.slug === String(tee).trim().toLowerCase());
        if (!p) return "Error: no tee with that id. Use an id from the list of tees.";
        const open = p.sizes.filter((s) => s.stock > 0).map((s) => s.size);
        return `${p.name}: ${open.length ? `in stock in ${open.join(", ")}` : "sold out in every size"}. Page: /product/${p.slug}`;
      },
    }),
    betaTool({
      name: "suggest_size", description: "Suggests a Celestial size from a chest measurement, the same way the site's size finder does.",
      inputSchema: {
        type: "object", additionalProperties: false, required: ["chest_inches"],
        properties: {
          chest_inches: { type: "number", description: "Chest all the way round, in inches (convert cm by dividing by 2.54)" },
          fit: { type: "string", enum: Object.keys(FITS), description: "closer, oversized (how the tees are cut) or roomy. Default oversized." },
        },
      },
      run: async ({ chest_inches, fit }) => {
        const chest = Number(chest_inches), choice = (fit && Object.hasOwn(FITS, fit) ? fit : "oversized") as FitChoice;
        if (!(chest >= 28 && chest <= 65)) return "Error: that chest measurement looks wrong; it should be 28 to 65 inches.";
        const advice = adviseSize({ chest, waist: null, fit: choice, unit: "in" }, SIZE_CHART.map(([s]) => s));
        return advice ? `${advice.size}${advice.between ? ` (between ${advice.size} and ${advice.between})` : ""}. ${advice.note}` : "No size on the chart fits that measurement.";
      },
    }),
  ];
}

/** Answers the shopper's latest message. Throws only when Claude can't be reached at all. */
export async function answer(me: Shopper, turns: ChatTurn[]): Promise<string> {
  const { getCatalogue } = await import("./catalogue.ts");
  return reply(new Anthropic({ timeout: 60_000, maxRetries: 1 }), me, await getCatalogue(), turns);
}

/** The conversation itself, apart from where the shop's data comes from, so tests can use a pretend Claude. */
export async function reply(client: Anthropic, me: Shopper, catalogue: Catalogue, turns: ChatTurn[]): Promise<string> {
  const final = await client.beta.messages.toolRunner({
    model: MODEL,
    max_tokens: 4000,
    max_iterations: 6,
    output_config: { effort: "low" },
    cache_control: { type: "ephemeral" },
    ...(HAS_FALLBACK ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
    system: instructions(catalogue),
    tools: toolsFor(me, catalogue),
    messages: turns.map((t) => ({ role: t.role, content: t.text })),
  }).runUntilDone();

  if (final.stop_reason === "refusal") return SORRY;
  const text = final.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();
  return text || SORRY;
}
