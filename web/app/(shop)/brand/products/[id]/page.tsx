import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BrandProductForm, type Editing } from "@/components/brand-product-form";
import { myBrands } from "@/lib/access";
import { photoUrl } from "@/lib/catalogue";
import { adminDb } from "@/lib/db";

export const metadata: Metadata = { title: "Product · Brand dashboard", robots: { index: false } };

export default function BrandProductPage(props: PageProps<"/brand/products/[id]">) {
  return (
    <main id="main" className="wrap brand-dash brand-edit">
      <Suspense fallback={<div className="page-wait" aria-busy="true"><span className="sr-only">Loading…</span></div>}>
        <Editor {...props} />
      </Suspense>
    </main>
  );
}

async function Editor({ params, searchParams }: PageProps<"/brand/products/[id]">) {
  const [{ id }, query, brands] = await Promise.all([params, searchParams, myBrands()]);
  if (!brands?.length) notFound();
  let product: Editing | null = null;
  let brandId: number;
  if (id === "new") {
    brandId = Number(query.brand ?? brands[0].id);
  } else {
    if (!/^\d{1,12}$/.test(id)) notFound();
    const { data } = await adminDb().from("products")
      .select("id, brand_id, name, colour, print_side, details, price_paise, mrp_paise, status, design_source, licence_doc, review_note, product_images(side, path), product_variants(size, stock)")
      .eq("id", Number(id)).maybeSingle()
      .overrideTypes<{ id: number; brand_id: number; name: string; colour: string; print_side: string | null; details: Editing["details"]; price_paise: number; mrp_paise: number;
        status: string; design_source: Editing["source"]; licence_doc: string | null; review_note: string | null; product_images: { side: string; path: string }[];
        product_variants: { size: string; stock: number }[] } | null, { merge: false }>();
    if (!data || !["draft", "in_review", "rejected"].includes(data.status)) notFound();
    brandId = data.brand_id;
    product = {
      id: data.id, name: data.name, colour: data.colour, printSide: data.print_side, details: data.details,
      price: data.price_paise, mrp: data.mrp_paise, source: data.design_source, hasLicence: !!data.licence_doc, note: data.review_note,
      photos: data.product_images.map((i) => ({ side: i.side, src: photoUrl(i.path) })),
      sizes: data.product_variants,
    };
  }
  const brand = brands.find((b) => b.id === brandId);
  if (!brand) notFound();
  return (
    <>
      <nav className="crumbs" aria-label="Breadcrumb"><Link href={`/brand?brand=${brand.id}`}>{brand.name}</Link><span aria-hidden="true">/</span><span aria-current="page">{product ? product.name : "New product"}</span></nav>
      <h1 className="page-title">{product ? "Edit product" : "Add a product"}</h1>
      {product?.note && <p className="box brand-note"><b>From pickd:</b> {product.note}</p>}
      <BrandProductForm brandId={brand.id} product={product} />
    </>
  );
}
