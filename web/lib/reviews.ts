import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { publicDb } from "./db";
import type { Reviews } from "./types";

type Row = { id: number; rating: number; body: string | null; author_name: string; size: string; created_at: string; brands: { name: string } };
const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

/** Approved reviews of one tee, newest first. A problem here never stops the tee being sold. */
export async function getReviews(slug: string): Promise<Reviews> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 60, expire: 3600 }); // under 300, Next.js leaves this out of instant navigations
  cacheTag("reviews");
  const db = publicDb();
  const [list, rating] = await Promise.all([
    db.from("reviews").select("id, rating, body, author_name, size, created_at, brands!inner(name), products!inner(slug)")
      .eq("products.slug", slug).order("created_at", { ascending: false }).limit(50).overrideTypes<Row[], { merge: false }>(),
    db.from("product_ratings").select("average, total").eq("slug", slug).maybeSingle(),
  ]);
  const failed = list.error ?? rating.error;
  if (failed) console.error(`pickd: could not load reviews: ${failed.message}`);
  if (failed || !rating.data) return { average: 0, total: 0, list: [] };
  return {
    average: Number(rating.data.average), total: rating.data.total,
    list: list.data!.map((r) => ({ id: r.id, rating: r.rating, body: r.body, name: r.author_name, size: r.size, brand: r.brands.name, date: day.format(new Date(r.created_at)) })),
  };
}
