// The checks on a brand's GST number and PAN. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
const { gstinProblem, panProblem, gstinCheckDigit, trademarkProblem, slugFor } = await import("../lib/brand-checks.ts");

// GST numbers published as examples, whose check digits are known to be right
const REAL = ["27AAPFU0939F1ZV", "29AAGCB7383J1Z4", "33AAACH7409R1Z8"];

test("a correct GST number passes, in any case and with spaces", () => {
  for (const g of REAL) assert.equal(gstinProblem(g), null, g);
  assert.equal(gstinProblem(" 27aapfu0939f1zv "), null);
  assert.equal(gstinProblem("27 AAPFU 0939F 1ZV"), null);
});

test("a single typo anywhere is caught by the check digit", () => {
  const g = REAL[0];
  for (let i = 2; i < 14; i++) {
    const swapped = g.slice(0, i) + (/\d/.test(g[i]) ? String((Number(g[i]) + 1) % 10) : g[i] === "Z" ? "A" : String.fromCharCode(g.charCodeAt(i) + 1)) + g.slice(i + 1);
    if (swapped.slice(2, 12).match(/^[A-Z]{5}[0-9]{4}[A-Z]$/) && /[1-9A-Z]/.test(swapped[12]) && swapped[13] === "Z")
      assert.match(gstinProblem(swapped) ?? "", /typo/, `changed position ${i + 1}: ${swapped}`);
  }
  assert.match(gstinProblem("27AAPFU0939F1ZW"), /typo/);
});

test("wrong shape, unknown state, or a PAN from another business are refused", () => {
  assert.match(gstinProblem("27AAPFU0939F1Z"), /15 characters/);
  assert.match(gstinProblem("27AAPFU0939F1XV"), /15 characters/, "the 14th character is always Z");
  const g = "99AAPFU0939F1Z" ; assert.match(gstinProblem(g + gstinCheckDigit(g)), /state code/);
  assert.match(gstinProblem(REAL[0], "AAPFU0939G"), /isn't the PAN you entered/);
  assert.equal(gstinProblem(REAL[0], "aapfu0939f"), null);
});

test("PAN, trademark and page address", () => {
  assert.equal(panProblem("ABCDE1234F"), null);
  for (const bad of ["ABCD1234F", "ABCDE12345", "12345ABCDE"]) assert.ok(panProblem(bad), bad);
  assert.equal(trademarkProblem(""), null);
  assert.equal(trademarkProblem("4123456"), null);
  assert.ok(trademarkProblem("TM-12"));
  assert.equal(slugFor("  Urban Tee Co. (Pune) "), "urban-tee-co-pune");
});
