import { adminDb } from "@/lib/db";
import { PAYABLE, settle, type PayableOrder } from "@/lib/payments";
import { webhookSignatureOk } from "@/lib/razorpay";

/** Razorpay calls this when a payment changes, even if the shopper has closed the page. */
export async function POST(request: Request) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  if (!secret) return new Response("Webhook not set up", { status: 503 });
  const raw = await request.text();
  if (!webhookSignatureOk(raw, request.headers.get("x-razorpay-signature"), secret)) return new Response("Bad signature", { status: 401 });
  try {
    const razorpayOrderId: unknown = JSON.parse(raw)?.payload?.payment?.entity?.order_id;
    if (typeof razorpayOrderId !== "string") return new Response("Nothing to do");
    const db = adminDb();
    const { data, error } = await db.from("orders").select(PAYABLE).eq("razorpay_order_id", razorpayOrderId).maybeSingle();
    if (error) throw error;
    if (data) await settle(db, data as PayableOrder);
    return new Response("OK");
  } catch (e) {
    console.error("pickd: Razorpay webhook failed", e);
    return new Response("Try again", { status: 500 }); // Razorpay sends it again later
  }
}
