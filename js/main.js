/* =========================================================
   pickd — homepage interactions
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

// pickd Originals — the brand's own graphic tees (tags: colour + print side)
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
];

const TAB_LABELS = { all: "all", shirts: "shirts", tops: "T-shirts and tops", bottoms: "jeans and trousers", dresses: "dresses", sneakers: "sneakers", accessories: "accessories",
  back: "back print", front: "front print", black: "black", white: "white" };
const inr = (n) => "₹" + n.toLocaleString("en-IN");
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* ---------- Product grid ---------- */
const grid = $("#grid");
const wished = new Set();

/* ---------- Tee drop grid ---------- */
const teeGrid = $("#teeGrid"), teeMore = $("#teeMore");
const TEE_PREVIEW = 12; // divisible by 6/4/3/2 columns, so no orphan row
let teeTab = "all", teeExpanded = false;
function renderTees() {
  const list = teeTab === "all" ? TEES : TEES.filter((t) => t.tags.includes(teeTab));
  const shown = teeExpanded || teeTab !== "all" ? list : list.slice(0, TEE_PREVIEW);
  teeGrid.innerHTML = shown.map(card).join("");
  teeMore.hidden = teeTab !== "all";
  teeMore.textContent = teeExpanded ? "Show fewer" : `Show all ${TEES.length} designs`;
  teeMore.setAttribute("aria-expanded", String(teeExpanded));
  $("#teeStatus").textContent = `Showing ${shown.length} ${TAB_LABELS[teeTab]} tees`;
}
$$("#tees .tabs button").forEach((b) => b.addEventListener("click", () => {
  teeTab = b.dataset.tab;
  $$("#tees .tabs button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
  renderTees();
}));
teeMore.addEventListener("click", () => { teeExpanded = !teeExpanded; renderTees(); });
// Hero buttons can open the tee drop pre-filtered
$$("[data-tee]").forEach((a) => a.addEventListener("click", () => $(`#tees .tabs button[data-tab="${a.dataset.tee}"]`).click()));

function card(p, i) {
  const off = Math.round((1 - p.price / p.mrp) * 100);
  return `
  <article class="product" style="animation-delay:${Math.min(i, 10) * 40}ms">
    <div class="product-media">
      <img src="assets/img/${p.img}.jpg" alt="${p.name}" loading="lazy" />
      <button class="icon-btn wish" aria-label="Add ${p.name} to wishlist" aria-pressed="${wished.has(p.name)}" data-name="${p.name}"><svg class="icon"><use href="#i-heart"/></svg></button>
      <span class="eta-chip"><svg class="icon"><use href="#i-bolt"/></svg>${p.eta} min</span>
      <button class="add" aria-label="Add ${p.name} to bag" data-name="${p.name}"><svg class="icon"><use href="#i-plus"/></svg></button>
    </div>
    <div class="product-body">
      <h3 class="product-name" title="${p.name}">${p.name}</h3>
      <div class="price-row">
        <b><span class="sr-only">Price </span>${inr(p.price)}</b>
        <s><span class="sr-only">Original price </span>${inr(p.mrp)}</s>
        <span class="off">${off}% off</span>
      </div>
    </div>
  </article>`;
}

function render(tab) {
  const list = tab === "all" ? PRODUCTS : PRODUCTS.filter((p) => p.cat === tab);
  grid.innerHTML = list.map(card).join("");
  $("#gridStatus").textContent = `Showing ${list.length} ${TAB_LABELS[tab]} ${list.length === 1 ? "product" : "products"}`;
}

function setTab(tab) {
  $$("#trending .tabs button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tab === tab)));
  const active = $(`#trending .tabs button[data-tab="${tab}"]`);
  active && active.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  render(tab);
}

$$("#trending .tabs button").forEach((b) => b.addEventListener("click", () => setTab(b.dataset.tab)));
// Category tiles, editorial tiles, nav links etc. pre-filter the grid
$$("[data-filter]").forEach((a) => a.addEventListener("click", () => { setTab(a.dataset.filter); closeDrawer(); }));

/* ---------- Bag / wishlist ---------- */
let bag = 0;
function bump(el, n) { el.textContent = n; el.classList.remove("bump"); void el.offsetWidth; el.classList.add("bump"); }

const onGridClick = (e) => {
  const add = e.target.closest(".add");
  const wish = e.target.closest(".wish");
  if (add) {
    bump($("#bagCount"), ++bag);
    add.classList.add("added");
    setTimeout(() => add.classList.remove("added"), 900);
    showToast(`${add.dataset.name} added to bag`);
  }
  if (wish) {
    const on = wish.getAttribute("aria-pressed") !== "true";
    wish.setAttribute("aria-pressed", String(on));
    on ? wished.add(wish.dataset.name) : wished.delete(wish.dataset.name);
    bump($("#wishCount"), wished.size);
    showToast(on ? "Saved to wishlist" : "Removed from wishlist");
  }
};
grid.addEventListener("click", onGridClick);
teeGrid.addEventListener("click", onGridClick);

let toastTimer;
function showToast(msg) {
  $("#toastMsg").textContent = msg;
  $("#toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("#toast").classList.remove("show"), 2600);
}

/* ---------- Drawer + search ---------- */
const drawer = $("#drawer"), scrim = $("#scrim"), menuBtn = $("#menuBtn");
function openDrawer() {
  drawer.hidden = scrim.hidden = false;
  menuBtn.setAttribute("aria-expanded", "true");
  document.body.style.overflow = "hidden";
  $("#drawerClose").focus();
}
function closeDrawer() {
  if (drawer.hidden) return;
  drawer.hidden = scrim.hidden = true;
  menuBtn.setAttribute("aria-expanded", "false");
  document.body.style.overflow = "";
  menuBtn.focus({ preventScroll: true });
}
menuBtn.addEventListener("click", openDrawer);
$("#drawerClose").addEventListener("click", closeDrawer);
scrim.addEventListener("click", closeDrawer);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeDrawer(); });

const searchBtn = $("#searchBtn"), searchPanel = $("#searchPanel");
searchBtn.addEventListener("click", () => {
  const open = searchPanel.hidden;
  searchPanel.hidden = !open;
  searchBtn.setAttribute("aria-expanded", String(open));
  if (open) $("#q").focus();
});

/* ---------- Hero slider ---------- */
(function heroSlider() {
  const hero = $(".hero");
  const track = $("#heroTrack");
  if (!hero || !track) return;
  const slides = [...track.children];
  const dots = $$(".dots button", hero);
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const DELAY = 5000;
  let index = 0, timer = null, focused = false;

  function go(i) {
    index = (i + slides.length) % slides.length;
    track.style.transform = `translateX(${-index * 100}%)`;
    slides.forEach((s, n) => {
      const active = n === index;
      s.setAttribute("aria-hidden", String(!active));
      s.inert = !active; // keep off-screen links out of the tab order
    });
    dots.forEach((d, n) => {
      d.classList.toggle("on", n === index);
      n === index ? d.setAttribute("aria-current", "true") : d.removeAttribute("aria-current");
    });
  }
  function stop() { clearInterval(timer); timer = null; }
  function play() {
    stop();
    if (reduceMotion || focused || document.hidden) return;
    timer = setInterval(() => go(index + 1), DELAY);
  }
  const nav = (i) => { go(i); play(); };

  $$(".hero-arrows button", hero).forEach((b) => b.addEventListener("click", () => nav(index + Number(b.dataset.dir))));
  dots.forEach((d, n) => d.addEventListener("click", () => nav(n)));

  // Pause only for keyboard focus; a tap on a dot or arrow should not freeze the slideshow
  hero.addEventListener("focusin", (e) => { if (e.target.matches(":focus-visible")) { focused = true; stop(); } });
  hero.addEventListener("focusout", (e) => { if (!hero.contains(e.relatedTarget)) { focused = false; play(); } });
  document.addEventListener("visibilitychange", play);
  hero.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") nav(index - 1);
    if (e.key === "ArrowRight") nav(index + 1);
  });

  // Swipe (touch + mouse drag); vertical scrolling still works via touch-action: pan-y
  let startX = 0, startY = 0, dx = 0, dragging = false, decided = false, horizontal = false;
  track.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    startX = e.clientX; startY = e.clientY; dx = 0; dragging = true; decided = false; horizontal = false;
    stop();
  });
  track.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (!decided && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) { decided = true; horizontal = Math.abs(dx) > Math.abs(dy); }
    if (!horizontal) return;
    track.classList.add("dragging");
    track.style.transform = `translateX(calc(${-index * 100}% + ${dx}px))`;
  });
  const end = () => {
    if (!dragging) return;
    dragging = false;
    track.classList.remove("dragging");
    if (horizontal && Math.abs(dx) > track.clientWidth * 0.15) go(index + (dx < 0 ? 1 : -1));
    else go(index);
    play();
  };
  track.addEventListener("pointerup", end);
  track.addEventListener("pointercancel", end);
  track.addEventListener("pointerleave", end);
  // A drag that ends on a link shouldn't also follow it
  track.addEventListener("click", (e) => { if (horizontal && Math.abs(dx) > 8) { e.preventDefault(); horizontal = false; } }, true);
  track.addEventListener("dragstart", (e) => e.preventDefault());

  go(0);
  play();
})();

/* ---------- "Sahil" palette toggle ---------- */
(function sahilTheme() {
  const btn = $("#sahilBtn"), root = document.documentElement;
  const logos = [[".logo img", "black"], [".drawer-head img", "black"], [".footer-brand img", "white"]];
  function apply(on) {
    root.classList.toggle("theme-sahil", on);
    btn.setAttribute("aria-pressed", String(on));
    logos.forEach(([sel, base]) => { const img = $(sel); if (img) img.src = `assets/logo/pickd-logo-${on ? "pink" : base}.svg`; });
    try { localStorage.setItem("pickd-theme", on ? "sahil" : "default"); } catch (e) {}
  }
  btn.addEventListener("click", () => { apply(!root.classList.contains("theme-sahil")); showToast(root.classList.contains("theme-sahil") ? "Sahil palette on" : "Original palette on"); });
  apply(root.classList.contains("theme-sahil"));
})();

render("all");
renderTees();
