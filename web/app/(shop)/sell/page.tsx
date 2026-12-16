import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BrandApplyForm } from "@/components/brand-apply-form";
import { Icon } from "@/components/icon";
import { SignInButton } from "@/components/sign-in-button";
import { shopper } from "@/lib/db";

export const metadata: Metadata = { title: "Sell on pickd", description: "Apply to sell your clothing brand on pickd, with delivery across Pune in under an hour." };

type Application = { id: number; status: "submitted" | "approved" | "rejected"; brand_name: string; reject_reason: string | null; created_at: string; brands: { slug: string } | null };
const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

export default function SellPage() {
  return (
    <main id="main" className="wrap sell">
      <div className="bag-head"><h1 className="page-title">Sell on pickd</h1></div>
      <div className="sell-intro">
        <p>pickd delivers clothing across Pune in under an hour. Brands with a pickup point in Pune can apply to sell here.</p>
        <ol>
          <li><b>Apply</b> with your GST details and certificate. It takes about 5 minutes.</li>
          <li><b>We check</b> your GST registration and trademark, usually within 2 working days.</li>
          <li><b>Once approved,</b> you add your products and we review your first ones before they go live.</li>
        </ol>
      </div>
      <Suspense fallback={<div className="page-wait" aria-busy="true"><span className="sr-only">Loading…</span></div>}><Apply /></Suspense>
    </main>
  );
}

async function Apply() {
  const me = await shopper();
  if (!me) return <div className="empty"><Icon name="user" /><h2>Sign in to apply</h2><p>Your application is linked to your pickd account.</p><div className="btns"><SignInButton /></div></div>;
  const { data, error } = await me.db.from("brand_applications").select("id, status, brand_name, reject_reason, created_at, brands(slug)")
    .order("created_at", { ascending: false }).limit(1).maybeSingle().overrideTypes<Application | null, { merge: false }>();
  if (error) throw new Error(`Could not load your application: ${error.message}`);

  if (data?.status === "submitted") return (
    <div className="box sell-status" role="status">
      <Icon name="check" /><h2>Application received</h2>
      <p>We got your application for <b>{data.brand_name}</b> on {day.format(new Date(data.created_at))}. We check GST and trademark details by hand, usually within 2 working days, and will email you.</p>
    </div>
  );
  if (data?.status === "approved") return (
    <div className="box sell-status" role="status">
      <Icon name="check" /><h2>{data.brand_name} is approved</h2>
      <p>Welcome to pickd. Adding your products from a brand dashboard is coming next; we&apos;ll email you when it&apos;s ready.</p>
      <div className="btns"><Link className="btn btn-outline" href="/">Back to the shop</Link></div>
    </div>
  );
  return (
    <>
      {data?.status === "rejected" && (
        <div className="box sell-status sell-rejected" role="alert">
          <h2>Your application for {data.brand_name} wasn&apos;t approved</h2>
          <p><b>Reason:</b> {data.reject_reason}</p>
          <p>You can fix this and apply again below.</p>
        </div>
      )}
      <BrandApplyForm />
    </>
  );
}
