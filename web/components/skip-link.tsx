"use client";

/** Next.js keeps earlier pages hidden in the document, so "#main" alone could point at one of those. */
export function SkipLink() {
  const go = (e: React.MouseEvent) => {
    const main = [...document.querySelectorAll<HTMLElement>("main")].find((m) => m.offsetParent);
    if (!main) return;
    e.preventDefault();
    main.tabIndex = -1;
    main.focus();
    main.scrollIntoView();
  };
  return <a className="skip" href="#main" onClick={go}>Skip to content</a>;
}
