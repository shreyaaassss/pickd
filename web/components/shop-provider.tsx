"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { HUB, MAX_QTY, etaFor } from "@/lib/shop";
import type { Area, Catalogue, Product, Tab } from "@/lib/types";
import { useLocal } from "@/lib/use-local";

type BagLine = { sku: string; qty: number };
type Sheet = { product: Product; size: string | null } | null;
const NO_LINES: BagLine[] = [];
const NO_SLUGS: string[] = [];
const KNOWN_TAB = /^#tees(?:-(back|front|black|white))?$/;

function useShopState({ products, areas, freeDeliveryMin }: Catalogue) {
  /* Bag and wishlist: kept in this browser until the bag page moves over to accounts */
  const [savedBag, setBag] = useLocal<BagLine[]>("pickd-bag", NO_LINES);
  const [savedWishes, setWishes] = useLocal<string[]>("pickd-wish", NO_SLUGS);
  const skus = useMemo(() => new Set(products.flatMap((p) => p.sizes.map((s) => s.sku))), [products]);
  const bagCount = savedBag.reduce((n, l) => n + (skus.has(l.sku) ? l.qty : 0), 0);
  const wishes = useMemo(() => savedWishes.filter((s) => products.some((p) => p.slug === s)), [savedWishes, products]);
  const addToBag = useCallback((sku: string) => setBag((bag) => {
    const line = bag.find((l) => l.sku === sku);
    return line
      ? bag.map((l) => (l === line ? { ...l, qty: Math.min(MAX_QTY, l.qty + 1) } : l))
      : [...bag, { sku, qty: 1 }];
  }), [setBag]);

  /* Delivery area: the shopper's saved pincode, else the Pune City hub */
  const [pin, setPin] = useLocal<string>("pickd-pin", "");
  const findArea = useCallback((p: string): Area | undefined => areas.find((a) => a.pin === p), [areas]);
  const area = findArea(pin) ?? findArea(HUB.pin) ?? { ...HUB, km: 0 };
  const minutes = (base: number) => etaFor(base, area);

  /* Toast */
  const [toast, setToast] = useState({ text: "", show: false });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const showToast = useCallback((text: string) => {
    setToast({ text, show: true });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast((t) => ({ ...t, show: false })), 2600);
  }, []);
  const toggleWish = (slug: string) => {
    const on = !wishes.includes(slug);
    setWishes((l) => (on ? [...l.filter((s) => s !== slug), slug] : l.filter((s) => s !== slug)));
    showToast(on ? "Saved to wishlist" : "Removed from wishlist");
  };

  /* Store filter, shared by the menu, tiles, hero buttons and tabs. "menu" is the clicked
     menu entry: New In and Celestial Store both mean "all", so the last one clicked is underlined. */
  const [filter, setFilter] = useState<{ tab: Tab; menu: string }>({ tab: "all", menu: "New In" });
  const setTab = useCallback((tab: Tab, menu?: string) => setFilter((f) => ({ tab, menu: menu ?? f.menu })), []);
  useEffect(() => {
    const fromHash = () => {
      const m = location.hash.match(KNOWN_TAB);
      if (m?.[1]) setTab(m[1] as Tab);
    };
    fromHash();
    addEventListener("hashchange", fromHash);
    return () => removeEventListener("hashchange", fromHash);
  }, [setTab]);

  const [sheet, setSheet] = useState<Sheet>(null);
  const [locationOpen, setLocationOpen] = useState(false);

  return {
    products, areas, freeDeliveryMin, bagCount, addToBag, wishes, toggleWish,
    pin, setPin, findArea, area, minutes, toast, showToast,
    tab: filter.tab, menu: filter.menu, setTab, sheet, setSheet, locationOpen, setLocationOpen,
  };
}

const ShopContext = createContext<ReturnType<typeof useShopState> | null>(null);

export function ShopProvider({ catalogue, children }: { catalogue: Catalogue; children: React.ReactNode }) {
  return <ShopContext value={useShopState(catalogue)}>{children}</ShopContext>;
}
export function useShop() {
  const shop = useContext(ShopContext);
  if (!shop) throw new Error("useShop needs <ShopProvider>");
  return shop;
}
