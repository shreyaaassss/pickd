"use client";
import { useEffect } from "react";
import { recordView } from "@/app/actions";

/** Tells the server a tee was looked at, at most once a day per tee in this browser. */
export function ViewCounter({ slug }: { slug: string }) {
  useEffect(() => {
    const key = `pickd-viewed-${slug}`, today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    try {
      if (localStorage.getItem(key) === today) return;
      localStorage.setItem(key, today);
    } catch { /* private browsing: count it anyway */ }
    recordView(slug).catch(() => {});
  }, [slug]);
  return null;
}
