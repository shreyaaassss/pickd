/* =========================================================
   pickd — homepage (grids + hero slider)
   ========================================================= */

// Catalogue lives in data.js; shared helpers (card, bag, wishlist, menu, toast) in store.js

const TAB_LABELS = { all: "all", shirts: "shirts", tops: "T-shirts and tops", bottoms: "jeans and trousers", dresses: "dresses", sneakers: "sneakers", accessories: "accessories",
  back: "back print", front: "front print", black: "black", white: "white" };

/* ---------- Product grid ---------- */
const grid = $("#grid");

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

render("all");
renderTees();
