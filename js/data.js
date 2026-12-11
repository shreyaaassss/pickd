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

/* ---------- Delivery area: Pune, 30 km around 411002 ----------
   A pincode is served when the centre of its area lies within 30 km (straight line) of the
   centre of 411002 (Pune City), measured on India Post's official pincode boundaries.
   pin: [area name, km from 411002]. Add or remove a line here to change where pickd delivers. */
const HUB = { pin: "411002", name: "Pune City", radiusKm: 30 };
const SERVICE_AREAS = {
  "411002": ["Pune City", 0.0], "411042": ["Swargate", 0.1], "411011": ["Kasba Peth", 1.6],
  "411030": ["Sadashiv Peth", 2.0], "411004": ["Deccan Gymkhana", 2.6], "411009": ["Parvati", 2.8],
  "411001": ["Pune Camp", 3.2], "411005": ["Shivajinagar", 3.7], "411037": ["Market Yard", 3.8],
  "411040": ["Wanowrie", 4.1], "411043": ["Dhankawadi", 4.4], "411016": ["Model Colony", 4.9],
  "411052": ["Karve Nagar", 4.9], "411022": ["SRPF Ramtekdi", 5.0], "411020": ["Range Hills", 5.4],
  "411051": ["Anand Nagar", 5.5], "411007": ["Ganeshkhind", 5.7], "411006": ["Yerwada", 6.0],
  "411003": ["Khadki", 6.4], "411038": ["Kothrud", 6.4], "411013": ["Hadapsar Industrial Estate", 6.8],
  "411008": ["Pashan (NCL)", 6.9], "411048": ["Kondhwa (NIBM)", 7.4], "411058": ["Warje", 7.4],
  "411068": ["Nanded City", 7.6], "411028": ["Hadapsar", 8.2], "411041": ["Vadgaon Budruk", 8.2],
  "411046": ["Katraj", 8.3], "411067": ["Aundh", 8.6], "411036": ["Mundhwa", 8.7],
  "411060": ["Mohammadwadi", 9.4], "411012": ["Dapodi", 10.1], "411032": ["Vishrantwadi (IAF Station)", 10.3],
  "411014": ["Viman Nagar", 10.6], "411015": ["Dighi", 10.9], "411031": ["Bopodi (CME)", 11.0],
  "411021": ["Bavdhan", 11.1], "411024": ["Khadakwasla", 11.1], "411061": ["Pimple Gurav", 11.1],
  "411069": ["Baner DSO", 11.1], "411034": ["Kasarwadi", 11.3], "411027": ["Aundh Camp", 11.4],
  "412307": ["Manjari", 12.8], "411017": ["Pimpri Colony", 13.3], "411039": ["Bhosari Gaon", 13.5],
  "411045": ["Baner", 13.5], "412308": ["Phursungi", 13.6], "411023": ["NDA Khadakwasla", 13.9],
  "411047": ["Lohegaon", 14.4], "411026": ["Bhosari MIDC", 14.9], "411018": ["Pimpri", 16.8],
  "411057": ["Hinjawadi", 16.8], "411070": ["Moshi", 17.6], "412105": ["Alandi", 17.8],
  "411019": ["Chinchwad East", 18.2], "411025": ["Girinagar (IAT)", 18.3], "411033": ["Chinchwad Gaon", 18.4],
  "411035": ["Akurdi", 18.4], "411044": ["Nigdi Pradhikaran", 19.6], "412201": ["Loni Kalbhor", 19.6],
  "411062": ["Talawade", 20.8], "412110": ["Theur", 21.3], "412115": ["Pirangut", 21.7],
  "412301": ["Saswad", 22.5], "412101": ["Dehu Road", 23.4], "412205": ["Khed Shivapur", 24.8],
  "412216": ["Koregaon Bhima", 25.9], "412109": ["Dehu", 26.0], "412213": ["Nasrapur", 28.2],
  "410506": ["Talegaon Dabhade", 28.4],
};
const serviceArea = (pin) => (SERVICE_AREAS[pin] ? { pin, name: SERVICE_AREAS[pin][0], km: SERVICE_AREAS[pin][1] } : null);
// Riders leave from the Pune City hub: the further the pincode, the longer it takes (always under an hour)
const etaFor = (base, area) => Math.min(59, base + Math.round(area ? area.km : 0));
// The shopper's area: their saved pincode, else the Pune City hub
const currentArea = () => serviceArea(typeof LS !== "undefined" && LS.get("pickd-pin")) || serviceArea(HUB.pin);
// Minutes for one product to reach the shopper's area
const arrives = (p) => etaFor(p.eta, currentArea());
const NOT_SERVED = (pin) => `We don't deliver to ${pin} yet. pickd delivers within ${HUB.radiusKm} km of ${HUB.name}, Pune (${HUB.pin}).`;
