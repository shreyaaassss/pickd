"use client";
import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { useShop } from "./shop-provider";

const THEME = "pickd-theme", POS = "pickd-sahil-pos", GAP = 8;
const root = () => document.documentElement.classList;

function subscribe(onChange: () => void) {
  addEventListener("pickd:theme", onChange);
  return () => removeEventListener("pickd:theme", onChange);
}
/** The class on <html> is the truth: a small script in the page head sets it before first paint. */
export function useSahil() {
  const on = useSyncExternalStore(subscribe, () => root().contains("theme-sahil"), () => false);
  const set = useCallback((next: boolean) => {
    root().toggle("theme-sahil", next);
    try { localStorage.setItem(THEME, next ? "sahil" : "default"); } catch { /* not remembered */ }
    dispatchEvent(new Event("pickd:theme"));
  }, []);
  return [on, set] as const;
}

export function Logo({ base }: { base: "black" | "white" }) {
  const [sahil] = useSahil();
  // eslint-disable-next-line @next/next/no-img-element -- an SVG gains nothing from next/image
  return <img src={`/logo/pickd-logo-${sahil ? "pink" : base}.svg`} alt="pickd" />;
}

/** Palette toggle that can be dragged anywhere, or moved with the arrow keys. */
export function SahilButton() {
  const [on, set] = useSahil();
  const { showToast } = useShop();
  const ref = useRef<HTMLButtonElement>(null);
  const start = useRef<{ px: number; py: number; x: number; y: number; id: number } | null>(null);
  const dragged = useRef(false);

  const place = useCallback((x: number, y: number, save: boolean) => {
    const btn = ref.current; if (!btn) return;
    const clamp = (v: number, max: number) => Math.round(Math.max(GAP, Math.min(max, v)));
    x = clamp(x, innerWidth - btn.offsetWidth - GAP); y = clamp(y, innerHeight - btn.offsetHeight - GAP);
    Object.assign(btn.style, { left: `${x}px`, top: `${y}px`, right: "auto", bottom: "auto" });
    if (save) try { localStorage.setItem(POS, JSON.stringify({ x: x / innerWidth, y: y / innerHeight })); } catch { /* not remembered */ }
  }, []);

  useEffect(() => {
    const restore = () => {
      try {
        const p = JSON.parse(localStorage.getItem(POS) ?? "null");
        if (p) place(p.x * innerWidth, p.y * innerHeight, false);
      } catch { /* keep the default corner */ }
    };
    restore();
    addEventListener("resize", restore);
    return () => removeEventListener("resize", restore);
  }, [place]);

  const end = (e: React.PointerEvent) => {
    if (start.current?.id !== e.pointerId) return;
    if (dragged.current) {
      const r = ref.current!.getBoundingClientRect();
      place(r.left, r.top, true);
      ref.current!.classList.remove("dragging");
    }
    start.current = null;
  };

  return (
    <>
      <button
        ref={ref} className="sahil-toggle" aria-pressed={on} aria-describedby="sahilHint"
        onClick={() => {
          if (dragged.current) { dragged.current = false; return; } // the end of a drag isn't a tap
          set(!on); showToast(on ? "Original palette on" : "Sahil palette on");
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          const r = e.currentTarget.getBoundingClientRect();
          start.current = { px: e.clientX, py: e.clientY, x: r.left, y: r.top, id: e.pointerId };
          dragged.current = false;
          if (e.pointerType === "mouse") e.preventDefault(); // no native drag-and-drop
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const s = start.current;
          if (!s || s.id !== e.pointerId) return;
          const dx = e.clientX - s.px, dy = e.clientY - s.py;
          if (!dragged.current && Math.hypot(dx, dy) < 6) return;
          dragged.current = true;
          e.currentTarget.classList.add("dragging");
          place(s.x + dx, s.y + dy, false);
        }}
        onPointerUp={end}
        onPointerCancel={(e) => { end(e); dragged.current = false; }}
        onDragStart={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 64 : 16;
          const d = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<string, number[]>)[e.key];
          if (!d) return;
          e.preventDefault();
          const r = e.currentTarget.getBoundingClientRect();
          place(r.left + d[0], r.top + d[1], true);
        }}
      >Sahil</button>
      <span id="sahilHint" className="sr-only">Drag to move, or use the arrow keys</span>
    </>
  );
}
