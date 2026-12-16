import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ProductCard } from "@/components/product-card";
import { ProductView } from "@/components/product-view";
import { ReportDesign } from "@/components/report-design";
import { ReviewSection } from "@/components/reviews";
import { TeeLink } from "@/components/tee-link";
import { ViewCounter } from "@/components/view-counter";
import { getCatalogue } from "@/lib/catalogue";
import { getRanking } from "@/lib/ranking";
import { getReviews } from "@/lib/reviews";
import { similarTo } from "@/lib/shop";

type Props = PageProps<"/product/[slug]">;
const find = async (params: Props["params"]) => {
  const [{ slug }, { products }] = await Promise.all([params, getCatalogue()]);
  return { products, product: products.find((p) => p.slug === slug) };
};

export async function generateStaticParams() {
  return (await getCatalogue()).products.map(({ slug }) => ({ slug }));
}
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { product } = await find(params);
  if (!product) return { title: "Product not found" };
  return { title: product.name, description: product.details.intro, openGraph: { images: product.views.slice(0, 1).map((v) => v.src) } };
}

// The address is read inside Suspense so this page can also be rebuilt on the running server
// when stock or prices change. Reading it outside works at build time, then fails live.
export default function ProductPage({ params }: Props) {
  return (
    <Suspense fallback={<main id="main" className="wrap page-wait" aria-busy="true"><span className="sr-only">Loading…</span></main>}>
      <Product params={params} />
    </Suspense>
  );
}

async function Product({ params }: Pick<Props, "params">) {
  const { product, products } = await find(params);
  if (!product) notFound();
  const [reviews, rank] = await Promise.all([getReviews(product.slug), getRanking()]);
  return (
    <>
      <main id="main" className="wrap">
        <nav className="crumbs" aria-label="Breadcrumb">
          <Link href="/">Home</Link><span aria-hidden="true">/</span><TeeLink tab="all">{product.brand === "Celestial" ? "Celestial Store" : "All tees"}</TeeLink><span aria-hidden="true">/</span><span aria-current="page">{product.name}</span>
        </nav>
        <ViewCounter slug={product.slug} />
        <ProductView key={product.slug} product={product} rating={{ average: reviews.average, total: reviews.total }} />
        <div className="report-design-row">Sold by {product.brand}. <ReportDesign slug={product.slug} name={product.name} /></div>
      </main>
      <ReviewSection slug={product.slug} name={product.name} reviews={reviews} />
      <section className="section" aria-labelledby="alsoTitle">
        <div className="wrap trend-head"><h2 className="split-title" id="alsoTitle"><span>You may</span> <b>also like</b></h2></div>
        <div className="grid">{similarTo(product, products, rank).slice(0, 4).map((p, i) => <ProductCard key={p.slug} product={p} index={i} />)}</div>
      </section>
    </>
  );
}
