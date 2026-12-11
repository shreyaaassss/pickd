/* =========================================================
   pickd — catalogue (shared by every page)
   Placeholder data: prices, stock and copy are for the prototype.
   ========================================================= */

const PRODUCTS = [
  { name: "Maroon Pinstripe Shirt",      cat: "shirts",      img: "p-maroon-shirt",   price: 1299, mrp: 2199, eta: 28 },
  { name: "Black Knit Zip Polo",         cat: "tops",        img: "p-knit-polo",      price: 1199, mrp: 1999, eta: 34 },
  { name: "Washed Black Baggy Jeans",    cat: "bottoms",     img: "p-black-jeans",    price: 1599, mrp: 2799, eta: 41 },
  { name: "Floral Wrap Midi Dress",      cat: "dresses",     img: "p-wrap-dress",     price: 1499, mrp: 2499, eta: 22 },
  { name: "Ribbed Square-Neck Crop Top", cat: "tops",        img: "p-crop-top",       price: 599,  mrp: 999,  eta: 19 },
  { name: "Navy Textured Shirt",         cat: "shirts",      img: "p-navy-shirt",     price: 1199, mrp: 1899, eta: 37 },
  { name: "Chunky Grey Runner Sneakers", cat: "sneakers",    img: "p-sneakers",       price: 2499, mrp: 3999, eta: 45 },
  { name: "Beige Slim Stretch Trousers", cat: "bottoms",     img: "p-beige-trousers", price: 1399, mrp: 2299, eta: 31 },
  { name: "Grey Oversized Hoodie",       cat: "tops",        img: "p-grey-hoodie",    price: 1299, mrp: 2199, eta: 26 },
  { name: "White Slim Stretch Shirt",    cat: "shirts",      img: "p-white-shirt",    price: 999,  mrp: 1699, eta: 24 },
  { name: "Quilted Chain Shoulder Bag",  cat: "accessories", img: "p-quilted-bag",    price: 1799, mrp: 2999, eta: 39 },
  { name: "Wanderer Oversized Tee",      cat: "tops",        img: "p-graphic-tee",    price: 699,  mrp: 1199, eta: 18 },
];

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
[...PRODUCTS, ...TEES].forEach((p) => { p.id = p.img; });
const CATALOGUE = [...TEES, ...PRODUCTS];
const getProduct = (id) => CATALOGUE.find((p) => p.id === id);

const CAT_LABEL = {
  tees: "Celestial Store", shirts: "Shirts", tops: "T-Shirts & Tops", bottoms: "Jeans & Trousers",
  dresses: "Dresses", sneakers: "Sneakers", accessories: "Accessories",
};

const SIZES = {
  tees: ["S", "M", "L", "XL", "XXL"], tops: ["S", "M", "L", "XL", "XXL"], shirts: ["S", "M", "L", "XL", "XXL"],
  bottoms: ["28", "30", "32", "34", "36"], dresses: ["XS", "S", "M", "L", "XL"],
  sneakers: ["UK 6", "UK 7", "UK 8", "UK 9", "UK 10"], accessories: ["One size"],
};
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
  if (p.cat === "tees") {
    const side = p.tags.includes("back") ? "a large back print with a small chest logo" : "a front print";
    const wash = /acid-wash/i.test(p.name) ? "acid-washed " : "";
    return {
      intro: `From Celestial, our in-house graphic tee label. Heavyweight ${wash}${p.tags[0]} cotton with ${side}, cut oversized with dropped shoulders.`,
      fit: ["Fit: Oversized — pick your usual size for a relaxed drape, one size down for a closer fit", "Model is 6'0\" and wears size L"],
      spec: ["Fabric: 100% cotton, 240 GSM", "Neck: Ribbed crew", "Sleeve: Half sleeve, dropped shoulder", `Print: ${p.tags.includes("back") ? "Back" : "Front"}, screen-printed`],
      care: ["Machine wash cold, inside out", "Do not iron on the print"],
    };
  }
  const fits = { shirts: "Slim / regular fit", tops: "Relaxed fit", bottoms: "Mid rise, relaxed leg", dresses: "Wrap fit, midi length", sneakers: "True to size", accessories: "One size" };
  return {
    intro: `${p.name} from the pickd edit, picked from stores near you and delivered in under an hour.`,
    fit: [`Fit: ${fits[p.cat] || "Regular fit"}`],
    spec: [`Category: ${CAT_LABEL[p.cat]}`],
    care: ["See the care label for washing instructions"],
  };
}

const COUPONS = {
  PICKD10: { title: "PICKD10", desc: "10% off on orders above ₹1,499 (up to ₹300)", min: 1499, amount: (s) => Math.min(300, Math.round(s * 0.1)) },
  FIRST100: { title: "FIRST100", desc: "₹100 off your first order above ₹999", min: 999, amount: () => 100 },
};
const FREE_DELIVERY_MIN = 499, DELIVERY_FEE = 49, COD_FEE = 29, MAX_QTY = 5;
