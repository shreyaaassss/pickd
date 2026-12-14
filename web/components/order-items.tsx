import Image from "next/image";
import Link from "next/link";
import { inr } from "@/lib/shop";
import type { Product } from "@/lib/types";

export type OrderItem = { id: number; sku: string; product_name: string; size: string; quantity: number; unit_price_paise: number };

/** The tees in one order. Once it is delivered, each has a link to review it. */
export function OrderItems({ items, products, delivered }: { items: OrderItem[]; products: Product[]; delivered: boolean }) {
  return (
    <div className="mini-items">
      {items.map((i) => {
        const tee = products.find((p) => p.sizes.some((s) => s.sku === i.sku)), src = tee?.views[0]?.src;
        return (
          <div key={i.id} className="mini">
            {src ? <Image src={src} alt="" width={900} height={1200} sizes="56px" /> : <span />}
            <div>
              <p>{i.product_name}</p><small>Size {i.size} · Qty {i.quantity}</small>
              {delivered && tee && <Link className="text-link review-link" href={`/product/${tee.slug}#reviews`}>Review<span className="sr-only"> {i.product_name}</span></Link>}
            </div>
            <b>{inr(i.unit_price_paise * i.quantity)}</b>
          </div>
        );
      })}
    </div>
  );
}
