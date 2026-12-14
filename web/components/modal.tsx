"use client";
import { useEffect, useRef } from "react";
import { Icon } from "./icon";

type Props = { title: string; onClose: () => void; children: React.ReactNode };

/** Rendered only while open. The browser's <dialog> handles focus, Escape and the backdrop. */
export function Modal({ title, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!, opener = document.activeElement as HTMLElement | null;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("input")?.focus();
    return () => { dialog.close(); opener?.focus?.({ preventScroll: true }); };
  }, []);
  return (
    <dialog ref={ref} className="modal" aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="modal-head"><h2>{title}</h2><button className="icon-btn" aria-label={`Close ${title.toLowerCase()}`} onClick={onClose}><Icon name="close" /></button></div>
      <div className="modal-body">{children}</div>
    </dialog>
  );
}
