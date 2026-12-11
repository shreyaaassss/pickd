/* =========================================================
   pickd — sign in with Clerk (https://clerk.com/docs/js-frontend)
   Loads Clerk from its CDN, then:
   - header account icon and menu "Account" link open the sign-in window
   - once signed in, the header shows Clerk's user button (profile + sign out)
   ========================================================= */
(function clerkAuth() {
  const key = typeof CLERK_PUBLISHABLE_KEY === "string" ? CLERK_PUBLISHABLE_KEY.trim() : "";
  const accountBtns = $$("[data-account]");
  if (!/^pk_(test|live)_/.test(key)) {
    console.info("pickd: Clerk sign-in is off. Add a publishable key in js/clerk-config.js.");
    return;
  }
  // The key encodes the Frontend API host, e.g. "xyz.clerk.accounts.dev$"
  let host;
  try { host = atob(key.split("_")[2]).replace(/\$$/, ""); } catch { return console.warn("pickd: Clerk key looks wrong"); }

  const load = (src, attrs = {}) => new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src; s.async = true; s.crossOrigin = "anonymous";
    Object.entries(attrs).forEach(([k, v]) => s.setAttribute(k, v));
    s.onload = resolve; s.onerror = () => reject(new Error("Failed to load " + src));
    document.head.appendChild(s);
  });

  // Match the site: square corners, black (or pink in the Sahil theme), Inter Tight
  const appearance = () => {
    const sahil = document.documentElement.classList.contains("theme-sahil") || document.body.classList.contains("theme-sahil");
    return {
      variables: sahil
        ? { colorPrimary: "#ff4fa3", colorBackground: "#0b0b0b", colorText: "#ffffff", colorInputBackground: "#141414", colorInputText: "#ffffff", borderRadius: "0", fontFamily: "Inter Tight, system-ui, sans-serif" }
        : { colorPrimary: "#111111", colorText: "#111111", borderRadius: "0", fontFamily: "Inter Tight, system-ui, sans-serif" },
    };
  };

  let clerk = null;
  function render() {
    const signedIn = !!(clerk && clerk.isSignedIn);
    const slot = $("#userButton");
    accountBtns.forEach((b) => {
      const inHeader = b.classList.contains("icon-btn");
      if (inHeader) b.hidden = signedIn;
      else b.textContent = signedIn ? "My account" : "Sign in";
      b.setAttribute("aria-label", signedIn ? "My account" : "Sign in");
    });
    // Organizations: team switcher next to the user button (desktop header)
    const org = $("#orgSwitcher");
    if (org) {
      org.hidden = !signedIn;
      if (signedIn && !org.dataset.mounted) {
        clerk.mountOrganizationSwitcher(org, { appearance: appearance(), afterSelectOrganizationUrl: location.href, afterCreateOrganizationUrl: location.href });
        org.dataset.mounted = "1";
      } else if (!signedIn && org.dataset.mounted) {
        clerk.unmountOrganizationSwitcher(org); delete org.dataset.mounted;
      }
    }
    if (!slot) return;
    slot.hidden = !signedIn;
    if (signedIn && !slot.dataset.mounted) {
      clerk.mountUserButton(slot, { appearance: appearance(), afterSignOutUrl: location.href });
      slot.dataset.mounted = "1";
    } else if (!signedIn && slot.dataset.mounted) {
      clerk.unmountUserButton(slot); delete slot.dataset.mounted;
    }
  }

  /* Signed-out visitors get the sign-in window once per visit (browser session).
     They can close it and keep browsing; it won't reappear until their next visit. */
  const PROMPTED = "pickd-signin-prompted";
  function promptSignIn(tries = 0) {
    if (!clerk || clerk.isSignedIn) return;
    try { if (sessionStorage.getItem(PROMPTED)) return; } catch {}
    if (/__clerk|sign-in|sign-up/i.test(location.search + location.hash)) return; // mid sign-in redirect
    const busy = document.querySelector("dialog[open]") || document.body.style.overflow === "hidden";
    if (busy) { if (tries < 20) setTimeout(() => promptSignIn(tries + 1), 1500); return; } // wait until they close it
    try { sessionStorage.setItem(PROMPTED, "1"); } catch {}
    clerk.openSignIn({ appearance: appearance() });
  }

  accountBtns.forEach((b) => b.addEventListener("click", (e) => {
    e.preventDefault();
    if (typeof closeDrawer === "function") closeDrawer();
    if (!clerk) return showToast("Sign-in is loading, try again in a moment");
    clerk.isSignedIn ? clerk.openUserProfile({ appearance: appearance() }) : clerk.openSignIn({ appearance: appearance() });
  }));

  load(`https://${host}/npm/@clerk/ui@1/dist/ui.browser.js`)
    .then(() => load(`https://${host}/npm/@clerk/clerk-js@6/dist/clerk.browser.js`, { "data-clerk-publishable-key": key }))
    .then(() => window.Clerk.load({ ui: { ClerkUI: window.__internal_ClerkUICtor }, appearance: appearance() }))
    .then(() => {
      clerk = window.Clerk;
      clerk.addListener(render);
      render();
      setTimeout(promptSignIn, 1200); // let the page settle first
    })
    .catch((err) => console.warn("pickd: Clerk failed to load", err));
})();
