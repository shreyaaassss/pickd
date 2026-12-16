// The checks on a product a brand adds. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
const { readProductForm, productProblems, productSlug, needsReview, REVIEWED_FIRST } = await import("../lib/brand-products.ts");

const form = (over = {}) => {
  const v = { name: "Moon Phase Tee", colour: "Black", print_side: "back", price: "999", mrp: "", intro: "Heavy cotton tee with a moon phase print.",
    spec: "100% cotton\n\n240 GSM ", care: "", size_M: "on", stock_M: "12", size_L: "on", stock_L: "", design_source: "own", rights: "yes", ...over };
  return readProductForm((k) => v[k] ?? "");
};

test("a filled-in product reads cleanly, in paise, with blank lines and empty stock handled", () => {
  const p = form();
  assert.equal(p.price, 99900); assert.equal(p.mrp, 99900, "no MRP means the price");
  assert.deepEqual(p.spec, ["100% cotton", "240 GSM"]);
  assert.deepEqual(p.sizes, [{ size: "M", stock: 12 }, { size: "L", stock: 0 }]);
  assert.deepEqual(productProblems(p), []);
});

test("rights: the source and the promise are both required; unknown sources are ignored", () => {
  assert.deepEqual(productProblems(form({ design_source: "" })).map((x) => x[0]), ["design_source"]);
  assert.deepEqual(productProblems(form({ design_source: "stolen" })).map((x) => x[0]), ["design_source"]);
  assert.deepEqual(productProblems(form({ rights: "" })).map((x) => x[0]), ["rights"]);
});

test("prices, sizes and stock are checked", () => {
  const fields = (o) => productProblems(form(o)).map((x) => x[0]);
  assert.deepEqual(fields({ price: "50" }), ["price"]);
  assert.deepEqual(fields({ price: "12abc" }), ["price"]);
  assert.deepEqual(fields({ mrp: "500" }), ["mrp"], "MRP below the price");
  assert.equal(form({ price: "999.50" }).price, 99950);
  assert.deepEqual(fields({ size_M: "", size_L: "" }), ["sizes"]);
  assert.deepEqual(fields({ stock_M: "-1" }), ["sizes"]);
  assert.deepEqual(fields({ stock_M: "2.5" }), ["sizes"]);
  assert.deepEqual(fields({ stock_M: "10000" }), ["sizes"]);
});

test("review rule and web address", () => {
  assert.equal(needsReview("own", 0), true);
  assert.equal(needsReview("own", REVIEWED_FIRST), false);
  assert.equal(needsReview("licensed", 100), true, "licensed designs are always checked");
  assert.equal(productSlug("test-tee-co", "  Moon Phase: Tee! "), "test-tee-co-moon-phase-tee");
});
