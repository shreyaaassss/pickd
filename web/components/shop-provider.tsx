"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { HUB, etaFor } from "@/lib/shop";
import type { Area, Catalogue, Product, Tab } from "@/lib/types";
import { useBag } from "@/lib/use-bag";
import { useLocal } from "@/lib/use-local";
import { useStock } from "@/lib/use-stock";

type Sheet = { product: Product; size: string | null } | null;
const KNOWN_TAB = /^#tees(?:-(back|front|black|white))?$/;

function useShopState({ products, areas, fees, coupons }: Catalogue) {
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

  const stock = useStock();
  const bag = useBag(products, stock, showToast);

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
    products, areas, fees, coupons, ...stock, ...bag,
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
