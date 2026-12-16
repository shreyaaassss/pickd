import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { Inter_Tight } from "next/font/google";
import { DemoNotice } from "@/components/demo-notice";
import { Overlays } from "@/components/overlays";
import { ShopProvider } from "@/components/shop-provider";
import { SkipLink } from "@/components/skip-link";
import { Sprite } from "@/components/sprite";
import { getCatalogue } from "@/lib/catalogue";
import "./css/styles.css";
import "./css/shop.css";
import "./css/next.css";

const interTight = Inter_Tight({ subsets: ["latin"], variable: "--font-inter-tight" });

// The public address, used in link previews. Vercel fills in its own until there is a domain.
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;

export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL ?? (host ? `https://${host}` : "http://localhost:3000")),
  title: { default: "pickd — Celestial graphic tees, delivered in minutes", template: "%s — pickd" },
  description: "Shop Celestial graphic tees on pickd and get them delivered in 60 minutes across Pune.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={interTight.variable}>
      <body>
        <ClerkProvider>
          <ShopProvider catalogue={await getCatalogue()}>
            <Sprite />
            <SkipLink />
            <DemoNotice />
            {children}
            <Overlays />
          </ShopProvider>
        </ClerkProvider>
      </body>
    </html>
  );
}
