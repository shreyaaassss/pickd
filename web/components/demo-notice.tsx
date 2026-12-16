/** Shown on every page while pickd is a portfolio demo. Remove it from app/layout.tsx at launch. */
export function DemoNotice() {
  return (
    <aside className="demo-notice" aria-label="Demo notice">
      <b>Demo store.</b> pickd is a portfolio project, not a real shop. Payments run in Razorpay test mode, so no money is taken and nothing is delivered.
    </aside>
  );
}
