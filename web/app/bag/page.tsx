import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Bag" };

// Placeholder: the real bag and checkout are the next step of Phase 0
export default function BagPage() {
  return (
    <main id="main" className="wrap">
      <div className="empty"><h1 className="page-title">Bag</h1><p>The bag and checkout are being moved to the new pickd. Anything you added is saved in this browser.</p><div className="btns"><Link className="btn" href="/">Continue shopping</Link></div></div>
    </main>
  );
}
