import { notServed } from "./shop";

export type AddressInput = { name: string; phone: string; line1: string; line2: string; landmark: string; pin: string; label: string };
export type AddressField = "name" | "phone" | "line1" | "line2" | "landmark" | "pin";
export const LABELS = ["Home", "Work", "Other"];

/** Same checks in the form and on the server. Returns the problems in the order of the form. */
export function addressProblems(a: AddressInput, served: (pin: string) => boolean): [AddressField, string][] {
  const bad: [AddressField, string][] = [];
  if (a.name.length < 2 || a.name.length > 120) bad.push(["name", "Enter the full name"]);
  if (!/^[6-9]\d{9}$/.test(a.phone)) bad.push(["phone", "Enter a valid 10-digit mobile number"]);
  if (!a.line1 || a.line1.length > 200) bad.push(["line1", "Enter the flat or house number"]);
  if (!a.line2 || a.line2.length > 200) bad.push(["line2", "Enter the area or street"]);
  if (a.landmark.length > 200) bad.push(["landmark", "Use a shorter landmark"]);
  if (!/^\d{6}$/.test(a.pin)) bad.push(["pin", "Enter a 6-digit pincode"]);
  else if (!served(a.pin)) bad.push(["pin", notServed(a.pin).replace(/\.$/, "")]);
  return bad;
}
export const cleanAddress = (a: AddressInput): AddressInput => ({
  name: String(a.name ?? "").trim(), phone: String(a.phone ?? "").replace(/\D/g, ""), line1: String(a.line1 ?? "").trim(),
  line2: String(a.line2 ?? "").trim(), landmark: String(a.landmark ?? "").trim(), pin: String(a.pin ?? "").trim(),
  label: LABELS.includes(a.label) ? a.label : "Home",
});
