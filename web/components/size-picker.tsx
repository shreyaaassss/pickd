"use client";
import type { Product } from "@/lib/types";

type Props = { product: Product; picked: string | null; onPick: (size: string) => void; legend?: string; labelledBy?: string };

export function SizePicker({ product, picked, onPick, legend, labelledBy }: Props) {
  return (
    <fieldset className="sizes" aria-labelledby={labelledBy}>
      {legend && <legend className="sr-only">{legend}</legend>}
      {product.sizes.map(({ size, stock }) => {
        const low = stock > 0 && stock < 5;
        return (
          <button key={size} type="button" className="size" aria-pressed={size === picked} disabled={!stock} onClick={() => onPick(size)}
            aria-label={`${size}${!stock ? ", sold out" : low ? `, only ${stock} left` : ""}`}>
            {size}{low && <small>{stock} left</small>}
          </button>
        );
      })}
    </fieldset>
  );
}
