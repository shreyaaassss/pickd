/* =========================================================
   pickd — checkout (demo)
   Sign in (Clerk) → Address → Payment → Order placed
   No payment is taken: orders and addresses stay in this browser.
   ========================================================= */
(function checkout() {
  const root = $("#coRoot");
  const STEPS = ["login", "address", "payment"];
  let step, clerk = null, authState = "loading", showForm = false, payment = LS.get("pickd-pay", "upi"), upiApp = "GPay";
  LS.del("pickd-user"); // the old demo OTP login

  // The signed-in Clerk user, or null
  const user = () => (clerk && clerk.isSignedIn && clerk.user) || null;
  const who = (u) => (u.primaryEmailAddress && u.primaryEmailAddress.emailAddress) || u.username || (u.primaryPhoneNumber && u.primaryPhoneNumber.phoneNumber) || "your account";
  const userPhone = (u) => { const p = u && u.primaryPhoneNumber ? u.primaryPhoneNumber.phoneNumber.replace(/\D/g, "") : ""; return p.length >= 10 ? p.slice(-10) : ""; };
  // Saved addresses belong to the signed-in account; only ones inside the delivery area can be used
  const addrKey = () => `pickd-addresses:${user() ? user().id : "guest"}`, selKey = () => `pickd-addr-sel:${user() ? user().id : "guest"}`;
  const addresses = () => LS.get(addrKey(), []).filter((a) => serviceArea(a.pin));
  const selAddr = () => addresses()[LS.get(selKey(), 0)] || null;
  const fmtPhone = (p) => `+91 ${p.slice(0, 5)} ${p.slice(5)}`;
  const addrLine = (a) => `${a.line1}, ${a.line2}${a.landmark ? ", near " + a.landmark : ""}, ${a.city} ${a.pin}`;

  function setStep(s, focus = true) {
    step = s;
    $$("#steps li").forEach((li) => {
      const i = STEPS.indexOf(li.dataset.step), cur = STEPS.indexOf(s);
      li.className = i < cur ? "done" : i === cur ? "now" : "";
      li.toggleAttribute("aria-current", i === cur);
      if (i === cur) li.setAttribute("aria-current", "step");
    });
    render();
    if (focus) { const h = $("h1", root); h && h.focus(); window.scrollTo({ top: 0 }); }
  }

  /* ---------- Summary column ---------- */
  function summary() {
    const t = totals(step === "payment" ? payment : null);
    return `
    <aside class="summary" aria-label="Order summary">
      <div class="box">
        <h2>Order summary (${Bag.count()})</h2>
        <div class="mini-items">
          ${t.items.map((i) => `<div class="mini"><img src="assets/img/${i.p.img}.jpg" alt="" /><div><p>${esc(i.p.name)}</p><small>Size ${esc(i.size)} · Qty ${i.qty}</small></div><b>${inr(i.p.price * i.qty)}</b></div>`).join("")}
        </div>
        <div class="rows">
          <div><span>Bag total (MRP)</span><span>${inr(t.mrp)}</span></div>
          <div><span>Discount on MRP</span><span class="minus">− ${inr(t.discount)}</span></div>
          ${t.coupon ? `<div><span>Coupon (${t.code})</span><span class="minus">− ${inr(t.coupon)}</span></div>` : ""}
          <div><span>Delivery fee</span><span>${t.delivery ? inr(t.delivery) : '<span class="minus">FREE</span>'}</span></div>
          ${t.cod ? `<div><span>Cash on delivery fee</span><span>${inr(t.cod)}</span></div>` : ""}
          <div class="total"><span>To pay<small>MRP inclusive of all taxes</small></span><span>${inr(t.total)}</span></div>
        </div>
        ${t.saved ? `<p class="save-note">You're saving ${inr(t.saved)}</p>` : ""}
      </div>
      <p class="line-meta"><svg class="icon"><use href="#i-bolt"/></svg>Arrives in about ${t.eta} min after you order</p>
    </aside>`;
  }

  function doneRows() {
    const u = user(), a = selAddr();
    let h = "";
    if (STEPS.indexOf(step) > 0 && u) h += `<div class="done-row"><span><svg class="icon"><use href="#i-check"/></svg>Signed in as ${esc(who(u))}</span><button data-act="logout">Switch account</button></div>`;
    if (step === "payment" && a) h += `<div class="done-row"><span><svg class="icon"><use href="#i-check"/></svg>Deliver to ${esc(a.name)}, ${esc(a.pin)}</span><button data-act="to-address">Change</button></div>`;
    return h;
  }

  /* ---------- Steps ---------- */
  function loginStep() {
    if (authState === "loading") return `
      <section class="co-step" aria-labelledby="stepTitle" aria-busy="true">
        <h1 id="stepTitle" tabindex="-1">Sign in to check out</h1>
        <p class="lead">Loading sign-in…</p>
      </section>`;
    if (authState === "off") return `
      <section class="co-step" aria-labelledby="stepTitle">
        <h1 id="stepTitle" tabindex="-1">Sign in to check out</h1>
        <p class="lead">Sign-in couldn't load. Check your connection and try again. Your bag is saved.</p>
        <button class="btn" type="button" data-act="reload">Try again</button>
      </section>`;
    return `
      <section class="co-step" aria-labelledby="stepTitle">
        <h1 id="stepTitle" tabindex="-1">Sign in to check out</h1>
        <p class="lead">Sign in or create a pickd account to place your order. Your bag is saved.</p>
        <button class="btn" type="button" data-act="signin">Sign in or create account</button>
        <p class="hint tax-note">By continuing, you agree to pickd's Terms &amp; Conditions and Privacy Policy.</p>
      </section>`;
  }

  function addressForm() {
    const u = user(), name = u ? [u.firstName, u.lastName].filter(Boolean).join(" ") : "";
    return `
      <form id="addrForm" novalidate class="co-step">
        <div class="field"><label for="aName">Full name</label><input id="aName" autocomplete="name" value="${esc(name)}" required /></div>
        <div class="field"><label for="aPhone">Mobile number</label><input id="aPhone" type="tel" inputmode="numeric" autocomplete="tel-national" maxlength="10" value="${userPhone(u)}" required /></div>
        <div class="field"><label for="aLine1">Flat, house no., building</label><input id="aLine1" autocomplete="address-line1" required /></div>
        <div class="field"><label for="aLine2">Area, street, sector</label><input id="aLine2" autocomplete="address-line2" required /></div>
        <div class="field"><label for="aLand">Landmark <span class="hint">(optional)</span></label><input id="aLand" /></div>
        <div class="grid2">
          <div class="field"><label for="aPin">Pincode</label><input id="aPin" inputmode="numeric" autocomplete="postal-code" maxlength="6" required aria-describedby="aPinHint" /><p class="hint" id="aPinHint" aria-live="polite">We deliver within ${HUB.radiusKm} km of ${HUB.name}, Pune</p></div>
          <div class="field"><label for="aCity">City</label><input id="aCity" value="Pune" readonly /></div>
        </div>
        <fieldset class="field" style="border:0;margin:0;padding:0">
          <legend>Save as</legend>
          <div class="chips">${["Home", "Work", "Other"].map((t, i) => `<label class="chip"><input type="radio" name="aType" value="${t}" ${i ? "" : "checked"} /><span>${t}</span></label>`).join("")}</div>
        </fieldset>
        <p class="field-error" id="addrErr" role="alert"></p>
        <button class="btn" type="submit">Save &amp; deliver here</button>
        ${addresses().length ? `<button type="button" class="text-link" data-act="cancel-form">Cancel</button>` : ""}
      </form>`;
  }

  function addressStep() {
    const list = addresses(), sel = LS.get(selKey(), 0);
    const formOpen = showForm || !list.length;
    return `
      ${doneRows()}
      <section class="co-step" aria-labelledby="stepTitle">
        <h1 id="stepTitle" tabindex="-1">${list.length && !formOpen ? "Select delivery address" : "Add delivery address"}</h1>
        ${list.length && !formOpen ? `
          <fieldset class="addr-list"><legend class="sr-only">Saved addresses</legend>
            ${list.map((a, i) => `<label class="opt"><input type="radio" name="addr" value="${i}" ${i === sel ? "checked" : ""} />
              <span><b>${esc(a.name)}<span class="tag">${esc(a.type)}</span></b><p>${esc(addrLine(a))}</p><p>${fmtPhone(a.phone)}</p></span></label>`).join("")}
          </fieldset>
          <button type="button" class="btn btn-outline" data-act="new-address"><svg class="icon"><use href="#i-plus"/></svg>Add a new address</button>
          <button type="button" class="btn" data-act="to-payment">Deliver here</button>` : addressForm()}
      </section>`;
  }

  function paymentStep() {
    const t = totals(payment);
    const opt = (v, icon, title, desc, extra = "") => `
      <label class="opt"><input type="radio" name="pay" value="${v}" ${payment === v ? "checked" : ""} />
        <span><b><svg class="icon" style="width:18px;height:18px;vertical-align:-3px;margin-right:6px"><use href="#i-${icon}"/></svg>${title}</b><p>${desc}</p>${payment === v ? extra : ""}</span></label>`;
    return `
      ${doneRows()}
      <section class="co-step" aria-labelledby="stepTitle">
        <h1 id="stepTitle" tabindex="-1">Choose payment</h1>
        <fieldset class="pay-list"><legend class="sr-only">Payment method</legend>
          ${opt("upi", "phone", "UPI", "Pay with any UPI app", `<div class="pay-extra"><fieldset class="chips" style="border:0;margin:0;padding:0"><legend class="sr-only">UPI app</legend>${["GPay", "PhonePe", "Paytm", "Other UPI"].map((a) => `<label class="chip"><input type="radio" name="upiApp" value="${a}" ${a === upiApp ? "checked" : ""} /><span>${a}</span></label>`).join("")}</fieldset></div>`)}
          ${opt("card", "card", "Credit / debit card", "You'll enter card details on your bank's secure page")}
          ${opt("cod", "cash", "Cash on delivery", `Pay cash or UPI to the rider · ${inr(COD_FEE)} handling fee`)}
        </fieldset>
        <p class="demo-note">Demo checkout: placing the order takes no payment and nothing is shipped.</p>
        <button class="btn" data-act="place">Place order · ${inr(t.total)}</button>
      </section>`;
  }

  /* ---------- Render ---------- */
  function render() {
    if (step === "placed") return;
    if (!Bag.items().length) {
      $("#steps").hidden = true;
      root.innerHTML = `<div class="empty" style="grid-column:1/-1"><svg class="icon" aria-hidden="true"><use href="#i-bag"/></svg><h1 tabindex="-1">Your bag is empty</h1><p>Add something you love, then check out here.</p><div class="btns"><a class="btn" href="index.html#tees">Start shopping</a></div></div>`;
      return;
    }
    const body = step === "login" ? loginStep() : step === "address" ? addressStep() : paymentStep();
    root.innerHTML = `<div class="co-step">${body}</div>${summary()}`;
  }

  function openSignIn() {
    if (!clerk) return;
    clerk.openSignIn({ appearance: pickdAuth.appearance(), fallbackRedirectUrl: pickdAuth.here(), signUpFallbackRedirectUrl: pickdAuth.here() });
  }

  /* ---------- Events ---------- */
  root.addEventListener("submit", (e) => {
    e.preventDefault();
    if (e.target.id === "addrForm") saveAddress();
  });

  function saveAddress() {
    const f = { name: $("#aName"), phone: $("#aPhone"), line1: $("#aLine1"), line2: $("#aLine2"), pin: $("#aPin") };
    Object.values(f).forEach((i) => i.removeAttribute("aria-invalid"));
    const bad = [];
    if (f.name.value.trim().length < 2) bad.push([f.name, "Enter the full name"]);
    if (!/^[6-9]\d{9}$/.test(f.phone.value.replace(/\D/g, ""))) bad.push([f.phone, "Enter a valid 10-digit mobile number"]);
    if (!f.line1.value.trim()) bad.push([f.line1, "Enter the flat or house number"]);
    if (!f.line2.value.trim()) bad.push([f.line2, "Enter the area or street"]);
    if (!/^\d{6}$/.test(f.pin.value)) bad.push([f.pin, "Enter a 6-digit pincode"]);
    else if (!serviceArea(f.pin.value)) bad.push([f.pin, NOT_SERVED(f.pin.value).replace(/\.$/, "")]);
    if (bad.length) {
      bad.forEach(([i]) => i.setAttribute("aria-invalid", "true"));
      $("#addrErr").textContent = bad.map((b) => b[1]).join(". ") + ".";
      bad[0][0].focus();
      return;
    }
    const list = addresses();
    list.push({
      name: f.name.value.trim(), phone: f.phone.value.replace(/\D/g, ""), line1: f.line1.value.trim(), line2: f.line2.value.trim(),
      landmark: $("#aLand").value.trim(), pin: f.pin.value, city: "Pune", type: $("input[name=aType]:checked", root).value,
    });
    LS.set(addrKey(), list); LS.set(selKey(), list.length - 1);
    LS.set("pickd-pin", f.pin.value); updateLocation();
    showForm = false; showToast("Address saved");
    setStep("payment");
  }

  root.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    switch (b.dataset.act) {
      case "signin": openSignIn(); break;
      case "reload": location.reload(); break;
      case "logout": if (clerk) clerk.signOut({ redirectUrl: pickdAuth.here() }); break;
      case "new-address": showForm = true; render(); $("#aName").focus(); break;
      case "cancel-form": showForm = false; render(); $("#stepTitle").focus(); break;
      case "to-address": setStep("address"); break;
      case "to-payment": if (selAddr()) { LS.set("pickd-pin", selAddr().pin); updateLocation(); } setStep("payment"); break;
      case "place": placeOrder(); break;
    }
  });
  root.addEventListener("change", (e) => {
    if (e.target.name === "addr") LS.set(selKey(), +e.target.value);
    if (e.target.name === "pay") { payment = e.target.value; LS.set("pickd-pay", payment); render(); $(`input[name=pay][value=${payment}]`, root).focus(); }
    if (e.target.name === "upiApp") upiApp = e.target.value;
  });
  root.addEventListener("input", (e) => {
    if (e.target.id === "aPin") {
      const v = e.target.value.replace(/\D/g, ""), ar = serviceArea(v), h = $("#aPinHint");
      h.textContent = v.length < 6 ? `We deliver within ${HUB.radiusKm} km of ${HUB.name}, Pune` : ar ? `${ar.name}, Pune · delivery in about ${etaFor(20, ar)} min` : `Outside our delivery area`;
      return;
    }
  });

  /* ---------- Place order ---------- */
  function placeOrder() {
    const t = totals(payment), a = selAddr();
    const order = {
      id: "PKD" + Date.now().toString().slice(-8), placedAt: Date.now(), eta: t.eta,
      items: t.items.map((i) => ({ id: i.id, size: i.size, qty: i.qty })), t, address: a, user: user() ? { id: user().id, email: who(user()) } : null,
      payment: payment === "upi" ? `UPI (${upiApp})` : payment === "card" ? "Card" : "Cash on delivery",
    };
    LS.set("pickd-last-order", order);
    Bag.clear(); LS.del("pickd-coupon");
    step = "placed";
    $("#steps").hidden = true;
    renderPlaced(order);
  }

  function renderPlaced(o) {
    const end = o.placedAt + o.eta * 60000;
    root.innerHTML = `
      <section class="placed" style="grid-column:1/-1" aria-labelledby="placedTitle">
        <svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>
        <h1 id="placedTitle" tabindex="-1">Order placed</h1>
        <p>Order <b>${o.id}</b> · paying by ${esc(o.payment)}</p>
        <p class="line-meta" style="justify-content:center"><svg class="icon"><use href="#i-bolt"/></svg>Arriving in</p>
        <p class="countdown" id="countdown" role="timer" aria-live="off">${o.eta}:00</p>
        <div class="box">
          <h2>Delivering to</h2>
          <p><b>${esc(o.address.name)}</b> · ${fmtPhone(o.address.phone)}</p>
          <p class="tax-note">${esc(addrLine(o.address))}</p>
        </div>
        <div class="box">
          <h2>Items (${o.items.reduce((n, i) => n + i.qty, 0)})</h2>
          <div class="mini-items">${o.t.items.map((i) => `<div class="mini"><img src="assets/img/${i.p.img}.jpg" alt="" /><div><p>${esc(i.p.name)}</p><small>Size ${esc(i.size)} · Qty ${i.qty}</small></div><b>${inr(i.p.price * i.qty)}</b></div>`).join("")}</div>
          <div class="rows"><div class="total"><span>${o.payment === "Cash on delivery" ? "To pay on delivery" : "Total"}</span><span>${inr(o.t.total)}</span></div></div>
        </div>
        <div class="btns"><a class="btn" href="index.html">Continue shopping</a></div>
      </section>`;
    $("#placedTitle").focus();
    window.scrollTo({ top: 0 });
    const cd = $("#countdown");
    const tick = () => {
      const s = Math.max(0, Math.round((end - Date.now()) / 1000));
      cd.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
      if (!s) { clearInterval(timer); cd.textContent = "Arriving now"; }
    };
    const timer = setInterval(tick, 1000); tick();
  }

  // The toast's "View bag" link makes no sense mid-checkout
  if ($("#toast a")) $("#toast a").hidden = true;

  // Start: show the sign-in step while Clerk loads, then follow the shopper's sign-in state
  setStep("login", false);
  pickdAuth.ready.then((c) => {
    clerk = c;
    authState = c ? "ready" : "off";
    if (!c) return render();
    const sync = () => {
      if (step === "placed") return;
      if (user() && step === "login") { showToast("Signed in"); setStep("address"); }
      else if (!user() && step !== "login") setStep("login");
      else if (step === "login") render();
    };
    clerk.addListener(sync);
    if (user()) setStep("address", false);
    else { render(); if (Bag.items().length) openSignIn(); }
  });
})();
