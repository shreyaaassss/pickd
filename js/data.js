/* =========================================================
   pickd — catalogue (shared by every page)
   Placeholder data: prices, stock and copy are for the prototype.
   ========================================================= */

// Celestial — the in-house graphic tee label (tags: colour + print side)
const TEES = [
  { name: "Celestial Oversized Tee",      img: "tee-celestial",      tags: ["white", "back"],  price: 1199, mrp: 1999, eta: 24 },
  { name: "I'm Art Oversized Tee",        img: "tee-im-art",         tags: ["black", "front"], price: 999,  mrp: 1699, eta: 21 },
  { name: "Athena Acid-Wash Tee",         img: "tee-athena",         tags: ["black", "back"],  price: 1299, mrp: 2199, eta: 33 },
  { name: "Renaissance Oversized Tee",    img: "tee-renaissance",    tags: ["black", "back"],  price: 1199, mrp: 1999, eta: 27 },
  { name: "The Eyes Oversized Tee",       img: "tee-the-eyes",       tags: ["black", "front"], price: 999,  mrp: 1699, eta: 19 },
  { name: "Chamomile Oversized Tee",      img: "tee-chamomile",      tags: ["black", "back"],  price: 1199, mrp: 1999, eta: 26 },
  { name: "God's Creation Oversized Tee", img: "tee-gods-creation",  tags: ["white", "back"],  price: 1199, mrp: 1999, eta: 31 },
  { name: "Fortitude Acid-Wash Tee",      img: "tee-fortitude",      tags: ["black", "front"], price: 1299, mrp: 2199, eta: 35 },
  { name: "Death Game Oversized Tee",     img: "tee-death-game",     tags: ["white", "back"],  price: 1199, mrp: 1999, eta: 22 },
  { name: "Twin Horses Oversized Tee",    img: "tee-horses",         tags: ["black", "back"],  price: 1299, mrp: 2199, eta: 29 },
  { name: "Be a Sunflower Oversized Tee", img: "tee-sunflower-quote",tags: ["white", "back"],  price: 1099, mrp: 1799, eta: 18 },
  { name: "Clear Vision Oversized Tee",   img: "tee-clear-vision",   tags: ["white", "front"], price: 999,  mrp: 1699, eta: 25 },
  { name: "As In Spirit Oversized Tee",   img: "tee-as-in-spirit",   tags: ["white", "front"], price: 899,  mrp: 1499, eta: 20 },
  { name: "Eternal Oversized Tee",        img: "tee-eternal",        tags: ["white", "back"],  price: 1199, mrp: 1999, eta: 34 },
  { name: "Forged by Fate Oversized Tee", img: "tee-forged-by-fate", tags: ["black", "front"], price: 999,  mrp: 1699, eta: 28 },
  { name: "Sunflower Oversized Tee",      img: "tee-sunflower",      tags: ["white", "back"],  price: 1099, mrp: 1799, eta: 23 },
  { name: "God's Plan Oversized Tee",     img: "tee-gods-plan",      tags: ["white", "front"], price: 899,  mrp: 1499, eta: 17 },
  { name: "Goddess Athena Oversized Tee", img: "tee-goddess-athena", tags: ["white", "front"], price: 899,  mrp: 1499, eta: 30 },
].map((t) => {
  // Every Celestial tee has a front and a back photo; the listing leads with the printed side
  const side = t.tags.includes("back") ? "back" : "front";
  const other = side === "back" ? "front" : "back";
  return { ...t, cat: "tees", side, views: [{ side, img: t.img }, { side: other, img: `${t.img}-${other}` }] };
});

// Every product gets a stable id (its image name) for links and the bag
// Celestial is the only label on pickd for now
TEES.forEach((p) => { p.id = p.img; });
const CATALOGUE = TEES;
const getProduct = (id) => CATALOGUE.find((p) => p.id === id);

const CAT_LABEL = { tees: "Celestial Store" };
const SIZES = { tees: ["S", "M", "L", "XL", "XXL"] };
const sizesFor = (p) => SIZES[p.cat] || ["One size"];

// Deterministic placeholder stock per size: 0 = sold out, 1–3 = "only N left"
function stockFor(p, size) {
  let h = 7;
  for (const c of p.id + "|" + size) h = (h * 31 + c.charCodeAt(0)) % 1009;
  if (sizesFor(p).length > 1 && h % 7 === 0) return 0;
  if (h % 5 === 0) return 1 + (h % 3);
  return 20;
}

function describe(p) {
  const back = p.tags.includes("back");
  const side = back ? "a large back print with a small chest logo" : "a front print";
  const wash = /acid-wash/i.test(p.name) ? "acid-washed " : "";
  return {
    intro: `From Celestial, our in-house graphic tee label. Heavyweight ${wash}${p.tags[0]} cotton with ${side}, cut oversized with dropped shoulders.`,
    fit: ["Fit: Oversized — pick your usual size for a relaxed drape, one size down for a closer fit", "Model is 6'0\" and wears size L"],
    spec: ["Fabric: 100% cotton, 240 GSM", "Neck: Ribbed crew", "Sleeve: Half sleeve, dropped shoulder", `Print: ${back ? "Back" : "Front"}, screen-printed`],
    care: ["Machine wash cold, inside out", "Do not iron on the print"],
  };
}

const COUPONS = {
  PICKD10: { title: "PICKD10", desc: "10% off on orders above ₹1,499 (up to ₹300)", min: 1499, amount: (s) => Math.min(300, Math.round(s * 0.1)) },
  FIRST100: { title: "FIRST100", desc: "₹100 off your first order above ₹999", min: 999, amount: () => 100 },
};
const FREE_DELIVERY_MIN = 499, DELIVERY_FEE = 49, COD_FEE = 29, MAX_QTY = 5;
