/* Database rows → the shapes the app uses */
import type { Address, Coupon, Fees } from "./types";

type FeeRow = { free_delivery_min_paise: number; delivery_fee_paise: number; cod_fee_paise: number; cod_enabled: boolean };
export const toFees = (r: FeeRow): Fees => ({
  freeDeliveryMin: r.free_delivery_min_paise, delivery: r.delivery_fee_paise, cod: r.cod_fee_paise, codEnabled: r.cod_enabled,
});

type CouponRow = {
  code: string; description: string; min_subtotal_paise: number; percent_off: number | null;
  max_off_paise: number | null; flat_off_paise: number | null; first_order_only: boolean;
};
export const toCoupon = (r: CouponRow): Coupon => ({
  code: r.code, description: r.description, minSubtotal: r.min_subtotal_paise, percentOff: r.percent_off,
  maxOff: r.max_off_paise, flatOff: r.flat_off_paise, firstOrderOnly: r.first_order_only,
});

type AddressRow = {
  id: number; full_name: string; phone: string; line1: string; line2: string; landmark: string | null; pincode: string; label: string;
};
export const toAddress = (r: AddressRow): Address => ({
  id: r.id, name: r.full_name, phone: r.phone, line1: r.line1, line2: r.line2, landmark: r.landmark, pin: r.pincode, label: r.label,
});
