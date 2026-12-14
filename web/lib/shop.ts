import type { Area, Product, Tab } from "./types";

export const HUB = { pin: "411002", name: "Pune City", radiusKm: 30 };
export const MAX_QTY = 5;

export const inr = (paise: number) => "₹" + Math.round(paise / 100).toLocaleString("en-IN");
export const offPct = (p: Pick<Product, "price" | "mrp">) => Math.round((1 - p.price / p.mrp) * 100);
/** Minutes to reach an area: the further the pincode, the longer it takes (always under an hour). */
export const etaFor = (base: number, area?: Pick<Area, "km">) => Math.min(59, base + Math.round(area?.km ?? 0));
export const notServed = (pin: string) =>
  `We don't deliver to ${pin} yet. pickd delivers within ${HUB.radiusKm} km of ${HUB.name}, Pune (${HUB.pin}).`;

const tagsOf = (p: Product) => [p.colour, p.printSide];
export const inTab = (p: Product, tab: Tab) => tab === "all" || tagsOf(p).includes(tab);
/** Most similar first: same print side and colour, then the rest. */
export const similarTo = (p: Product, all: Product[]) => {
  const score = (x: Product) => tagsOf(p).filter((t) => tagsOf(x).includes(t)).length;
  return all.filter((x) => x.slug !== p.slug).sort((a, b) => score(b) - score(a));
};
export const teeHref = (tab: Tab) => `/#tees${tab === "all" ? "" : `-${tab}`}`;
