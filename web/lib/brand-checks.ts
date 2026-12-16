/**
 * Checks on a brand's application that need no outside service. They catch typos and mismatches;
 * whether the business is real and active is still checked by staff on the GST portal.
 */

const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
/** GST state codes: 01 to 38, plus 97 (other territory). Maharashtra is 27. */
const STATES = new Set([...Array.from({ length: 38 }, (_, i) => String(i + 1).padStart(2, "0")), "97"]);
const PAN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export const clean = (s: string) => s.toUpperCase().replace(/[\s-]/g, "");

/** The last character of a GSTIN is a check digit worked out from the other 14. */
export function gstinCheckDigit(first14: string) {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const product = CHARS.indexOf(first14[i]) * (i % 2 ? 2 : 1);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return CHARS[(36 - (sum % 36)) % 36];
}

/** Why a PAN is wrong, or null when it looks right. */
export function panProblem(raw: string) {
  return PAN.test(clean(raw)) ? null : "A PAN looks like ABCDE1234F";
}

/** Why a GSTIN is wrong, or null when it looks right. Pass the PAN to check that both belong to one business. */
export function gstinProblem(raw: string, pan?: string) {
  const g = clean(raw);
  if (!GSTIN.test(g)) return "A GST number has 15 characters, like 27ABCDE1234F1Z5";
  if (!STATES.has(g.slice(0, 2))) return "The first two digits should be a state code, like 27 for Maharashtra";
  if (gstinCheckDigit(g.slice(0, 14)) !== g[14]) return "This GST number has a typo: its last character doesn't match the rest";
  if (pan && !panProblem(pan) && g.slice(2, 12) !== clean(pan)) return "The PAN inside this GST number (characters 3 to 12) isn't the PAN you entered";
  return null;
}

/** Indian trademark application numbers are 7 digits or so; optional. */
export function trademarkProblem(raw: string) {
  return !raw.trim() || /^\d{5,8}$/.test(raw.trim()) ? null : "A trademark number is 5 to 8 digits";
}

/** A short web address for the brand's own name, used as its page address on pickd. */
export const slugFor = (name: string) => name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
