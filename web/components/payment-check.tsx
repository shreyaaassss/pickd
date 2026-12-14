"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { checkPayment } from "@/app/actions";

/** On the order page while the payment is being confirmed: asks every few seconds, then shows the result. */
export function PaymentCheck({ orderId }: { orderId: string }) {
  const router = useRouter();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>, gone = false;
    const ask = async () => {
      const res = await checkPayment(orderId).catch(() => null);
      if (gone) return;
      if (res?.ok && !res.waiting) router.refresh();
      else timer = setTimeout(ask, 4000);
    };
    timer = setTimeout(ask, 500);
    return () => { gone = true; clearTimeout(timer); };
  }, [orderId, router]);
  return null;
}
