"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { releaseHold } from "@/app/actions";
import type { Hold, Product } from "./types";

type Row = { sku: string; stock: number; held: number };
const COLUMNS = "sku, stock, held";

/** One connection per tab, loaded after the page is usable. Reads only what every visitor may see. */
let client: Promise<import("@supabase/supabase-js").SupabaseClient> | undefined;
const connect = () => (client ??= import("@supabase/supabase-js").then(({ createClient }) =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } })));

/**
 * Stock as it is right now, pushed by the database whenever it changes. Until it connects, or if it
 * can't, pages show the saved catalogue's numbers; the database still checks every hold and order.
 */
export function useStock() {
  const [rows, setRows] = useState<ReadonlyMap<string, Row>>(new Map());
  const [hold, setHold] = useState<Hold | null>(null);

  const refresh = useCallback(async () => {
    const { data } = await (await connect()).from("product_variants").select(COLUMNS).overrideTypes<Row[], { merge: false }>();
    if (data) setRows(new Map(data.map((r) => [r.sku, r])));
  }, []);

  useEffect(() => {
    let stop = () => {}, gone = false;
    const again = () => { if (document.visibilityState === "visible") refresh().catch(() => {}); };
    connect().then((db) => {
      if (gone) return;
      const channel = db.channel("stock")
        .on<Row>("postgres_changes", { event: "UPDATE", schema: "public", table: "product_variants" }, ({ new: r }) =>
          setRows((now) => new Map(now).set(r.sku, { sku: r.sku, stock: r.stock, held: r.held })))
        // Also runs after a dropped connection comes back, to catch up on what was missed
        .subscribe((status) => { if (status === "SUBSCRIBED") again(); });
      stop = () => { db.removeChannel(channel); };
    }).catch(() => {});
    document.addEventListener("visibilitychange", again); // phones pause hidden tabs
    return () => { gone = true; stop(); document.removeEventListener("visibilitychange", again); };
  }, [refresh]);

  /** How many this shopper can have: what's free, plus what they are holding themselves */
  const free = useCallback((sku: string, fallback: number) => {
    const r = rows.get(sku);
    return r ? Math.max(0, Math.min(r.stock, r.stock - r.held + (hold?.items.find((i) => i.sku === sku)?.qty ?? 0))) : fallback;
  }, [rows, hold]);
  const live = useCallback((p: Product): Product => ({ ...p, sizes: p.sizes.map((s) => ({ ...s, stock: free(s.sku, s.stock) })) }), [free]);

  const current = useRef<Hold | null>(null);
  useEffect(() => { current.current = hold; }, [hold]);
  /** Gives the sizes back. Ours are forgotten only once the new numbers are in, so they never flash "sold out". */
  const endHold = useCallback(async () => {
    const ending = current.current;
    await releaseHold().catch(() => null); // if this fails, the hold still runs out by itself
    await refresh().catch(() => {});
    setHold((h) => (h === ending ? null : h));
  }, [refresh]);

  return { live, hold, setHold, endHold, refreshStock: refresh };
}
