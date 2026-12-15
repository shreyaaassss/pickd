"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { teeHref } from "@/lib/shop";
import type { Tab } from "@/lib/types";
import { AccountButton, HeaderAccount } from "./account";
import { Icon } from "./icon";
import { Logo } from "./logo";
import { useShop } from "./shop-provider";

const MENU: { label: string; tab: Tab }[] = [
  { label: "New In", tab: "all" }, { label: "Celestial Store", tab: "all" },
  { label: "Back Print", tab: "back" }, { label: "Front Print", tab: "front" },
  { label: "Black Tees", tab: "black" }, { label: "White Tees", tab: "white" },
];

function Count({ n }: { n: number }) {
  // A new key restarts the little bump animation whenever the number changes
  return <span key={n} className={n ? "count bump" : "count"} hidden={!n}>{n}</span>;
}

function Categories({ home }: { home: boolean }) {
  const { tab, menu, setTab } = useShop();
  const isOn = (m: (typeof MENU)[number]) => home && m.tab === tab && (tab !== "all" || m.label === menu);
  return MENU.map((m) => (
    <Link key={m.label} href={teeHref(m.tab)} className={isOn(m) ? "active" : undefined} aria-current={isOn(m) || undefined} onClick={() => setTab(m.tab, m.label)}>{m.label}</Link>
  ));
}
/** Underlines the chosen category, on the home page only. */
const CategoriesHere = () => <Categories home={usePathname() === "/"} />;

export function Header() {
  const { area, minutes, setLocationOpen, bagCount, wishes, setTab } = useShop();
  const [drawer, setDrawer] = useState(false);
  const [search, setSearch] = useState(false);
  const menuBtn = useRef<HTMLButtonElement>(null), closeBtn = useRef<HTMLButtonElement>(null);
  const mins = minutes(20);

  useEffect(() => {
    if (!drawer) return;
    const opener = menuBtn.current;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setDrawer(false); };
    document.body.style.overflow = "hidden";
    closeBtn.current?.focus();
    addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      removeEventListener("keydown", onKey);
      opener?.focus({ preventScroll: true });
    };
  }, [drawer]);

  return (
    <>
      <header className="header">
        <div className="header-bar">
          <div className="header-left">
            <button ref={menuBtn} className="icon-btn" id="menuBtn" aria-label="Open menu" aria-expanded={drawer} aria-controls="drawer" onClick={() => setDrawer(true)}><Icon name="menu" /></button>
            <button className="eta-pill" aria-label={`Delivery in ${mins} minutes to ${area.name}, ${area.pin}. Change pincode`} onClick={() => setLocationOpen(true)}>
              <Icon name="bolt" className="bolt" />
              <span><b>Delivery in {mins} min</b><small>{area.name}, {area.pin} <Icon name="chev-down" /></small></span>
            </button>
          </div>
          <Link href="/" className="logo" aria-label="pickd home"><Logo base="black" /></Link>
          <nav className="header-right" aria-label="Account">
            <button className="icon-btn" id="searchBtn" aria-label="Search" aria-expanded={search} aria-controls="searchPanel" onClick={() => setSearch(!search)}><Icon name="search" /></button>
            <Link href="/bag#wishlist" className="icon-btn hide-sm" aria-label={`Wishlist, ${wishes.length} saved`}><Icon name="heart" /><Count n={wishes.length} /></Link>
            <Link href="/bag" className="icon-btn" aria-label={`Bag, ${bagCount} ${bagCount === 1 ? "item" : "items"}`}><Icon name="bag" /><Count n={bagCount} /></Link>
            <HeaderAccount />
          </nav>
        </div>
        <div className="search-panel" id="searchPanel" hidden={!search}>
          <form role="search" onSubmit={(e) => e.preventDefault()}>
            <label htmlFor="q" className="sr-only">Search</label>
            <Icon name="search" />
            {search && <input id="q" type="search" placeholder="Search Celestial tees…" autoFocus />}
          </form>
        </div>
        <nav className="nav" aria-label="Categories">
          <Suspense fallback={<Categories home={false} />}><CategoriesHere /></Suspense>
        </nav>
      </header>

      <div className="drawer-scrim" hidden={!drawer} onClick={() => setDrawer(false)} />
      <aside className="drawer" id="drawer" aria-label="Menu" hidden={!drawer}>
        <div className="drawer-head">
          <Logo base="black" />
          <button ref={closeBtn} className="icon-btn" aria-label="Close menu" onClick={() => setDrawer(false)}><Icon name="close" /></button>
        </div>
        <nav aria-label="Menu">
          {MENU.map((m) => (
            <Link key={m.label} href={teeHref(m.tab)} onClick={() => { setTab(m.tab, m.label); setDrawer(false); }}>{m.label}</Link>
          ))}
          <Link href="/orders" onClick={() => setDrawer(false)}>My orders</Link>
          <Link href="/credits" onClick={() => setDrawer(false)}>pickd credits</Link>
        </nav>
        <div className="drawer-foot"><AccountButton className="drawer-link" onOpen={() => setDrawer(false)} /><a href="#">Help</a></div>
      </aside>
    </>
  );
}
