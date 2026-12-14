export type Side = "front" | "back" | "detail";
export type View = { side: Side; src: string };
export type Size = { sku: string; size: string; stock: number };
export type Details = { intro?: string; fit?: string[]; spec?: string[]; care?: string[] };
/** Money is whole paise, as in the database. */
export type Product = {
  slug: string; name: string; brand: string; colour: string; printSide: Side | null;
  price: number; mrp: number; baseMinutes: number;
  details: Details; views: View[]; sizes: Size[];
};
export type Area = { pin: string; name: string; km: number };
export type Catalogue = { products: Product[]; areas: Area[]; freeDeliveryMin: number };
export type Tab = "all" | "back" | "front" | "black" | "white";
