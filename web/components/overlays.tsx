"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { HUB, etaFor } from "@/lib/shop";
import { BagSheet } from "./bag-sheet";
import { HelpChat } from "./help-chat";
import { Icon } from "./icon";
import { Modal } from "./modal";
import { PinCheck } from "./pin-check";
import { useShop } from "./shop-provider";

/** Hidden during checkout, where leaving for the bag makes no sense. */
function ViewBag({ shown }: { shown: boolean }) {
  if (/^\/(checkout|orders)/.test(usePathname())) return null;
  return <Link href="/bag" tabIndex={shown ? 0 : -1}>View bag</Link>;
}

/** Everything that floats above the page. */
export function Overlays() {
  const { toast, areas, locationOpen, setLocationOpen } = useShop();
  return (
    <>
      <BagSheet />
      <Suspense><HelpChat /></Suspense>
      {locationOpen && (
        <Modal title="Delivery pincode" onClose={() => setLocationOpen(false)}>
          <PinCheck action="Apply" success={(a) => `Delivering to ${a.name}, ${a.pin} in about ${etaFor(20, a)} minutes.`} />
          <p>pickd delivers within {HUB.radiusKm} km of {HUB.name}, Pune ({HUB.pin}): {areas.length} pincodes across Pune and Pimpri-Chinchwad.</p>
        </Modal>
      )}
      <div className={`toast${toast.show ? " show" : ""}`} role="status" aria-live="polite">
        <Icon name="check" /><span>{toast.text}</span><Suspense><ViewBag shown={toast.show} /></Suspense>
      </div>
    </>
  );
}
