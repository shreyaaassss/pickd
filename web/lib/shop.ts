import type { Area, Product, Tab } from "./types";

export const HUB = { pin: "411002", name: "Pune City", radiusKm: 30 };
export const MAX_QTY = 5;
/** Placeholder while pickd is a demo: shown and dialled as is, so no real call goes through. */
export const SUPPORT = { phone: "+91 00000 00000", tel: "+910000000000", hours: "9 am to 9 pm, every day" };

export const inr = (paise: number) => "₹" + Math.round(paise / 100).toLocaleString("en-IN");
export const offPct = (p: Pick<Product, "price" | "mrp">) => Math.round((1 - p.price / p.mrp) * 100);
/** Minutes to reach an area: the further the pincode, the longer it takes (always under an hour). */
export const etaFor = (base: number, area?: Pick<Area, "km">) => Math.min(59, base + Math.round(area?.km ?? 0));
export const notServed = (pin: string) =>
  `We don't deliver to ${pin} yet. pickd delivers within ${HUB.radiusKm} km of ${HUB.name}, Pune (${HUB.pin}).`;

const tagsOf = (p: Product) => [p.colour, p.printSide];
export const inTab = (p: Product, tab: Tab) => tab === "all" || tagsOf(p).includes(tab);
/**
 * Most similar first (same print side and colour), then the most recommended. Tees with nothing
 * left to buy are left out.
 */
export const similarTo = (p: Product, all: Product[], rank: ReadonlyMap<string, number> = new Map()) => {
  const shared = (x: Product) => tagsOf(p).filter((t) => tagsOf(x).includes(t)).length;
  return all.filter((x) => x.slug !== p.slug && x.sizes.some((s) => s.stock > 0))
    .sort((a, b) => shared(b) - shared(a) || (rank.get(b.slug) ?? 0) - (rank.get(a.slug) ?? 0));
};
/** Most recommended first, leaving out tees with nothing left to buy. */
export const trending = (all: Product[], rank: ReadonlyMap<string, number>) =>
  all.filter((x) => x.sizes.some((s) => s.stock > 0)).sort((a, b) => (rank.get(b.slug) ?? 0) - (rank.get(a.slug) ?? 0));
export const teeHref = (tab: Tab) => `/#tees${tab === "all" ? "" : `-${tab}`}`;

export const fmtPhone = (p: string) => `+91 ${p.slice(0, 5)} ${p.slice(5)}`;
export const addressLine = (a: { line1: string; line2: string; landmark: string | null; pin: string }) =>
  `${a.line1}, ${a.line2}${a.landmark ? `, near ${a.landmark}` : ""}, Pune ${a.pin}`;
/** A random id. Unlike crypto.randomUUID, this also works when testing over plain http on a phone. */
export function newKey() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("").replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
}
