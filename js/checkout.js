/* =========================================================
   pickd — checkout (demo)
   Login (mobile + OTP) → Address → Payment → Order placed
   No SMS is sent, no payment is taken: everything stays in this browser.
   ========================================================= */
(function checkout() {
  const root = $("#coRoot");
  const STEPS = ["login", "address", "payment"];
  let step, otpPhase = false, phoneDraft = "", resendTimer, showForm = false, payment = LS.get("pickd-pay", "upi"), upiApp = "GPay";

  const user = () => LS.get("pickd-user", null);
  // Only addresses inside the delivery area can be used (older saved ones outside it are dropped)
  const addresses = () => LS.get("pickd-addresses", []).filter((a) => serviceArea(a.pin));
  const selAddr = () => addresses()[LS.get("pickd-addr-sel", 0)] || null;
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
    if (STEPS.indexOf(step) > 0 && u) h += `<div class="done-row"><span><svg class="icon"><use href="#i-check"/></svg>Logged in as ${fmtPhone(u.phone)}</span><button data-act="logout">Change</button></div>`;
    if (step === "payment" && a) h += `<div class="done-row"><span><svg class="icon"><use href="#i-check"/></svg>Deliver to ${esc(a.name)}, ${esc(a.pin)}</span><button data-act="to-address">Change</button></div>`;
    return h;
  }

  /* ---------- Steps ---------- */
  function loginStep() {
    if (!otpPhase) return `
      <section class="co-step" aria-labelledby="stepTitle">
        <h1 id="stepTitle" tabindex="-1">Enter mobile number</h1>
        <p class="lead">We'll send a one-time code to log you in. Your bag is saved.</p>
        <form id="phoneForm" novalidate class="co-step">
          <div class="field">
            <label for="phone">Mobile number</label>
            <div class="phone"><span aria-hidden="true">+91</span><input id="phone" type="tel" inputmode="numeric" autocomplete="tel-national" maxlength="10" placeholder="98765 43210" aria-describedby="phoneErr" value="${esc(phoneDraft)}" /></div>
            <p class="field-error" id="phoneErr" role="alert"></p>
          </div>
          <button class="btn" type="submit">Send OTP</button>
          <p class="hint tax-note">By continuing, you agree to pickd's Terms &amp; Conditions and Privacy Policy.</p>
        </form>
      </section>`;
    return `
      <section class="co-step" aria-labelledby="stepTitle">
        <h1 id="stepTitle" tabindex="-1">Verify your number</h1>
        <p class="lead">Enter the 4-digit code sent to <b>${fmtPhone(phoneDraft)}</b> <button class="text-link" data-act="change-phone">Change</button></p>
        <p class="demo-note">Demo checkout: no SMS is sent. Enter any 4 digits.</p>
        <form id="otpForm" novalidate class="co-step">
          <fieldset class="field" style="border:0;margin:0;padding:0">
            <legend>One-time code</legend>
            <div class="otp">${[0, 1, 2, 3].map((i) => `<input inputmode="numeric" maxlength="1" ${i === 0 ? 'autocomplete="one-time-code"' : 'autocomplete="off"'} aria-label="Digit ${i + 1}" />`).join("")}</div>
            <p class="field-error" id="otpErr" role="alert"></p>
          </fieldset>
          <button class="btn" type="submit">Verify &amp; continue</button>
          <button type="button" class="text-link" id="resend" disabled>Resend code in 30s</button>
        </form>
      </section>`;
  }

  function addressForm() {
    const u = user();
    return `
      <form id="addrForm" novalidate class="co-step">
        <div class="field"><label for="aName">Full name</label><input id="aName" autocomplete="name" required /></div>
        <div class="field"><label for="aPhone">Mobile number</label><input id="aPhone" type="tel" inputmode="numeric" autocomplete="tel-national" maxlength="10" value="${u ? u.phone : ""}" required /></div>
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
    const list = addresses(), sel = LS.get("pickd-addr-sel", 0);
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
    if (step === "login" && otpPhase) startResend();
  }

  function startResend() {
    let n = 30; const b = $("#resend");
    clearInterval(resendTimer);
    resendTimer = setInterval(() => {
      if (!document.body.contains(b)) return clearInterval(resendTimer);
      n -= 1;
      if (n <= 0) { clearInterval(resendTimer); b.disabled = false; b.textContent = "Resend code"; }
      else b.textContent = `Resend code in ${n}s`;
    }, 1000);
  }

  /* ---------- Events ---------- */
  root.addEventListener("submit", (e) => {
    e.preventDefault();
    if (e.target.id === "phoneForm") {
      const v = $("#phone").value.replace(/\D/g, "");
      if (!/^[6-9]\d{9}$/.test(v)) { $("#phoneErr").textContent = "Enter a valid 10-digit mobile number"; $("#phone").setAttribute("aria-invalid", "true"); $("#phone").focus(); return; }
      phoneDraft = v; otpPhase = true; render(); $("#stepTitle").focus(); showToast(`Code sent to ${fmtPhone(v)} (demo)`);
    }
    if (e.target.id === "otpForm") {
      const code = $$(".otp input", root).map((i) => i.value).join("");
      if (!/^\d{4}$/.test(code)) { $("#otpErr").textContent = "Enter all 4 digits"; ($$(".otp input", root).find((i) => !i.value) || $(".otp input", root)).focus(); return; }
      LS.set("pickd-user", { phone: phoneDraft });
      clearInterval(resendTimer); otpPhase = false;
      showToast("Logged in");
      setStep("address");
    }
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
    LS.set("pickd-addresses", list); LS.set("pickd-addr-sel", list.length - 1);
    LS.set("pickd-pin", f.pin.value); updateLocation();
    showForm = false; showToast("Address saved");
    setStep("payment");
  }

  root.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    switch (b.dataset.act) {
      case "change-phone": otpPhase = false; clearInterval(resendTimer); render(); $("#phone").focus(); break;
      case "logout": LS.del("pickd-user"); phoneDraft = ""; otpPhase = false; setStep("login"); break;
      case "new-address": showForm = true; render(); $("#aName").focus(); break;
      case "cancel-form": showForm = false; render(); $("#stepTitle").focus(); break;
      case "to-address": setStep("address"); break;
      case "to-payment": if (selAddr()) { LS.set("pickd-pin", selAddr().pin); updateLocation(); } setStep("payment"); break;
      case "place": placeOrder(); break;
    }
  });
  root.addEventListener("change", (e) => {
    if (e.target.name === "addr") LS.set("pickd-addr-sel", +e.target.value);
    if (e.target.name === "pay") { payment = e.target.value; LS.set("pickd-pay", payment); render(); $(`input[name=pay][value=${payment}]`, root).focus(); }
    if (e.target.name === "upiApp") upiApp = e.target.value;
  });
  // OTP boxes: auto-advance, backspace back, paste all four
  root.addEventListener("input", (e) => {
    if (e.target.id === "aPin") {
      const v = e.target.value.replace(/\D/g, ""), ar = serviceArea(v), h = $("#aPinHint");
      h.textContent = v.length < 6 ? `We deliver within ${HUB.radiusKm} km of ${HUB.name}, Pune` : ar ? `${ar.name}, Pune · delivery in about ${etaFor(20, ar)} min` : `Outside our delivery area`;
      return;
    }
    if (!e.target.closest(".otp")) return;
    const boxes = $$(".otp input", root), i = boxes.indexOf(e.target);
    const digits = e.target.value.replace(/\D/g, "");
    if (digits.length > 1) { digits.slice(0, 4).split("").forEach((d, j) => { if (boxes[j]) boxes[j].value = d; }); boxes[Math.min(3, digits.length - 1)].focus(); return; }
    e.target.value = digits;
    if (digits && boxes[i + 1]) boxes[i + 1].focus();
    $("#otpErr").textContent = "";
  });
  root.addEventListener("keydown", (e) => {
    if (!e.target.closest(".otp") || e.key !== "Backspace" || e.target.value) return;
    const boxes = $$(".otp input", root), i = boxes.indexOf(e.target);
    if (boxes[i - 1]) { boxes[i - 1].focus(); boxes[i - 1].value = ""; e.preventDefault(); }
  });
  root.addEventListener("paste", (e) => {
    if (!e.target.closest(".otp")) return;
    const d = (e.clipboardData.getData("text") || "").replace(/\D/g, "").slice(0, 4);
    if (!d) return;
    e.preventDefault();
    const boxes = $$(".otp input", root);
    d.split("").forEach((c, j) => { boxes[j].value = c; });
    boxes[Math.min(3, d.length - 1)].focus();
  });

  /* ---------- Place order ---------- */
  function placeOrder() {
    const t = totals(payment), a = selAddr();
    const order = {
      id: "PKD" + Date.now().toString().slice(-8), placedAt: Date.now(), eta: t.eta,
      items: t.items.map((i) => ({ id: i.id, size: i.size, qty: i.qty })), t, address: a,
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

  // Start: logged-in shoppers skip straight to the address step
  setStep(user() ? "address" : "login", false);
})();
