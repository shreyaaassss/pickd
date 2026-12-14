"use client";
import Link from "next/link";
import { HUB, etaFor } from "@/lib/shop";
import { BagSheet } from "./bag-sheet";
import { Icon } from "./icon";
import { Modal } from "./modal";
import { PinCheck } from "./pin-check";
import { SahilButton } from "./sahil";
import { useShop } from "./shop-provider";

/** Everything that floats above the page. */
export function Overlays() {
  const { toast, areas, locationOpen, setLocationOpen } = useShop();
  return (
    <>
      <SahilButton />
      <BagSheet />
      {locationOpen && (
        <Modal title="Delivery pincode" onClose={() => setLocationOpen(false)}>
          <PinCheck action="Apply" success={(a) => `Delivering to ${a.name}, ${a.pin} in about ${etaFor(20, a)} minutes.`} />
          <p>pickd delivers within {HUB.radiusKm} km of {HUB.name}, Pune ({HUB.pin}): {areas.length} pincodes across Pune and Pimpri-Chinchwad.</p>
        </Modal>
      )}
      <div className={`toast${toast.show ? " show" : ""}`} role="status" aria-live="polite">
        <Icon name="check" /><span>{toast.text}</span><Link href="/bag" tabIndex={toast.show ? 0 : -1}>View bag</Link>
      </div>
    </>
  );
}
