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
export type Payment = "upi" | "card" | "cod";
export type Fees = { freeDeliveryMin: number; delivery: number; cod: number; codEnabled: boolean };
export type Coupon = {
  code: string; description: string; minSubtotal: number;
  percentOff: number | null; maxOff: number | null; flatOff: number | null; firstOrderOnly: boolean;
};
export type Catalogue = { products: Product[]; areas: Area[]; fees: Fees; coupons: Coupon[] };
export type BagLine = { sku: string; qty: number };
/** Sizes kept for this shopper while they pay. "until" is a time in this browser's own clock. */
export type Hold = { until: number; items: BagLine[] };
export type Address = {
  id: number; name: string; phone: string; line1: string; line2: string; landmark: string | null; pin: string; label: string;
};
export type Tab = "all" | "back" | "front" | "black" | "white";
export type Review = { id: number; rating: number; body: string | null; name: string; size: string; brand: string; date: string };
export type Reviews = { average: number; total: number; list: Review[] };
export type MyReview = { rating: number; body: string; name: string; status: "pending" | "approved" | "rejected" };
