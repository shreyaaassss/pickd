"use client";
import Link from "next/link";
import { teeHref } from "@/lib/shop";
import type { Tab } from "@/lib/types";
import { useShop } from "./shop-provider";

type Props = { tab: Tab; className?: string; children: React.ReactNode; onOpen?: () => void };

/** Opens the Celestial Store on the home page, already filtered. */
export function TeeLink({ tab, className, children, onOpen }: Props) {
  const { setTab } = useShop();
  return <Link href={teeHref(tab)} className={className} onClick={() => { setTab(tab); onOpen?.(); }}>{children}</Link>;
}
