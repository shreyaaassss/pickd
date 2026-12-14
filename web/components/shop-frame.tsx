import { getCatalogue } from "@/lib/catalogue";
import { inr } from "@/lib/shop";
import { SignInPrompt } from "./account";
import { Footer } from "./footer";
import { Header } from "./header";
import { Icon } from "./icon";

/** Announcement bar, menu and footer around every shop page. Checkout has its own plain header. */
export async function ShopFrame({ children }: { children: React.ReactNode }) {
  const { fees } = await getCatalogue();
  const news = ["60-minute delivery across Pune", `Free delivery on orders above ${inr(fees.freeDeliveryMin)}`, "Try it on at your door — return on the spot"];
  return (
    <>
      <div className="ticker" role="region" aria-label="Announcements">
        <div className="ticker-track">
          {[...news, ...news].map((t, i) => <span key={i} aria-hidden={i >= news.length || undefined}>{i % news.length === 0 && <Icon name="bolt" />}{t}</span>)}
        </div>
      </div>
      <Header />
      {children}
      <Footer />
      <SignInPrompt />
    </>
  );
}
