import Link from "next/link";

export default function NotFound() {
  return (
    <main id="main" className="wrap">
      <div className="empty"><h1 className="page-title">Page not found</h1><p>This style may have sold out or the link is wrong.</p><div className="btns"><Link className="btn" href="/">Start shopping</Link></div></div>
    </main>
  );
}
