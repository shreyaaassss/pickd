import { matchSize } from "./vendor/size-chart-match/index.ts";

/** Celestial's own chart, in inches: size, chest, length, shoulder, sleeve opening. They measure the chest flat, so it is doubled here to go all the way round. */
export const SIZE_CHART = [["S", 42, 27.5, 6.5, 6.5], ["M", 44, 28.5, 7, 7], ["L", 46, 29.5, 7.5, 7.5], ["XL", 48, 30.5, 8, 7.75], ["XXL", 50, 31.5, 8.5, 8]] as const;

/** Room between the body and the tee, in inches. 5 is how the tees are cut; 3 is one size down. */
export const FITS = { closer: { label: "Closer", ease: 3 }, oversized: { label: "Oversized", ease: 5 }, roomy: { label: "Extra roomy", ease: 7 } } as const;
export type FitChoice = keyof typeof FITS;
export type Unit = "in" | "cm";
/** Always inches; "unit" is only how the shopper likes to see them. */
export type BodySize = { chest: number; waist: number | null; fit: FitChoice; unit: Unit };
export type SizeAdvice = { size: string; between: string | null; note: string };

export const LIMITS = { chest: [28, 65], waist: [22, 65] } as const;
const CM = 2.54;
export const toInches = (n: number, unit: Unit) => (unit === "cm" ? n / CM : n);
export const fromInches = (n: number, unit: Unit) => Math.round((unit === "cm" ? n * CM : n) * 10) / 10;
const within = (n: unknown, [min, max]: readonly [number, number]) => typeof n === "number" && n >= min && n <= max;

/** What's saved in the browser can be old or edited, so it is checked before use. */
export const isBodySize = (b: unknown): b is BodySize => {
  const x = b as BodySize | null;
  return !!x && within(x.chest, LIMITS.chest) && (x.waist === null || within(x.waist, LIMITS.waist)) && Object.hasOwn(FITS, x.fit) && (x.unit === "in" || x.unit === "cm");
};

/** The best of the sizes this tee comes in, or null when none of them is on the chart. */
export function adviseSize(body: BodySize, sizes: string[]): SizeAdvice | null {
  const rows = SIZE_CHART.filter(([size]) => sizes.includes(size));
  if (!rows.length) return null;
  const { ease } = FITS[body.fit];
  // The tees hang straight from the chest, so the widest part of the body decides
  const widest = Math.max(body.chest, body.waist ?? 0);
  // Each size suits bodies up to 0.7 in either side; what falls between two sizes is reported as such
  const chart = rows.map(([size, chest]) => ({ size, chest: [chest - ease - 0.7, chest - ease + 0.7] as const }));
  const match = matchSize({ chest: widest }, chart as unknown as Parameters<typeof matchSize>[1], { bodyUnit: "in", chartUnit: "in" });
  if (!match.size) return null;

  const size = match.size, { fit } = match.results[0].fits.chest;
  const room = rows.find(([s]) => s === size)![1] - widest;
  const inches = `${fromInches(Math.abs(room), body.unit)} ${body.unit}`;
  const note =
    room <= 0 ? "Even our largest size would be too small for you."
    : fit === "tight" ? `Our largest size leaves about ${inches} of room, less than you asked for.`
    : fit === "loose" ? `Our smallest size leaves about ${inches} of room, more than you asked for.`
    : `Leaves about ${inches} of room around you.`;
  return { size, between: match.between?.find((s) => s !== size) ?? null, note };
}
