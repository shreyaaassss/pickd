"use client";
import { useEffect, useState } from "react";

export function Countdown({ placedAt, minutes }: { placedAt: string; minutes: number }) {
  const [text, setText] = useState(`${minutes}:00`);
  useEffect(() => {
    const end = Date.parse(placedAt) + minutes * 60_000;
    const tick = () => {
      const s = Math.max(0, Math.round((end - Date.now()) / 1000));
      setText(s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "Arriving now");
    };
    const first = setTimeout(tick, 0), timer = setInterval(tick, 1000);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, [placedAt, minutes]);
  return <p className="countdown" role="timer" aria-live="off">{text}</p>;
}
