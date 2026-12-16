import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { adminDb } from "./db";

/**
 * Every tee's recommendation score (0 to 1) from recent sales, views, ratings and stock, worked
 * out by the database (ranked_products). Refreshed every few minutes. If it can't be read, the
 * shop simply keeps its usual order.
 */
export async function getRanking(): Promise<Map<string, number>> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 300, expire: 3600 });
  cacheTag("ranking");
  const { data, error } = await adminDb().rpc("ranked_products");
  if (error) {
    console.error(`pickd: could not load the ranking: ${error.message}`);
    return new Map();
  }
  return new Map((data as { slug: string; score: number | string }[]).map((r) => [r.slug, Number(r.score)]));
}
