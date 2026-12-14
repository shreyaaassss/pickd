import { test } from "node:test";
import assert from "node:assert/strict";
import { SIZE_CHART, adviseSize, fromInches, isBodySize, toInches } from "../lib/sizing.ts";

const ALL = SIZE_CHART.map(([s]) => s);
const body = (chest, more) => ({ chest, waist: null, fit: "oversized", unit: "in", ...more });
const size = (b, sizes = ALL) => adviseSize(b, sizes).size;

test("each chest gets its size, and a closer fit is one size down", () => {
  assert.deepEqual([37, 39, 41, 43, 45].map((c) => size(body(c))), ALL);
  assert.deepEqual([39, 41, 43, 45].map((c) => size(body(c, { fit: "closer" }))), ["S", "M", "L", "XL"]);
  assert.deepEqual([37, 39, 41].map((c) => size(body(c, { fit: "roomy" }))), ["M", "L", "XL"]);
});
test("a bigger body never gets a smaller size", () => {
  for (const fit of ["closer", "oversized", "roomy"]) {
    let last = 0;
    for (let c = 28; c <= 65; c += 0.1) { const i = ALL.indexOf(size(body(c, { fit }))); assert.ok(i >= last, `${c} ${fit}`); last = i; }
  }
});
test("a belly wider than the chest decides the size, a narrower one changes nothing", () => {
  assert.equal(size(body(39, { waist: 43 })), "XL");
  assert.deepEqual(adviseSize(body(39, { waist: 32 }), ALL), adviseSize(body(39), ALL));
});
test("says when someone is between sizes or outside the chart", () => {
  assert.equal(adviseSize(body(39), ALL).between, null);
  const mid = adviseSize(body(39.95), ALL);
  assert.deepEqual([mid.size, mid.between].sort(), ["L", "M"]);
  assert.match(adviseSize(body(48), ALL).note, /largest size leaves/);
  assert.match(adviseSize(body(54), ALL).note, /too small/);
  assert.match(adviseSize(body(30), ALL).note, /smallest size leaves/);
});
test("only sizes the tee comes in are suggested", () => {
  assert.equal(size(body(37), ["M", "L"]), "M");
  assert.equal(adviseSize(body(37), ["One size"]), null);
});
test("centimetres give the same answer, and broken saved data is ignored", () => {
  assert.equal(size(body(toInches(99, "cm"), { unit: "cm" })), "M");
  assert.equal(fromInches(toInches(99.5, "cm"), "cm"), 99.5);
  for (const b of [null, {}, "x", body(10), body("39"), body(NaN), body(39, { fit: "toString" }), body(39, { waist: 5 }), body(39, { waist: undefined })]) assert.equal(isBodySize(b), false);
  assert.ok(isBodySize(body(39)));
});
