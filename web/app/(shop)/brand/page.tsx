import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { BrandStock } from "@/components/brand-stock";
import { Icon } from "@/components/icon";
import { SignInButton } from "@/components/sign-in-button";
import { myBrands } from "@/lib/access";
import { REVIEWED_FIRST, SOURCES, type Source } from "@/lib/brand-products";
import { photoUrl } from "@/lib/catalogue";
import { adminDb } from "@/lib/db";
import { inr } from "@/lib/shop";

export const metadata: Metadata = { title: "Brand dashboard", robots: { index: false } };

type Row = {
  id: number; slug: string; name: string; colour: string; price_paise: number; status: string; design_source: Source | null; review_note: string | null;
  product_images: { side: string; path: string; position: number }[];
  product_variants: { size: string; stock: number; held: number; position: number }[];
};
const STATUS: Record<string, string> = { draft: "Draft", in_review: "Waiting for review", active: "On sale", rejected: "Needs changes", archived: "Removed" };

export default function BrandPage({ searchParams }: PageProps<"/brand">) {
  return (
    <main id="main" className="wrap brand-dash">
      <Suspense fallback={<div className="page-wait" aria-busy="true"><span className="sr-only">Loading your brand…</span></div>}>
        <Dashboard searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Dashboard({ searchParams }: Pick<PageProps<"/brand">, "searchParams">) {
  const [brands, params] = await Promise.all([myBrands(), searchParams]);
  if (!brands) return <div className="empty"><Icon name="user" /><h2>Sign in to manage your brand</h2><div className="btns"><SignInButton /></div></div>;
  if (!brands.length) return (
    <div className="empty"><Icon name="tag" /><h2>You don&apos;t manage a brand on pickd yet</h2><p>Apply to sell, and once you&apos;re approved your dashboard appears here.</p>
      <div className="btns"><Link className="btn" href="/sell">Sell on pickd</Link></div></div>
  );
  const brand = brands.find((b) => String(b.id) === params.brand) ?? brands[0];
  const { data, error } = await adminDb().from("products")
    .select("id, slug, name, colour, price_paise, status, design_source, review_note, product_images(side, path, position), product_variants(size, stock, held, position)")
    .eq("brand_id", brand.id).order("id", { ascending: false })
    .order("position", { referencedTable: "product_images" }).order("position", { referencedTable: "product_variants" })
    .overrideTypes<Row[], { merge: false }>();
  if (error) throw new Error(`Could not load the products: ${error.message}`);
  const live = data.filter((p) => p.status === "active").length;

  return (
    <>
      <div className="bag-head brand-dash-head">
        <div><p className="pdp-eyebrow">Brand dashboard</p><h1 className="page-title">{brand.name}</h1></div>
        <Link className="btn" href={`/brand/products/new?brand=${brand.id}`}>Add a product</Link>
      </div>
      {brands.length > 1 && (
        <nav className="chips brand-switch" aria-label="Your brands">
          {brands.map((b) => <Link key={b.id} className="chip" aria-current={b.id === brand.id ? "page" : undefined} href={`/brand?brand=${b.id}`}><span>{b.name}</span></Link>)}
        </nav>
      )}
      {params.saved && (
        <p className="box brand-saved" role="status">
          {params.saved === "live" ? "Saved. It's on sale now." : "Sent for review. We usually check new products within a working day."}
        </p>
      )}
      <p className="hint brand-rule">
        {live < REVIEWED_FIRST
          ? `Your first ${REVIEWED_FIRST} products are checked by pickd staff before they go on sale (${live} live so far).`
          : "New products go on sale straight away; pickd staff spot-check them."}{" "}
        Licensed designs are always checked.
      </p>

      {!data.length ? (
        <div className="empty"><Icon name="bag" /><h2>No products yet</h2><p>Add your first tee: photos, sizes, stock and where the design came from.</p></div>
      ) : (
        <ul className="brand-products">
          {data.map((p) => {
            const photo = p.product_images[0];
            const editable = ["draft", "in_review", "rejected"].includes(p.status);
            return (
              <li key={p.id} className="box brand-product">
                <div className="brand-product-photo">{photo && <Image src={photoUrl(photo.path)} alt="" width={900} height={1200} sizes="96px" />}</div>
                <div className="brand-product-body">
                  <div className="brand-product-top">
                    <h2>{p.name}</h2>
                    <span className={`brand-status is-${p.status}`}>{STATUS[p.status] ?? p.status}</span>
                  </div>
                  <p className="hint">{p.colour} · {inr(p.price_paise)}{p.design_source && <> · {SOURCES[p.design_source].label}</>}</p>
                  {(p.status === "rejected" || p.status === "archived") && p.review_note && <p className="brand-note"><b>From pickd:</b> {p.review_note}</p>}
                  {p.status !== "archived" && <BrandStock brandId={brand.id} productId={p.id} sizes={p.product_variants.map((v) => ({ size: v.size, stock: v.stock, held: v.held }))} />}
                  <div className="btns">
                    {editable && <Link className="btn btn-outline" href={`/brand/products/${p.id}`}>{p.status === "rejected" ? "Fix and resend" : "Edit"}</Link>}
                    {p.status === "active" && <Link className="text-link" href={`/product/${p.slug}`}>View on pickd</Link>}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
