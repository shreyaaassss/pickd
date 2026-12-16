/** What a brand fills in for a product, and the checks on it. Shared by the form, the server and tests. */

export const SIZES = ["XS", "S", "M", "L", "XL", "XXL"] as const;
export const MAX_STOCK = 9999;
/** A brand's first products are all checked by staff; after this many are live, new ones go live at once. */
export const REVIEWED_FIRST = 5;

export const SOURCES = {
  own: { label: "Made by our own team", hint: "Your designers drew it, or you did." },
  freelancer: { label: "Made by a freelancer for us", hint: "Keep their signed rights transfer: staff may ask for it." },
  licensed: { label: "Licensed (a character, film, band, team…)", hint: "Upload the licence. It must cover clothing, India and today's date." },
  stock: { label: "Bought stock art", hint: "The licence must allow printing on products for sale." },
  ai: { label: "Made with AI", hint: "The tool must allow commercial use, and it mustn't copy a known character, logo or artist." },
  public_domain: { label: "Public domain", hint: "Old artwork or NASA images, for example. Say where it came from in the description." },
} as const;
export type Source = keyof typeof SOURCES;

export type ProductInput = {
  name: string; colour: string; printSide: "front" | "back" | null;
  price: number; mrp: number; intro: string; spec: string[]; care: string[];
  sizes: { size: (typeof SIZES)[number]; stock: number }[];
  source: Source | null; rightsConfirmed: boolean;
};

const lines = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean);
const rupees = (s: string) => (/^\d{1,6}(\.\d{1,2})?$/.test(s.trim()) ? Math.round(Number(s) * 100) : NaN);

/** Reads the product form. Prices come in as rupees and leave as paise. */
export function readProductForm(get: (key: string) => string): ProductInput {
  const side = get("print_side");
  const source = get("design_source");
  return {
    name: get("name").trim(), colour: get("colour").trim(),
    printSide: side === "front" || side === "back" ? side : null,
    price: rupees(get("price")), mrp: rupees(get("mrp") || get("price")),
    intro: get("intro").trim(), spec: lines(get("spec")), care: lines(get("care")),
    sizes: SIZES.filter((s) => get(`size_${s}`) === "on").map((size) => ({ size, stock: Number(get(`stock_${size}`) || "0") })),
    source: source in SOURCES ? (source as Source) : null,
    rightsConfirmed: get("rights") === "yes",
  };
}

/** Each problem with the field it belongs to. Empty when the product can be sent for review. */
export function productProblems(p: ProductInput): [string, string][] {
  const out: [string, string][] = [];
  if (p.name.length < 3 || p.name.length > 60) out.push(["name", "Give the product a name of 3 to 60 characters"]);
  if (p.colour.length < 3 || p.colour.length > 30) out.push(["colour", "Enter the colour, like Black or Sage green"]);
  if (!Number.isInteger(p.price) || p.price < 9900 || p.price > 2_000_000) out.push(["price", "Enter a price from ₹99 to ₹20,000"]);
  else if (!Number.isInteger(p.mrp) || p.mrp < p.price || p.mrp > 2_000_000) out.push(["mrp", "The MRP can't be below the price"]);
  if (p.intro.length < 20 || p.intro.length > 600) out.push(["intro", "Describe the product in 20 to 600 characters"]);
  if (p.spec.length > 8 || p.spec.some((l) => l.length > 120)) out.push(["spec", "Up to 8 lines, each under 120 characters"]);
  if (p.care.length > 6 || p.care.some((l) => l.length > 120)) out.push(["care", "Up to 6 lines, each under 120 characters"]);
  if (!p.sizes.length) out.push(["sizes", "Choose at least one size"]);
  else if (p.sizes.some((s) => !Number.isInteger(s.stock) || s.stock < 0 || s.stock > MAX_STOCK)) out.push(["sizes", `Stock is a whole number from 0 to ${MAX_STOCK}`]);
  if (!p.source) out.push(["design_source", "Tell us where the design came from"]);
  if (!p.rightsConfirmed) out.push(["rights", "Confirm you have the rights to sell this design"]);
  return out;
}

/** The product's web address: brand and name, made unique by the server when needed. */
export const productSlug = (brandSlug: string, name: string) =>
  `${brandSlug}-${name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")}`.slice(0, 70).replace(/-+$/, "");

/** Live products of a brand that has proven itself go straight on sale; licensed designs are always checked. */
export const needsReview = (source: Source, liveProducts: number) => source === "licensed" || liveProducts < REVIEWED_FIRST;
