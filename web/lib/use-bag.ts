"use client";
import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useMemo, useState } from "react";
import { saveBag, saveWish, syncAccount } from "@/app/actions";
import { MAX_QTY } from "./shop";
import type { BagLine, Coupon, Hold, Product } from "./types";
import { readLocal, useLocal } from "./use-local";
import type { useStock } from "./use-stock";

const BAG = "pickd-bag", WISH = "pickd-wish";
const NO_LINES: BagLine[] = [];
const NO_SLUGS: string[] = [];
type Account = { userId: string; bag: BagLine[]; wishes: string[] };
export type BagItem = { product: Product; sku: string; size: string; stock: number; qty: number };

/** The server says how long is left, so a wrong clock on the phone doesn't matter. */
export const startHold = ({ seconds, items }: { seconds: number; items: BagLine[] }): Hold => ({ until: Date.now() + seconds * 1000, items });

const setLine = (bag: BagLine[], sku: string, qty: number) =>
  !qty ? bag.filter((l) => l.sku !== sku)
  : bag.some((l) => l.sku === sku) ? bag.map((l) => (l.sku === sku ? { sku, qty } : l))
  : [...bag, { sku, qty }];

/**
 * Bag and wishlist. Signed out, they live in this browser. On sign-in they move into the
 * account, and from then on every change shows at once and is saved to the database.
 */
export function useBag(products: Product[], { live, setHold }: Pick<ReturnType<typeof useStock>, "live" | "setHold">, showToast: (text: string) => void) {
  const { isLoaded, userId } = useAuth();
  const [localBag, setLocalBag] = useLocal<BagLine[]>(BAG, NO_LINES);
  const [localWishes, setLocalWishes] = useLocal<string[]>(WISH, NO_SLUGS);
  const [account, setAccount] = useState<Account | null>(null);
  const [failedFor, setFailedFor] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!userId) return;
    let stale = false;
    (async () => {
      for (;;) {
        const bag = readLocal(BAG, NO_LINES), wishes = readLocal(WISH, NO_SLUGS);
        const res = await syncAccount(bag, wishes).catch(() => null);
        if (stale) return;
        if (!res?.ok) return setFailedFor(userId);
        // Something was added while this was running: bring that over too
        if (JSON.stringify([readLocal(BAG, NO_LINES), readLocal(WISH, NO_SLUGS)]) !== JSON.stringify([bag, wishes])) continue;
        setLocalBag(NO_LINES); setLocalWishes(NO_SLUGS);
        setFailedFor(null);
        setHold(res.hold && startHold(res.hold));
        return setAccount({ userId, bag: res.bag, wishes: res.wishes });
      }
    })();
    return () => { stale = true; };
  }, [userId, attempt, setLocalBag, setLocalWishes, setHold]);

  const mine = userId && account?.userId === userId ? account : null;
  const bag = mine?.bag ?? localBag, savedWishes = mine?.wishes ?? localWishes;
  const reload = useCallback(() => { setFailedFor(null); setAttempt((n) => n + 1); }, []);
  const saved = useCallback((work: Promise<{ ok: boolean }>) => {
    work.catch(() => ({ ok: false })).then((r) => {
      if (r.ok) return;
      showToast("Couldn't save that. Showing your last saved bag.");
      reload();
    });
  }, [showToast, reload]);

  const change = useCallback((lines: BagLine[]) => {
    const apply = (b: BagLine[]) => lines.reduce((now, l) => setLine(now, l.sku, l.qty), b);
    if (!mine) return setLocalBag(apply);
    setAccount((a) => a && { ...a, bag: apply(a.bag) });
    saved(saveBag(lines));
  }, [mine, setLocalBag, saved]);

  const bySku = useMemo(() => new Map(products.map(live).flatMap((product) => product.sizes.map((s) => [s.sku, { product, ...s }] as const))), [products, live]);
  const items: BagItem[] = useMemo(() => bag.flatMap((l) => { const v = bySku.get(l.sku); return v ? [{ ...v, qty: l.qty }] : []; }), [bag, bySku]);
  const qtyOf = (sku: string) => bag.find((l) => l.sku === sku)?.qty ?? 0;

  const wishes = useMemo(() => savedWishes.filter((s) => products.some((p) => p.slug === s)), [savedWishes, products]);
  const setWish = (slug: string, on: boolean) => {
    const apply = (l: string[]) => (on ? [...l.filter((s) => s !== slug), slug] : l.filter((s) => s !== slug));
    if (!mine) return setLocalWishes(apply);
    setAccount((a) => a && { ...a, wishes: apply(a.wishes) });
    saved(saveWish(slug, on));
  };

  const [coupon, setCoupon] = useLocal<Coupon | null>("pickd-coupon", null);

  return {
    items, bagCount: items.reduce((n, l) => n + l.qty, 0),
    /** False until we know whose bag to show, and have it */
    bagReady: isLoaded && (!userId || !!mine), bagFailed: !!userId && failedFor === userId, reloadBag: reload,
    addToBag: (sku: string) => change([{ sku, qty: Math.min(MAX_QTY, qtyOf(sku) + 1) }]),
    setQty: (sku: string, qty: number) => change([{ sku, qty: Math.max(0, Math.min(MAX_QTY, qty)) }]),
    changeSize: (from: string, to: string) => change([{ sku: to, qty: Math.min(MAX_QTY, qtyOf(from) + qtyOf(to)) }, { sku: from, qty: 0 }]),
    /** After an order the database has already emptied the bag */
    bagOrdered: () => { setAccount((a) => a && { ...a, bag: [] }); setCoupon(null); setHold(null); },
    wishes, setWish,
    toggleWish: (slug: string) => {
      const on = !wishes.includes(slug);
      setWish(slug, on);
      showToast(on ? "Saved to wishlist" : "Removed from wishlist");
    },
    coupon, setCoupon,
  };
}
