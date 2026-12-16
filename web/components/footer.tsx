"use client";
import Link from "next/link";
import { Icon } from "./icon";
import { Logo } from "./logo";
import { SupportButton } from "./support";
import { useShop } from "./shop-provider";
import { TeeLink } from "./tee-link";

const Links = ({ items }: { items: string[] }) => items.map((t) => <li key={t}><a href="#">{t}</a></li>);

export function Footer() {
  const { setLocationOpen } = useShop();
  return (
    <footer className="footer">
      <div className="wrap footer-top">
        <div className="footer-brand">
          <Logo base="white" />
          <p>Home of Celestial — graphic tees from cosmos to your closet, delivered across Pune in 60 minutes.</p>
          <form className="nl" onSubmit={(e) => e.preventDefault()}>
            <label htmlFor="nl">Get first dibs on drops</label>
            <div><input id="nl" type="email" placeholder="Your email address" autoComplete="email" /><button className="btn btn-light" type="submit">Subscribe</button></div>
          </form>
        </div>
        <div><h3>Shop Celestial</h3><ul>
          <li><TeeLink tab="all">All tees</TeeLink></li><li><TeeLink tab="back">Back Print</TeeLink></li>
          <li><TeeLink tab="front">Front Print</TeeLink></li><li><TeeLink tab="black">Black Tees</TeeLink></li>
          <li><TeeLink tab="white">White Tees</TeeLink></li>
        </ul></div>
        <div><h3>Help</h3><ul>
          <li><Link href="/orders">My Orders</Link></li>
          <li><Link href="/credits">pickd Credits</Link></li>
          <Links items={["Returns & Refunds"]} />
          <li><button type="button" className="foot-link" onClick={() => setLocationOpen(true)}>Delivery Areas</button></li>
          <Links items={["FAQ"]} />
          <li><SupportButton className="foot-link">Contact Us</SupportButton></li>
        </ul></div>
        <div><h3>Company</h3><ul><Links items={["About pickd", "Careers"]} /><li><Link href="/sell">Sell on pickd</Link></li><Links items={["Ride with us"]} /></ul></div>
        <div>
          <h3>Get the app</h3>
          <a href="#" className="store-btn"><Icon name="apple" className="fill" /><span><small>Download on the</small><b>App Store</b></span></a>
          <a href="#" className="store-btn"><Icon name="play" className="fill" /><span><small>Get it on</small><b>Google Play</b></span></a>
          <div className="socials">
            <a href="#" aria-label="Instagram"><Icon name="ig" /></a><a href="#" aria-label="Facebook"><Icon name="fb" /></a>
            <a href="#" aria-label="X"><Icon name="x" /></a><a href="#" aria-label="YouTube"><Icon name="yt" /></a>
          </div>
        </div>
      </div>
      <div className="wrap footer-bottom">
        <span>© 2026 pickd. All rights reserved.</span>
        <nav aria-label="Legal"><a href="#">Privacy Policy</a><a href="#">Terms of Service</a><a href="#">Cookie Policy</a></nav>
      </div>
    </footer>
  );
}
