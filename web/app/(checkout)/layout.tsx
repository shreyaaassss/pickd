import Link from "next/link";
import { Icon } from "@/components/icon";
import { Logo } from "@/components/sahil";

export default function CheckoutLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="co-header">
        <Link href="/bag" className="co-back"><Icon name="chev-left" />Bag</Link>
        <Link href="/" className="logo" aria-label="pickd home"><Logo base="black" /></Link>
        <span className="secure"><Icon name="lock" /><b>Secure checkout</b></span>
      </header>
      <main id="main">{children}</main>
      <p className="co-footer">This is a demo checkout. Orders are saved, but no payment is taken and nothing is shipped.</p>
    </>
  );
}
