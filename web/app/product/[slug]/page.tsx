import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProductCard } from "@/components/product-card";
import { ProductView } from "@/components/product-view";
import { TeeLink } from "@/components/tee-link";
import { getCatalogue } from "@/lib/catalogue";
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

export default async function ProductPage({ params }: Props) {
  const { product, products } = await find(params);
  if (!product) notFound();
  return (
    <>
      <main id="main" className="wrap">
        <nav className="crumbs" aria-label="Breadcrumb">
          <Link href="/">Home</Link><span aria-hidden="true">/</span><TeeLink tab="all">Celestial Store</TeeLink><span aria-hidden="true">/</span><span aria-current="page">{product.name}</span>
        </nav>
        <ProductView key={product.slug} product={product} />
      </main>
      <section className="section" aria-labelledby="alsoTitle">
        <div className="wrap trend-head"><h2 className="split-title" id="alsoTitle"><span>You may</span> <b>also like</b></h2></div>
        <div className="grid">{similarTo(product, products).slice(0, 4).map((p, i) => <ProductCard key={p.slug} product={p} index={i} />)}</div>
      </section>
    </>
  );
}
