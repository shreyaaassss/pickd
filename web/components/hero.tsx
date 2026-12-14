"use client";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import type { Tab } from "@/lib/types";
import { Icon } from "./icon";
import { TeeLink } from "./tee-link";

const DELAY = 5000;
const SLIDES: { panel: string; kicker: string; title: [string, string]; text: string; cta: string; tab: Tab; img: string; alt: string; focus: string }[] = [
  { panel: "#C6C3C4", kicker: "Celestial Store · in 60 min", title: ["Built on", "Fortitude"], text: "Acid-washed oversized tee with a tribal flame print, from the Celestial Store.", cta: "Shop the drop", tab: "all", img: "/img/hero-fortitude.jpg", alt: "Man in the acid-wash Fortitude tee with white tribal flame print", focus: "50% 22%" },
  { panel: "#B2B2B3", kicker: "New in black", title: ["Forged", "by Fate"], text: "Heavyweight black tee with a vertical statue print at the hem.", cta: "Shop black tees", tab: "black", img: "/img/hero-forged-by-fate.jpg", alt: "Woman in the black Forged by Fate tee with a vertical statue print", focus: "50% 30%" },
  { panel: "#C3B9B0", kicker: "The back-print edit", title: ["Goddess", "Athena"], text: "An engraved goddess across the back of an acid-washed tee, at your door before your plans start.", cta: "Shop back prints", tab: "back", img: "/img/hero-athena.jpg", alt: "Woman seen from behind in the acid-wash Athena tee with a tan goddess back print", focus: "50% 22%" },
];

export function Hero() {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false); // keyboard focus inside, or a finger on the slide
  const [drag, setDrag] = useState<number | null>(null);
  const track = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number; sideways: boolean | null } | null>(null);
  const swiped = useRef(false);
  const go = (i: number) => setIndex((i + SLIDES.length) % SLIDES.length);

  // Restarts after every slide change, so a tap on a dot always gets the full five seconds
  useEffect(() => {
    if (paused || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => { if (!document.hidden) setIndex((i) => (i + 1) % SLIDES.length); }, DELAY);
    return () => clearInterval(t);
  }, [index, paused]);

  const end = () => {
    if (!start.current) return;
    const moved = drag ?? 0;
    swiped.current = Math.abs(moved) > 8;
    if (Math.abs(moved) > track.current!.clientWidth * 0.15) go(index + (moved < 0 ? 1 : -1));
    start.current = null; setDrag(null); setPaused(false);
  };

  return (
    <section className="hero" aria-roledescription="carousel" aria-label="Featured collections"
      onFocus={(e) => { if (e.target.matches(":focus-visible")) setPaused(true); }}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setPaused(false); }}
      onKeyDown={(e) => { if (e.key === "ArrowLeft") go(index - 1); if (e.key === "ArrowRight") go(index + 1); }}>
      <div className="hero-viewport">
        <div ref={track} className={`hero-track${drag === null ? "" : " dragging"}`} style={{ transform: `translateX(calc(${-index * 100}% + ${drag ?? 0}px))` }}
          onPointerDown={(e) => {
            if (e.pointerType === "mouse" && e.button !== 0) return;
            swiped.current = false; start.current = { x: e.clientX, y: e.clientY, sideways: null }; setPaused(true);
          }}
          onPointerMove={(e) => {
            const s = start.current; if (!s) return;
            const dx = e.clientX - s.x, dy = e.clientY - s.y;
            if (s.sideways === null && Math.max(Math.abs(dx), Math.abs(dy)) > 8) s.sideways = Math.abs(dx) > Math.abs(dy);
            if (s.sideways) setDrag(dx);
          }}
          onPointerUp={end} onPointerCancel={end} onPointerLeave={end} onDragStart={(e) => e.preventDefault()}
          onClickCapture={(e) => { if (swiped.current) { e.preventDefault(); e.stopPropagation(); swiped.current = false; } }}>
          {SLIDES.map((s, i) => {
            const Title = i ? "h2" : "h1";
            return (
              <div key={s.img} className="slide" role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${SLIDES.length}`} aria-hidden={i !== index} inert={i !== index} style={{ "--panel": s.panel } as React.CSSProperties}>
                <div className="slide-copy">
                  <span className="kicker"><Icon name="bolt" />{s.kicker}</span>
                  <Title className="display">{s.title[0]} <b>{s.title[1]}</b></Title>
                  <p>{s.text}</p>
                  <TeeLink tab={s.tab} className="btn">{s.cta} <Icon name="arrow" /></TeeLink>
                </div>
                <div className="slide-media"><Image src={s.img} alt={s.alt} width={1800} height={1350} sizes="(max-width: 860px) 100vw, 60vw" loading={i ? "lazy" : "eager"} fetchPriority={i ? undefined : "high"} style={{ objectPosition: s.focus }} /></div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="hero-controls">
        <div className="dots" role="group" aria-label="Choose slide">
          {SLIDES.map((s, i) => <button key={s.img} className={i === index ? "on" : undefined} aria-label={`Slide ${i + 1}`} aria-current={i === index || undefined} onClick={() => go(i)} />)}
        </div>
        <div className="hero-arrows">
          <button className="icon-btn" aria-label="Previous slide" onClick={() => go(index - 1)}><Icon name="chev-left" /></button>
          <button className="icon-btn" aria-label="Next slide" onClick={() => go(index + 1)}><Icon name="chev-right" /></button>
        </div>
      </div>
    </section>
  );
}
