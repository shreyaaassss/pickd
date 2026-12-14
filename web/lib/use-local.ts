"use client";
import { useCallback, useMemo, useSyncExternalStore } from "react";

const CHANGED = "pickd:local";

function subscribe(onChange: () => void) {
  addEventListener("storage", onChange); // another tab
  addEventListener(CHANGED, onChange); // this tab
  return () => { removeEventListener("storage", onChange); removeEventListener(CHANGED, onChange); };
}
const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const parse = <T,>(raw: string | null, fallback: T): T => {
  try { return raw === null ? fallback : (JSON.parse(raw) as T); } catch { return fallback; }
};

export const readLocal = <T,>(key: string, fallback: T) => parse(read(key), fallback);

/** A value saved in this browser. The server, and the first paint, always see the fallback. */
export function useLocal<T>(key: string, fallback: T) {
  const raw = useSyncExternalStore(subscribe, () => read(key), () => null);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- fallback is a constant at every call site
  const value = useMemo(() => parse(raw, fallback), [raw]);
  const set = useCallback((next: T | ((now: T) => T)) => {
    const v = typeof next === "function" ? (next as (now: T) => T)(parse(read(key), fallback)) : next;
    try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode: lasts until reload */ }
    dispatchEvent(new Event(CHANGED));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return [value, set] as const;
}
