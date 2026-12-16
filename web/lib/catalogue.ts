import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { adminDb, publicDb } from "./db";
import { toCoupon, toFees } from "./rows";
import type { Catalogue, Details, Side } from "./types";

type Row = {
  slug: string; name: string; colour: string; print_side: Side | null; details: Details;
  price_paise: number; mrp_paise: number; base_minutes: number;
  brands: { name: string };
  product_images: { side: Side; path: string; position: number }[];
  product_variants: { sku: string; size: string; stock: number; held: number; position: number }[];
};

/** Celestial's photos ship with the site; brands' photos live in Supabase storage. */
export const photoUrl = (path: string) =>
  path.startsWith("brands/") ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/product-photos/${path}` : `/${path}`;

/** Coupons shown to everyone in the bag. Any other active code works too, but must be typed in. */
const ADVERTISED = ["PICKD10", "FIRST100"];

/**
 * Everything on sale, read with the public key so the database's own access rules apply.
 * The server refreshes it every minute and a browser may keep it for 5. Open pages get live stock
 * on top of this (lib/use-stock.ts), and placing an order always checks the current price.
 */
export async function getCatalogue(): Promise<Catalogue> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 60, expire: 3600 }); // under 300, Next.js leaves this out of instant navigations
  cacheTag("catalogue");

  const db = publicDb();
  const [products, areas, settings, coupons] = await Promise.all([
    db.from("products")
      .select("slug, name, colour, print_side, details, price_paise, mrp_paise, base_minutes, brands!inner(name), product_images(side, path, position), product_variants(sku, size, stock, held, position)")
      .order("id")
      .order("position", { referencedTable: "product_images" })
      .order("position", { referencedTable: "product_variants" })
      .overrideTypes<Row[], { merge: false }>(),
    db.from("service_areas").select("pincode, name, distance_km").order("distance_km"),
    db.from("store_settings").select().single(),
    adminDb().from("coupons").select().eq("active", true).in("code", ADVERTISED),
  ]);
  const failed = products.error ?? areas.error ?? settings.error ?? coupons.error;
  if (failed) throw new Error(`Could not load the catalogue: ${failed.message}`);

  return {
    products: products.data!.map((p) => ({
      slug: p.slug, name: p.name, brand: p.brands.name, colour: p.colour, printSide: p.print_side,
      price: p.price_paise, mrp: p.mrp_paise, baseMinutes: p.base_minutes, details: p.details,
      views: p.product_images.map((v) => ({ side: v.side, src: photoUrl(v.path) })),
      sizes: p.product_variants.map(({ sku, size, stock, held }) => ({ sku, size, stock: Math.max(0, stock - held) })),
    })),
    areas: areas.data!.map((a) => ({ pin: a.pincode, name: a.name, km: Number(a.distance_km) })),
    fees: toFees(settings.data!),
    coupons: coupons.data!.map(toCoupon).sort((a, b) => ADVERTISED.indexOf(a.code) - ADVERTISED.indexOf(b.code)),
  };
}
