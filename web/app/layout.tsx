import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { Inter_Tight } from "next/font/google";
import { SignInPrompt } from "@/components/account";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { Icon } from "@/components/icon";
import { Overlays } from "@/components/overlays";
import { ShopProvider } from "@/components/shop-provider";
import { Sprite } from "@/components/sprite";
import { getCatalogue } from "@/lib/catalogue";
import { inr } from "@/lib/shop";
import "./css/styles.css";
import "./css/shop.css";
import "./css/theme-sahil.css";
import "./css/next.css";

const interTight = Inter_Tight({ subsets: ["latin"], variable: "--font-inter-tight" });

export const metadata: Metadata = {
  title: { default: "pickd — Celestial graphic tees, delivered in minutes", template: "%s — pickd" },
  description: "Shop Celestial graphic tees on pickd and get them delivered in 60 minutes across Pune.",
};

// Sets the Sahil palette before the first paint, so the page never flashes the wrong colours
const THEME = `try{if(localStorage.getItem("pickd-theme")==="sahil")document.documentElement.classList.add("theme-sahil")}catch(e){}`;

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const catalogue = await getCatalogue();
  const news = ["60-minute delivery across Pune", `Free delivery on orders above ${inr(catalogue.freeDeliveryMin)}`, "Try it on at your door — return on the spot"];
  return (
    <html lang="en" className={interTight.variable} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME }} /></head>
      <body>
        <ClerkProvider>
          <ShopProvider catalogue={catalogue}>
            <Sprite />
            <a className="skip" href="#main">Skip to content</a>
            <div className="ticker" role="region" aria-label="Announcements">
              <div className="ticker-track">
                {[...news, ...news].map((t, i) => <span key={i} aria-hidden={i >= news.length || undefined}>{i % news.length === 0 && <Icon name="bolt" />}{t}</span>)}
              </div>
            </div>
            <Header />
            {children}
            <Footer />
            <Overlays />
            <SignInPrompt />
          </ShopProvider>
        </ClerkProvider>
      </body>
    </html>
  );
}
