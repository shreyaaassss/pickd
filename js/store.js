/* =========================================================
   pickd — shared shop logic (every page)
   Bag + wishlist in localStorage, header counts, toast, menu,
   search, Sahil palette, product cards, size / added-to-bag panel
   ========================================================= */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const inr = (n) => "₹" + Math.round(n).toLocaleString("en-IN");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const offPct = (p) => Math.round((1 - p.price / p.mrp) * 100);

const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
};

/* ---------- Bag ---------- */
const Bag = {
  items() { return LS.get("pickd-bag", []).filter((i) => getProduct(i.id)); },
  save(list) { LS.set("pickd-bag", list); updateCounts(); },
  count() { return this.items().reduce((n, i) => n + i.qty, 0); },
  add(id, size, qty = 1) {
    const list = this.items();
    const hit = list.find((i) => i.id === id && i.size === size);
    if (hit) hit.qty = Math.min(MAX_QTY, hit.qty + qty); else list.push({ id, size, qty });
    this.save(list);
  },
  setQty(idx, qty) { const l = this.items(); if (!l[idx]) return; l[idx].qty = Math.max(1, Math.min(MAX_QTY, qty)); this.save(l); },
  setSize(idx, size) {
    const l = this.items(); const it = l[idx]; if (!it) return;
    const dup = l.findIndex((x, j) => j !== idx && x.id === it.id && x.size === size);
    if (dup > -1) { l[dup].qty = Math.min(MAX_QTY, l[dup].qty + it.qty); l.splice(idx, 1); } else it.size = size;
    this.save(l);
  },
  remove(idx) { const l = this.items(); l.splice(idx, 1); this.save(l); },
  clear() { this.save([]); },
};

/* ---------- Wishlist ---------- */
const Wish = {
  ids() { return LS.get("pickd-wish", []).filter(getProduct); },
  has(id) { return this.ids().includes(id); },
  toggle(id) {
    const l = this.ids(); const i = l.indexOf(id);
    i > -1 ? l.splice(i, 1) : l.push(id);
    LS.set("pickd-wish", l); updateCounts();
    return i === -1;
  },
};

/* ---------- Money ---------- */
function checkCoupon(code, subtotal) {
  const c = COUPONS[(code || "").trim().toUpperCase()];
  if (!c) return { ok: false, msg: "That code isn't valid" };
  if (subtotal < c.min) return { ok: false, msg: `Add ${inr(c.min - subtotal)} more to use ${c.title}` };
  return { ok: true, code: c.title, amount: c.amount(subtotal) };
}
function totals(payment) {
  const items = Bag.items().map((i) => ({ ...i, p: getProduct(i.id) }));
  const mrp = items.reduce((s, i) => s + i.p.mrp * i.qty, 0);
  const subtotal = items.reduce((s, i) => s + i.p.price * i.qty, 0);
  const code = LS.get("pickd-coupon", "");
  const cpn = code ? checkCoupon(code, subtotal) : null;
  const coupon = cpn && cpn.ok ? cpn.amount : 0;
  const delivery = !items.length || subtotal - coupon >= FREE_DELIVERY_MIN ? 0 : DELIVERY_FEE;
  const cod = payment === "cod" ? COD_FEE : 0;
  const total = subtotal - coupon + delivery + cod;
  const eta = items.length ? Math.max(...items.map((i) => arrives(i.p))) : 0;
  return { items, mrp, subtotal, discount: mrp - subtotal, code: cpn && cpn.ok ? cpn.code : "", coupon, delivery, cod, total, saved: mrp - subtotal + coupon, eta };
}

/* ---------- Header counts ---------- */
function bump(el) { el.classList.remove("bump"); void el.offsetWidth; el.classList.add("bump"); }
function updateCounts() {
  const b = Bag.count(), w = Wish.ids().length;
  $$("#bagCount, [data-bag-count]").forEach((el) => { if (el.textContent !== String(b)) { el.textContent = b; bump(el); } el.hidden = !b; });
  $$("#wishCount, [data-wish-count]").forEach((el) => { if (el.textContent !== String(w)) { el.textContent = w; bump(el); } el.hidden = !w; });
  $$("[data-bag-link]").forEach((a) => a.setAttribute("aria-label", `Bag, ${b} ${b === 1 ? "item" : "items"}`));
}

/* ---------- Toast ---------- */
let toastTimer;
function showToast(msg) {
  const t = $("#toast"); if (!t) return;
  $("#toastMsg").textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
}

/* ---------- Menu drawer + search ---------- */
const drawer = $("#drawer"), scrim = $("#scrim"), menuBtn = $("#menuBtn");
function openDrawer() {
  drawer.hidden = scrim.hidden = false;
  menuBtn.setAttribute("aria-expanded", "true");
  document.body.style.overflow = "hidden";
  $("#drawerClose").focus();
}
function closeDrawer() {
  if (!drawer || drawer.hidden) return;
  drawer.hidden = scrim.hidden = true;
  menuBtn.setAttribute("aria-expanded", "false");
  document.body.style.overflow = "";
  menuBtn.focus({ preventScroll: true });
}
if (drawer) {
  menuBtn.addEventListener("click", openDrawer);
  $("#drawerClose").addEventListener("click", closeDrawer);
  scrim.addEventListener("click", closeDrawer);
}
const searchBtn = $("#searchBtn"), searchPanel = $("#searchPanel");
if (searchBtn) searchBtn.addEventListener("click", () => {
  const open = searchPanel.hidden;
  searchPanel.hidden = !open;
  searchBtn.setAttribute("aria-expanded", String(open));
  if (open) $("#q").focus();
});

/* ---------- Product card ---------- */
function card(p, i = 0) {
  const url = `product.html?id=${encodeURIComponent(p.id)}`;
  return `
  <article class="product${p.views ? " has-views" : ""}" style="animation-delay:${Math.min(i, 10) * 40}ms">
    <div class="product-media">
      <a href="${url}" tabindex="-1" aria-hidden="true"><img src="assets/img/${p.img}.jpg" alt="" loading="lazy" />${p.views ? `<img class="alt-view" src="assets/img/${p.views[1].img}.jpg" alt="" loading="lazy" />` : ""}</a>
      ${p.views ? `<button class="flip" data-flip aria-pressed="false" aria-label="Show ${p.views[1].side} of ${esc(p.name)}">${p.views[1].side === "back" ? "Back" : "Front"}</button>` : ""}
      <button class="icon-btn wish" aria-label="Save ${esc(p.name)} to wishlist" aria-pressed="${Wish.has(p.id)}" data-id="${p.id}"><svg class="icon"><use href="#i-heart"/></svg></button>
      <span class="eta-chip"><svg class="icon"><use href="#i-bolt"/></svg>${arrives(p)} min</span>
      <button class="add" aria-label="Add ${esc(p.name)} to bag" data-id="${p.id}"><svg class="icon"><use href="#i-plus"/></svg></button>
    </div>
    <div class="product-body">
      <h3 class="product-name" title="${esc(p.name)}"><a href="${url}">${esc(p.name)}</a></h3>
      <div class="price-row">
        <b><span class="sr-only">Price </span>${inr(p.price)}</b>
        <s><span class="sr-only">Original price </span>${inr(p.mrp)}</s>
        <span class="off">${offPct(p)}% off</span>
      </div>
    </div>
  </article>`;
}

// Card buttons anywhere on any page
document.addEventListener("click", (e) => {
  const add = e.target.closest(".product .add");
  const wish = e.target.closest(".product .wish, [data-wish-toggle]");
  const flip = e.target.closest(".product [data-flip]");
  if (flip) {
    const card = flip.closest(".product"), on = !card.classList.contains("flipped");
    const p = getProduct(card.querySelector(".add").dataset.id), next = on ? p.views[0].side : p.views[1].side;
    card.classList.toggle("flipped", on);
    flip.setAttribute("aria-pressed", String(on));
    flip.textContent = next === "back" ? "Back" : "Front";
    flip.setAttribute("aria-label", `Show ${next} of ${p.name}`);
  }
  if (add) openSheet(add.dataset.id, null, add);
  if (wish) {
    const on = Wish.toggle(wish.dataset.id);
    $$(`.wish[data-id="${wish.dataset.id}"], [data-wish-toggle][data-id="${wish.dataset.id}"]`).forEach((b) => b.setAttribute("aria-pressed", String(on)));
    showToast(on ? "Saved to wishlist" : "Removed from wishlist");
  }
});

/* ---------- Size picker / "Added to bag" side panel ---------- */
let sheet, sheetScrim, sheetOpener;
function buildSheet() {
  sheetScrim = Object.assign(document.createElement("div"), { className: "sheet-scrim", hidden: true });
  sheet = Object.assign(document.createElement("aside"), { className: "sheet", hidden: true });
  sheet.setAttribute("role", "dialog");
  sheet.setAttribute("aria-modal", "true");
  sheet.setAttribute("aria-labelledby", "sheetTitle");
  document.body.append(sheetScrim, sheet);
  sheetScrim.addEventListener("click", closeSheet);
  sheet.addEventListener("keydown", (e) => {
    if (e.key !== "Tab") return;
    const f = $$("a[href], button:not([disabled]), input, select", sheet).filter((x) => x.offsetParent);
    if (!f.length) return;
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  });
}
function sizeButtons(p, selected) {
  return sizesFor(p).map((s) => {
    const n = stockFor(p, s);
    return `<button type="button" class="size" data-size="${esc(s)}" aria-pressed="${s === selected}" ${n ? "" : "disabled"}
      aria-label="${esc(s)}${n ? (n < 5 ? `, only ${n} left` : "") : ", sold out"}">${esc(s)}${n && n < 5 ? `<small>${n} left</small>` : ""}</button>`;
  }).join("");
}
// size === null → ask for a size first; otherwise confirm the add
function openSheet(id, size, opener) {
  const p = getProduct(id); if (!p) return;
  if (!sheet) buildSheet();
  sheetOpener = opener || document.activeElement;
  const sizes = sizesFor(p);
  if (!size && sizes.length === 1) size = sizes[0], Bag.add(id, size);
  const added = !!size;
  sheet.innerHTML = `
    <div class="sheet-head">
      <h2 id="sheetTitle">${added ? '<svg class="icon"><use href="#i-check"/></svg>Added to bag' : "Select size"}</h2>
      <button class="icon-btn" data-close aria-label="Close"><svg class="icon"><use href="#i-close"/></svg></button>
    </div>
    <div class="sheet-item">
      <img src="assets/img/${p.img}.jpg" alt="" />
      <div>
        <p class="sheet-name">${esc(p.name)}</p>
        <div class="price-row"><b>${inr(p.price)}</b><s>${inr(p.mrp)}</s><span class="off">${offPct(p)}% off</span></div>
        ${added ? `<p class="sheet-meta">Size: ${esc(size)} · Qty: 1</p>` : ""}
        <p class="sheet-meta"><svg class="icon"><use href="#i-bolt"/></svg>Arrives in ${arrives(p)} min</p>
      </div>
    </div>
    ${added ? `
      <div class="sheet-actions">
        <a class="btn" href="bag.html">View bag (${Bag.count()})</a>
        <button class="btn btn-outline" data-close>Continue shopping</button>
      </div>` : `
      <fieldset class="sizes"><legend class="sr-only">Size</legend>${sizeButtons(p)}</fieldset>
      <p class="field-error" id="sheetErr" role="alert"></p>
      <div class="sheet-actions"><button class="btn" data-sheet-add>Add to bag</button>
      <a class="text-link" href="product.html?id=${encodeURIComponent(p.id)}">View full details</a></div>`}`;
  let pick = null;
  sheet.onclick = (e) => {
    const s = e.target.closest(".size");
    if (s) { pick = s.dataset.size; $$(".size", sheet).forEach((b) => b.setAttribute("aria-pressed", String(b === s))); $("#sheetErr").textContent = ""; }
    if (e.target.closest("[data-close]")) closeSheet();
    if (e.target.closest("[data-sheet-add]")) {
      if (!pick) { $("#sheetErr").textContent = "Please select a size"; $(".size:not([disabled])", sheet).focus(); return; }
      Bag.add(p.id, pick); openSheet(p.id, pick, sheetOpener);
    }
  };
  const wasOpen = !sheet.hidden;
  sheet.hidden = sheetScrim.hidden = false;
  document.body.style.overflow = "hidden";
  (wasOpen ? $("#sheetTitle") : $(added ? ".sheet-actions .btn" : ".size:not([disabled])", sheet) || $("[data-close]", sheet)).focus();
  if (wasOpen) $("#sheetTitle").setAttribute("tabindex", "-1"), $("#sheetTitle").focus();
}
function closeSheet() {
  if (!sheet || sheet.hidden) return;
  sheet.hidden = sheetScrim.hidden = true;
  document.body.style.overflow = "";
  sheetOpener && sheetOpener.focus && sheetOpener.focus({ preventScroll: true });
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeSheet(); closeDrawer(); } });

/* ---------- "Sahil" palette toggle ---------- */
(function sahilTheme() {
  const btn = $("#sahilBtn"), root = document.documentElement;
  if (!btn) return;
  const logos = [[".logo img", "black"], [".drawer-head img", "black"], [".footer-brand img", "white"]];
  function apply(on) {
    root.classList.toggle("theme-sahil", on);
    btn.setAttribute("aria-pressed", String(on));
    logos.forEach(([sel, base]) => $$(sel).forEach((img) => { img.src = `assets/logo/pickd-logo-${on ? "pink" : base}.svg`; }));
    try { localStorage.setItem("pickd-theme", on ? "sahil" : "default"); } catch (e) {}
  }
  let dragged = false;
  btn.addEventListener("click", (e) => {
    if (dragged) { dragged = false; e.preventDefault(); return; } // the end of a drag isn't a tap
    apply(!root.classList.contains("theme-sahil")); showToast(root.classList.contains("theme-sahil") ? "Sahil palette on" : "Original palette on");
  });
  apply(root.classList.contains("theme-sahil"));

  /* Movable: drag it anywhere (mouse or touch), or focus it and use the arrow keys.
     The spot is remembered across pages and kept on screen when the window changes size. */
  const POS = "pickd-sahil-pos", GAP = 8;
  function place(x, y, save) {
    const maxX = innerWidth - btn.offsetWidth - GAP, maxY = innerHeight - btn.offsetHeight - GAP;
    x = Math.round(Math.max(GAP, Math.min(maxX, x))); y = Math.round(Math.max(GAP, Math.min(maxY, y)));
    btn.style.left = x + "px"; btn.style.top = y + "px"; btn.style.right = "auto"; btn.style.bottom = "auto";
    if (save) LS.set(POS, { x: x / innerWidth, y: y / innerHeight });
  }
  const restore = () => { const p = LS.get(POS, null); if (p) place(p.x * innerWidth, p.y * innerHeight, false); };
  restore();
  addEventListener("resize", restore);

  let start = null;
  btn.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const r = btn.getBoundingClientRect();
    start = { px: e.clientX, py: e.clientY, x: r.left, y: r.top, id: e.pointerId };
    dragged = false;
    if (e.pointerType === "mouse") e.preventDefault(); // stop the browser's own drag-and-drop taking over
    btn.setPointerCapture(e.pointerId); // keep following a fast mouse even once it leaves the button
  });
  btn.addEventListener("pointermove", (e) => {
    if (!start || e.pointerId !== start.id) return;
    const dx = e.clientX - start.px, dy = e.clientY - start.py;
    if (!dragged && Math.hypot(dx, dy) < 6) return;
    if (!dragged) { dragged = true; btn.classList.add("dragging"); }
    place(start.x + dx, start.y + dy, false);
  });
  const end = (e) => {
    if (!start || e.pointerId !== start.id) return;
    if (dragged) { const r = btn.getBoundingClientRect(); place(r.left, r.top, true); btn.classList.remove("dragging"); }
    start = null;
  };
  btn.addEventListener("pointerup", end);
  btn.addEventListener("dragstart", (e) => e.preventDefault());
  btn.addEventListener("pointercancel", (e) => { end(e); dragged = false; });

  const hint = document.createElement("span");
  hint.id = "sahilHint"; hint.className = "sr-only"; hint.textContent = "Drag to move, or use the arrow keys";
  btn.after(hint); btn.setAttribute("aria-describedby", "sahilHint");
  btn.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 64 : 16, d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    e.preventDefault();
    const r = btn.getBoundingClientRect();
    place(r.left + d[0], r.top + d[1], true);
  });
})();

/* ---------- Delivery location (header pill) ---------- */
function updateLocation() {
  const a = currentArea(), mins = etaFor(20, a);
  $$(".eta-pill").forEach((btn) => {
    $("b", btn).textContent = `Delivery in ${mins} min`;
    $("small", btn).firstChild.textContent = `${a.name}, ${a.pin} `;
    btn.setAttribute("aria-label", `Delivery in ${mins} minutes to ${a.name}, ${a.pin}. Change pincode`);
  });
}
function openLocation(opener) {
  let dlg = $("#locModal");
  if (!dlg) {
    dlg = document.createElement("dialog");
    dlg.id = "locModal"; dlg.className = "modal"; dlg.setAttribute("aria-labelledby", "locTitle");
    dlg.innerHTML = `
      <div class="modal-head"><h2 id="locTitle">Delivery pincode</h2>
        <button class="icon-btn" data-close-modal aria-label="Close"><svg class="icon"><use href="#i-close"/></svg></button></div>
      <div class="modal-body">
        <form class="pin-form" id="locForm" novalidate>
          <label for="locPin" class="sr-only">Pincode</label>
          <input id="locPin" inputmode="numeric" autocomplete="postal-code" maxlength="6" placeholder="Enter pincode" />
          <button type="submit">Apply</button>
        </form>
        <p class="pin-result" id="locResult" role="status"></p>
        <p>pickd delivers within ${HUB.radiusKm} km of ${HUB.name}, Pune (${HUB.pin}): ${Object.keys(SERVICE_AREAS).length} pincodes across Pune and Pimpri-Chinchwad.</p>
      </div>`;
    document.body.appendChild(dlg);
    dlg.addEventListener("click", (e) => { if (e.target === dlg || e.target.closest("[data-close-modal]")) dlg.close(); });
    dlg.addEventListener("close", () => dlg.opener && dlg.opener.focus());
    $("#locForm", dlg).addEventListener("submit", (e) => {
      e.preventDefault();
      const v = $("#locPin", dlg).value.trim(), out = $("#locResult", dlg), a = serviceArea(v);
      if (!/^\d{6}$/.test(v)) { out.className = "pin-result bad"; out.textContent = "Enter a valid 6-digit pincode"; return; }
      if (!a) { out.className = "pin-result bad"; out.textContent = NOT_SERVED(v); return; }
      LS.set("pickd-pin", v); updateLocation();
      out.className = "pin-result ok"; out.textContent = `Delivering to ${a.name}, ${v} in about ${etaFor(20, a)} minutes.`;
      document.dispatchEvent(new CustomEvent("pickd:pin", { detail: a }));
    });
  }
  dlg.opener = opener;
  $("#locPin", dlg).value = LS.get("pickd-pin") || "";
  $("#locResult", dlg).textContent = "";
  dlg.showModal();
  $("#locPin", dlg).focus();
}
$$(".eta-pill, [data-loc]").forEach((b) => b.addEventListener("click", () => openLocation(b)));
updateLocation();

updateCounts();
