/* =========================================================
   pickd — bag page
   Line items (size, qty, wishlist, delete) · coupons · order summary
   → "Select address to continue"
   ========================================================= */
(function bagPage() {
  const root = $("#bagRoot");
  let couponMsg = "";

  function summaryRows(t) {
    return `
      <div><span>Bag total (MRP)</span><span>${inr(t.mrp)}</span></div>
      <div><span>Discount on MRP</span><span class="minus">− ${inr(t.discount)}</span></div>
      ${t.coupon ? `<div><span>Coupon (${t.code})</span><span class="minus">− ${inr(t.coupon)}</span></div>` : ""}
      <div><span>Delivery fee</span><span>${t.delivery ? inr(t.delivery) : '<span class="minus">FREE</span>'}</span></div>
      <div class="total"><span>Total<small>MRP inclusive of all taxes</small></span><span>${inr(t.total)}</span></div>`;
  }

  function render() {
    const t = totals();
    const wl = Wish.ids().map(getProduct);
    $("#wishlist").hidden = !wl.length;
    $("#wlGrid").innerHTML = wl.map(card).join("");

    if (!t.items.length) {
      root.innerHTML = `
        <div class="bag-head"><h1 class="page-title">Bag</h1></div>
        <div class="empty">
          <svg class="icon" aria-hidden="true"><use href="#i-bag"/></svg>
          <h2>Your bag is empty</h2>
          <p>Fresh drops are a tap away — and at your door in under an hour.</p>
          <div class="btns">
            <a class="btn" href="index.html#tees">Start shopping</a>
            ${wl.length ? `<a class="btn btn-outline" href="#wishlist">Add from wishlist</a>` : ""}
          </div>
        </div>`;
      return;
    }

    const lines = t.items.map((it, idx) => {
      const p = it.p, sizes = sizesFor(p);
      const url = `product.html?id=${encodeURIComponent(p.id)}`;
      return `
      <li class="line" data-idx="${idx}">
        <a href="${url}" tabindex="-1" aria-hidden="true"><img src="assets/img/${p.img}.jpg" alt="" /></a>
        <div>
          <h2 class="line-name"><a href="${url}">${esc(p.name)}</a></h2>
          <div class="price-row"><b>${inr(p.price * it.qty)}</b><s>${inr(p.mrp * it.qty)}</s><span class="off">${offPct(p)}% off</span></div>
          <div class="line-opts">
            ${sizes.length > 1 ? `<label>Size
              <select class="select" data-act="size" aria-label="Size for ${esc(p.name)}">
                ${sizes.map((s) => { const n = stockFor(p, s); return `<option value="${esc(s)}" ${s === it.size ? "selected" : ""} ${n || s === it.size ? "" : "disabled"}>${esc(s)}${n ? "" : " (sold out)"}</option>`; }).join("")}
              </select></label>` : `<span class="line-meta">One size</span>`}
            <div class="qty" role="group" aria-label="Quantity for ${esc(p.name)}">
              <button data-act="dec" aria-label="Decrease quantity" ${it.qty <= 1 ? "disabled" : ""}><svg class="icon"><use href="#i-minus"/></svg></button>
              <output aria-live="polite" aria-label="Quantity">${it.qty}</output>
              <button data-act="inc" aria-label="Increase quantity" ${it.qty >= MAX_QTY ? "disabled" : ""}><svg class="icon"><use href="#i-plus"/></svg></button>
            </div>
          </div>
          <p class="line-meta"><svg class="icon"><use href="#i-bolt"/></svg>Arrives in ${arrives(p)} min</p>
          <div class="line-actions">
            <button data-act="wish">Move to wishlist</button>
            <button data-act="del">Remove</button>
          </div>
        </div>
      </li>`;
    }).join("");

    const code = LS.get("pickd-coupon", "");
    const avail = Object.values(COUPONS).filter((c) => c.title !== t.code);
    const freeGap = FREE_DELIVERY_MIN - (t.subtotal - t.coupon);

    root.innerHTML = `
      <div class="bag-head">
        <h1 class="page-title">Bag <small>(${Bag.count()} ${Bag.count() === 1 ? "item" : "items"})</small></h1>
        <p class="line-meta"><svg class="icon"><use href="#i-bolt"/></svg>Everything arrives together in about ${t.eta} min</p>
      </div>
      <div class="bag">
        <ul>${lines}</ul>
        <aside class="summary" aria-label="Order summary">
          <div class="box">
            <h2>Coupons</h2>
            ${t.code ? `<div class="applied"><span><b>${t.code}</b> applied — you save ${inr(t.coupon)}</span><button class="text-link" data-act="unapply">Remove</button></div>` : `
            <form class="coupon-form" id="couponForm" novalidate>
              <label for="couponIn" class="sr-only">Coupon code</label>
              <input id="couponIn" placeholder="Enter coupon code" autocomplete="off" aria-describedby="couponMsg" value="${esc(code && !t.code ? code : "")}" />
              <button class="btn btn-outline" type="submit">Apply</button>
            </form>`}
            <p class="field-error" id="couponMsg" role="alert">${esc(couponMsg)}</p>
            <div class="coupon-list">
              ${avail.map((c) => `<div class="coupon"><div><code>${c.title}</code><p>${c.desc}</p></div><button data-act="apply" data-code="${c.title}" aria-label="Apply ${c.title}">Apply</button></div>`).join("")}
            </div>
          </div>
          <div class="box">
            <h2>Order summary</h2>
            <div class="rows">${summaryRows(t)}</div>
            ${t.saved ? `<p class="save-note">You're saving ${inr(t.saved)} on this order</p>` : ""}
          </div>
          ${freeGap > 0 ? `<p class="free-note">Add ${inr(freeGap)} more for free delivery.</p>` : ""}
          <a class="btn" href="checkout.html">Select address to continue</a>
          <div class="trust"><span><svg class="icon"><use href="#i-lock"/></svg>Secure payments</span><span><svg class="icon"><use href="#i-return"/></svg>Try at your door</span></div>
        </aside>
      </div>`;
  }

  function announce(msg) { $("#bagStatus").textContent = msg; }

  root.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]"); if (!b || b.tagName === "SELECT") return;
    const line = b.closest(".line"), idx = line ? +line.dataset.idx : -1;
    const it = idx > -1 ? Bag.items()[idx] : null;
    switch (b.dataset.act) {
      case "inc": Bag.setQty(idx, it.qty + 1); announce(`Quantity ${it.qty + 1}`); break;
      case "dec": Bag.setQty(idx, it.qty - 1); announce(`Quantity ${it.qty - 1}`); break;
      case "del": Bag.remove(idx); showToast("Removed from bag"); break;
      case "wish": if (!Wish.has(it.id)) Wish.toggle(it.id); Bag.remove(idx); showToast("Moved to wishlist"); break;
      case "apply": applyCoupon(b.dataset.code); return;
      case "unapply": LS.del("pickd-coupon"); couponMsg = ""; showToast("Coupon removed"); break;
      default: return;
    }
    const focusAct = b.dataset.act;
    render();
    // keep focus near where the user was
    const again = idx > -1 && $(`.line[data-idx="${idx}"] [data-act="${focusAct}"]`, root);
    (again && !again.disabled ? again : $(".line [data-act]", root) || $(".btn", root)).focus();
  });
  root.addEventListener("change", (e) => {
    if (e.target.dataset.act !== "size") return;
    const idx = +e.target.closest(".line").dataset.idx;
    Bag.setSize(idx, e.target.value);
    showToast(`Size changed to ${e.target.value}`);
    render();
  });
  root.addEventListener("submit", (e) => {
    if (e.target.id !== "couponForm") return;
    e.preventDefault();
    applyCoupon($("#couponIn").value);
  });

  function applyCoupon(code) {
    const r = checkCoupon(code, totals().subtotal);
    if (!code.trim()) { couponMsg = "Enter a coupon code"; }
    else if (r.ok) { LS.set("pickd-coupon", r.code); couponMsg = ""; showToast(`${r.code} applied — you save ${inr(r.amount)}`); }
    else { couponMsg = r.msg; }
    render();
    const f = $("#couponMsg").textContent ? $("#couponIn") : $("[data-act='unapply']", root);
    f && f.focus();
  }

  // Wishlist cards: re-render the bag when something is added from them
  const origAdd = Bag.add.bind(Bag);
  Bag.add = (...a) => { origAdd(...a); render(); };
  document.addEventListener("click", (e) => { if (e.target.closest("#wlGrid .wish")) setTimeout(render, 0); });

  const pool = TEES.filter((x) => !Bag.items().some((i) => i.id === x.id));
  $("#also").innerHTML = pool.slice(0, 4).map(card).join("");
  render();
})();
