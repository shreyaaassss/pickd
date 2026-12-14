"use client";
import { OrganizationSwitcher, UserButton, useClerk, useUser } from "@clerk/nextjs";
import { useEffect } from "react";
import { Icon } from "./icon";
import { useSahil } from "./sahil";
import { useShop } from "./shop-provider";

/** Clerk's windows styled like pickd: square corners, Inter Tight, 44-48px tap targets. */
function useAppearance() {
  const [sahil] = useSahil();
  const link = { display: "inline-flex", alignItems: "center", minHeight: "24px" };
  const shared = { borderRadius: "0", fontFamily: "var(--font)" };
  return {
    elements: {
      socialButtonsBlockButton: { minHeight: "44px" }, formButtonPrimary: { minHeight: "48px" },
      modalCloseButton: { minWidth: "44px", minHeight: "44px" }, formFieldInput: { minHeight: "44px" },
      formFieldInputShowPasswordButton: { minWidth: "44px", minHeight: "44px" },
      footerActionLink: link, formFieldAction: link,
    },
    variables: sahil
      ? { ...shared, colorPrimary: "#ff4fa3", colorBackground: "#0b0b0b", colorForeground: "#ffffff", colorInput: "#141414", colorInputForeground: "#ffffff" }
      : { ...shared, colorPrimary: "#111111", colorForeground: "#111111" },
  };
}

export function useAccount() {
  const clerk = useClerk();
  const { isLoaded, isSignedIn, user } = useUser();
  const { showToast } = useShop();
  const appearance = useAppearance();
  const open = () => {
    if (!clerk.loaded) return showToast("Sign-in is loading, try again in a moment");
    if (isSignedIn) return clerk.openUserProfile({ appearance });
    clerk.openSignIn({ appearance, fallbackRedirectUrl: location.href, signUpFallbackRedirectUrl: location.href });
  };
  return { isLoaded, isSignedIn: !!isSignedIn, user, open, appearance, signOut: () => clerk.signOut({ redirectUrl: location.href }) };
}

export function AccountButton({ className, onOpen }: { className: string; onOpen: () => void }) {
  const { isSignedIn, open } = useAccount();
  return <button type="button" className={className} onClick={() => { onOpen(); open(); }}>{isSignedIn ? "My account" : "Sign in"}</button>;
}

export function HeaderAccount() {
  const { isSignedIn, user, open, appearance } = useAccount();
  if (!isSignedIn) return <button type="button" className="icon-btn hide-sm" aria-label="Sign in" onClick={open}><Icon name="user" /></button>;
  return (
    <>
      {/* Brand teams only; ordinary shoppers belong to no organization */}
      {!!user?.organizationMemberships.length && <div className="org-slot"><OrganizationSwitcher appearance={appearance} /></div>}
      <div className="user-slot">
        <UserButton appearance={appearance}>
          <UserButton.MenuItems><UserButton.Link label="My orders" labelIcon={<Icon name="bag" className="menu-icon" />} href="/orders" /></UserButton.MenuItems>
        </UserButton>
      </div>
    </>
  );
}

const PROMPTED = "pickd-signin-prompted";

/** Signed-out visitors get the sign-in window once per visit, and can close it and keep browsing. */
export function SignInPrompt() {
  const clerk = useClerk();
  const { isLoaded, isSignedIn } = useUser();
  const appearance = useAppearance();
  useEffect(() => {
    if (!isLoaded || isSignedIn) return;
    let timer: ReturnType<typeof setTimeout>;
    const ask = (tries: number) => {
      try { if (sessionStorage.getItem(PROMPTED)) return; } catch { return; }
      if (document.querySelector("dialog[open]") || document.body.style.overflow === "hidden") {
        if (tries < 20) timer = setTimeout(() => ask(tries + 1), 1500); // wait until they close it
        return;
      }
      sessionStorage.setItem(PROMPTED, "1");
      clerk.openSignIn({ appearance, fallbackRedirectUrl: location.href, signUpFallbackRedirectUrl: location.href });
    };
    timer = setTimeout(() => ask(0), 1200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a theme change must not ask again
  }, [isLoaded, isSignedIn]);
  return null;
}
