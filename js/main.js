// pickd — temporary product data (swap for real catalogue/API later)
const IMG = "assets/img/";

const PRODUCTS = {
  picks: [
    { name: "Floral Midi Wrap Dress", brand: "pickd Studio", img: "dress.jpg", price: 1499, mrp: 2499, rating: 4.6, reviews: 1284, eta: 38 },
    { name: "Chunky Pastel Sneakers", brand: "Stride Co.", img: "sneakers.jpg", price: 2799, mrp: 3999, rating: 4.7, reviews: 932, eta: 45 },
    { name: "Quilted Chain Shoulder Bag", brand: "Maison Lune", img: "bag.jpg", price: 1899, mrp: 2999, rating: 4.5, reviews: 611, eta: 41 },
    { name: "High-Rise Wide-Leg Jeans", brand: "Denim Lab", img: "jeans.jpg", price: 1699, mrp: 2299, rating: 4.4, reviews: 2045, eta: 52 },
    { name: "Relaxed Linen Shirt", brand: "Northbound", img: "shirt.jpg", price: 1299, mrp: 1999, rating: 4.6, reviews: 774, eta: 36 },
    { name: "Block-Heel Strappy Sandals", brand: "Stride Co.", img: "sandals.jpg", price: 1599, mrp: 2199, rating: 4.3, reviews: 398, eta: 47 },
    { name: "Cropped Knit Cardigan", brand: "pickd Studio", img: "cardigan.jpg", price: 1399, mrp: 1999, rating: 4.7, reviews: 512, eta: 33 },
  ],
  steals: [
    { name: "Ribbed Square-Neck Crop Top", brand: "pickd Basics", img: "crop-top.jpg", price: 499, mrp: 899, rating: 4.5, reviews: 3120, eta: 29 },
    { name: "Oversized Graphic Tee", brand: "Northbound", img: "tee.jpg", price: 599, mrp: 999, rating: 4.4, reviews: 1876, eta: 35 },
    { name: "Retro Tortoise Sunglasses", brand: "Sunday Club", img: "sunglasses.jpg", price: 799, mrp: 1499, rating: 4.6, reviews: 845, eta: 40 },
    { name: "Layered Gold Necklace Set", brand: "Maison Lune", img: "jewelry.jpg", price: 699, mrp: 1299, rating: 4.8, reviews: 1022, eta: 31 },
    { name: "Ribbed Crop Top — Wine", brand: "pickd Basics", img: "crop-top.jpg", price: 449, mrp: 799, rating: 4.3, reviews: 665, eta: 44 },
    { name: "Essential Cream Tee", brand: "Northbound", img: "tee.jpg", price: 549, mrp: 899, rating: 4.5, reviews: 1430, eta: 37 },
  ],
};

const inr = (n) => "₹" + n.toLocaleString("en-IN");
const stars = (r) => "★".repeat(Math.round(r)) + "☆".repeat(5 - Math.round(r));

function card(p) {
  const off = Math.round((1 - p.price / p.mrp) * 100);
  return `
    <article class="product">
      <div class="product-media">
        <img src="${IMG + p.img}" alt="${p.name}" loading="lazy" />
        <span class="tag-sale">-${off}%</span>
        <button class="wish" aria-label="Add ${p.name} to wishlist"><svg class="icon"><use href="#i-heart"/></svg></button>
        <span class="eta-chip"><svg class="icon"><use href="#i-bolt"/></svg>${p.eta} min</span>
      </div>
      <div class="product-body">
        <span class="brand">${p.brand}</span>
        <h3 class="product-name">${p.name}</h3>
        <div class="rating"><span class="stars">${stars(p.rating)}</span>(${p.reviews.toLocaleString("en-IN")})</div>
        <div class="price-row">
          <div class="price"><b>${inr(p.price)}</b><s>${inr(p.mrp)}</s></div>
          <button class="add" aria-label="Add ${p.name} to bag" data-name="${p.name}"><svg class="icon"><use href="#i-bag-plus"/></svg></button>
        </div>
      </div>
    </article>`;
}

document.querySelectorAll("[data-products]").forEach((rail) => {
  rail.innerHTML = PRODUCTS[rail.dataset.products].map(card).join("");
});

// Carousel arrows
document.querySelectorAll(".rail-wrap").forEach((wrap) => {
  const rail = wrap.querySelector(".rail");
  const step = () => rail.clientWidth * 0.8;
  wrap.querySelector(".prev").addEventListener("click", () => rail.scrollBy({ left: -step(), behavior: "smooth" }));
  wrap.querySelector(".next").addEventListener("click", () => rail.scrollBy({ left: step(), behavior: "smooth" }));
});

// Bag / wishlist interactions
const bagCount = document.getElementById("bagCount");
const wishCount = document.getElementById("wishCount");
const toast = document.getElementById("toast");
const toastMsg = document.getElementById("toastMsg");
let toastTimer;

function bump(el, delta) {
  el.textContent = Math.max(0, Number(el.textContent) + delta);
  el.classList.add("bump");
  setTimeout(() => el.classList.remove("bump"), 250);
}
function showToast(msg) {
  toastMsg.textContent = msg;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
}

document.addEventListener("click", (e) => {
  const add = e.target.closest(".add");
  if (add) {
    bump(bagCount, 1);
    add.classList.add("added");
    setTimeout(() => add.classList.remove("added"), 600);
    showToast(`${add.dataset.name} added · arrives in ~42 min`);
    return;
  }
  const wish = e.target.closest(".wish");
  if (wish) {
    const on = wish.classList.toggle("on");
    bump(wishCount, on ? 1 : -1);
  }
});

// Hero dots (visual only, ready for a real slider)
const dots = document.querySelectorAll(".dots i");
let d = 0;
setInterval(() => {
  dots[d].classList.remove("on");
  d = (d + 1) % dots.length;
  dots[d].classList.add("on");
}, 4000);
