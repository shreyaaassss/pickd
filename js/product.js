/* =========================================================
   pickd — product page (product.html?id=…)
   Snitch order: title → price → tax note → offer → size → delivery band
   → ADD TO BAG → delivery / description / returns accordions
   ========================================================= */
(function productPage() {
  const id = new URLSearchParams(location.search).get("id");
  const p = getProduct(id);
  const root = $("#pdp");

  if (!p) {
    $("#crumbs").innerHTML = `<a href="index.html">Home</a>`;
    root.innerHTML = `<div class="empty"><h1 class="page-title">Product not found</h1><p>This style may have sold out or the link is wrong.</p><div class="btns"><a class="btn" href="index.html">Start shopping</a></div></div>`;
    $("#also").closest("section").hidden = true;
    return;
  }

  document.title = `${p.name} — pickd`;
  const catLink = "index.html#tees";
  $("#crumbs").innerHTML = `<a href="index.html">Home</a><span aria-hidden="true">/</span><a href="${catLink}">${CAT_LABEL[p.cat]}</a><span aria-hidden="true">/</span><span aria-current="page">${esc(p.name)}</span>`;

  const d = describe(p);
  const sizes = sizesFor(p);
  const oneSize = sizes.length === 1;
  const li = (a) => a.map((x) => `<li>${esc(x)}</li>`).join("");

  root.innerHTML = `
  <div class="pdp">
    ${p.views ? `
    <div class="pdp-gallery">
      <div class="pdp-media">${p.views.map((v, i) => `<img src="assets/img/${v.img}.jpg" alt="${esc(p.name)}, ${v.side} view, worn by a model" data-view="${v.side}" ${i ? "hidden" : ""} />`).join("")}</div>
      <div class="views" role="group" aria-label="Choose view">
        ${p.views.map((v, i) => `<button type="button" data-show="${v.side}" aria-pressed="${!i}" aria-label="${v.side === "front" ? "Front" : "Back"} view"><img src="assets/img/${v.img}.jpg" alt="" /><span>${v.side}</span></button>`).join("")}
      </div>
    </div>` : `<div class="pdp-media"><img src="assets/img/${p.img}.jpg" alt="${esc(p.name)} worn by a model" /></div>`}
    <div class="pdp-info">
      <div>
        <p class="pdp-eyebrow">${p.cat === "tees" ? "Celestial" : CAT_LABEL[p.cat]}</p>
        <h1 class="pdp-title">${esc(p.name)}</h1>
        <div class="pdp-price">
          <b><span class="sr-only">Price </span>${inr(p.price)}</b>
          <s><span class="sr-only">MRP </span>${inr(p.mrp)}</s>
          <span class="off">${offPct(p)}% off</span>
        </div>
        <p class="tax-note">MRP inclusive of all taxes</p>
      </div>

      <div class="offer">
        <p><code>PICKD10</code>10% off on orders above ₹1,499</p>
        <button type="button" id="copyCode" aria-label="Copy code PICKD10">Copy</button>
      </div>

      <div>
        <div class="size-head">
          <h2 id="sizeLabel">${oneSize ? "Size: One size" : "Select size"}</h2>
          ${oneSize ? "" : `<button type="button" class="text-link" id="sgOpen">Size guide</button>`}
        </div>
        ${oneSize ? "" : `<fieldset class="sizes" aria-labelledby="sizeLabel">${sizeButtons(p)}</fieldset>`}
        <p class="field-error" id="sizeErr" role="alert"></p>
      </div>

      <p class="eta-band" id="etaBand"><svg class="icon"><use href="#i-bolt"/></svg><span></span></p>

      <div class="buy-row buy-sticky">
        <button class="btn" id="addBtn">Add to bag</button>
        <button class="wish-big" data-wish-toggle data-id="${p.id}" aria-pressed="${Wish.has(p.id)}" aria-label="Save to wishlist"><svg class="icon"><use href="#i-heart"/></svg></button>
      </div>

      <div>
        <details class="acc" open>
          <summary>Delivery</summary>
          <div class="acc-body">
            <form class="pin-form" id="pinForm" novalidate>
              <label for="pin" class="sr-only">Pincode</label>
              <input id="pin" inputmode="numeric" autocomplete="postal-code" maxlength="6" placeholder="Enter pincode" value="${esc(LS.get("pickd-pin", ""))}" />
              <button type="submit">Check</button>
            </form>
            <p class="pin-result" id="pinResult" aria-live="polite"></p>
          </div>
        </details>
        <details class="acc">
          <summary>Description &amp; fit</summary>
          <div class="acc-body">
            <p>${esc(d.intro)}</p>
            <h3>Size &amp; fit</h3><ul>${li(d.fit)}</ul>
            <h3>Specification</h3><ul>${li(d.spec)}</ul>
            <h3>Wash care</h3><ul>${li(d.care)}</ul>
            <p class="tax-note">SKU: PKD-${p.id.toUpperCase()}</p>
          </div>
        </details>
        <details class="acc">
          <summary>Returns</summary>
          <div class="acc-body"><ul>
            <li>Try it on at your door — hand it back to the rider if it doesn't fit, at no cost.</li>
            <li>After delivery, return or exchange within 7 days.</li>
            <li>Prepaid orders are refunded to the original payment method; cash-on-delivery orders to a UPI ID of your choice.</li>
            <li>Items must be unworn, with tags attached.</li>
          </ul></div>
        </details>
      </div>
    </div>
  </div>`;

  // Size selection
  let picked = oneSize ? sizes[0] : null;
  root.addEventListener("click", (e) => {
    const v = e.target.closest("[data-show]");
    if (v) {
      $$(".pdp-media img", root).forEach((img) => { img.hidden = img.dataset.view !== v.dataset.show; });
      $$("[data-show]", root).forEach((b) => b.setAttribute("aria-pressed", String(b === v)));
      return;
    }
    const s = e.target.closest(".size");
    if (!s) return;
    picked = s.dataset.size;
    $$(".size", root).forEach((b) => b.setAttribute("aria-pressed", String(b === s)));
    $("#sizeLabel").textContent = `Size: ${picked}`;
    $("#sizeErr").textContent = "";
  });

  $("#addBtn").addEventListener("click", (e) => {
    if (!picked) {
      $("#sizeErr").textContent = "Please select a size";
      const first = $(".size:not([disabled])", root);
      first && first.focus();
      return;
    }
    Bag.add(p.id, picked);
    openSheet(p.id, picked, e.currentTarget);
  });

  $("#copyCode").addEventListener("click", () => {
    (navigator.clipboard ? navigator.clipboard.writeText("PICKD10") : Promise.reject()).then(
      () => showToast("Code PICKD10 copied"), () => showToast("Use code PICKD10 in your bag"));
  });

  // Delivery line follows the saved pincode (Pune City by default)
  function etaBand() {
    const a = currentArea();
    $("#etaBand span").textContent = `Delivered in ${etaFor(p.eta, a)} minutes to ${a.name}, Pune · Try at your door`;
  }
  etaBand();

  // Pincode check: pickd delivers within 30 km of Pune City (see SERVICE_AREAS in data.js)
  function checkPin() {
    const v = $("#pin").value.trim(), out = $("#pinResult");
    if (!/^\d{6}$/.test(v)) { out.className = "pin-result bad"; out.textContent = "Enter a valid 6-digit pincode"; return; }
    const a = serviceArea(v);
    if (a) {
      LS.set("pickd-pin", v); updateLocation(); etaBand();
      out.className = "pin-result ok"; out.textContent = `Delivery to ${a.name}, ${v} in about ${etaFor(p.eta, a)} minutes. Free over ₹${FREE_DELIVERY_MIN}.`;
    } else { out.className = "pin-result bad"; out.textContent = NOT_SERVED(v); }
  }
  $("#pinForm").addEventListener("submit", (e) => { e.preventDefault(); checkPin(); });
  if ($("#pin").value) checkPin();
  document.addEventListener("pickd:pin", () => { $("#pin").value = LS.get("pickd-pin"); checkPin(); });

  // Size guide
  const sg = $("#sizeGuide");
  if (!oneSize) {
    const charts = {
      tees: [["Size", "Chest (in)", "Length (in)", "Shoulder (in)"], ["S", "42", "27", "21"], ["M", "44", "28", "22"], ["L", "46", "29", "23"], ["XL", "48", "30", "24"], ["XXL", "50", "31", "25"]],
      bottoms: [["Size", "Waist (in)", "Hip (in)", "Inseam (in)"], ["28", "28", "38", "30"], ["30", "30", "40", "30"], ["32", "32", "42", "31"], ["34", "34", "44", "31"], ["36", "36", "46", "32"]],
      sneakers: [["Size", "EU", "US", "Foot length (cm)"], ["UK 6", "40", "7", "25.0"], ["UK 7", "41", "8", "25.8"], ["UK 8", "42", "9", "26.7"], ["UK 9", "43", "10", "27.5"], ["UK 10", "44", "11", "28.4"]],
    };
    const rows = charts[p.cat] || charts.tees;
    $("#sgBody").innerHTML = `<table class="size-table"><thead><tr>${rows[0].map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead>
      <tbody>${rows.slice(1).map((r) => `<tr><th scope="row">${r[0]}</th>${r.slice(1).map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>
      <p>Garment measurements. ${p.cat === "tees" ? "Our tees are oversized — size down for a closer fit." : "If you're between sizes, size up."}</p>`;
    $("#sgOpen").addEventListener("click", () => sg.showModal());
    sg.addEventListener("click", (e) => { if (e.target === sg || e.target.closest("[data-close-modal]")) sg.close(); });
  }

  // You may also like: same category first, then tees
  // Most similar Celestial tees first: same print side and colour, then the rest
  const score = (x) => (p.tags || []).filter((t) => (x.tags || []).includes(t)).length;
  const also = CATALOGUE.filter((x) => x.id !== p.id).sort((a, b) => score(b) - score(a)).slice(0, 4);
  $("#also").innerHTML = also.map(card).join("");
})();
