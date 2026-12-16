"use client";
import { useEffect } from "react";

/**
 * v19: a soft lime spotlight that follows the mouse across cards (desktop only).
 * Sets --mx / --my on the hovered card; the glow itself is drawn in theme-aurora.css.
 * Off on touch screens, with reduced motion, and in lite mode.
 */
const TARGETS = "a.card, a.mcard, .cause5, .stat5, .step5, .auth16-card, .hello5";

export function AuroraPointer() {
  useEffect(() => {
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    let last: { el: HTMLElement; x: number; y: number } | null = null;
    const onMove = (e: PointerEvent) => {
      if (document.documentElement.hasAttribute("data-lite")) return;
      const el = (e.target as Element | null)?.closest?.(TARGETS) as HTMLElement | null;
      if (!el) return;
      last = { el, x: e.clientX, y: e.clientY };
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (!last) return;
        const r = last.el.getBoundingClientRect();
        last.el.style.setProperty("--mx", `${Math.round(last.x - r.left)}px`);
        last.el.style.setProperty("--my", `${Math.round(last.y - r.top)}px`);
      });
    };
    document.addEventListener("pointermove", onMove, { passive: true });
    return () => { document.removeEventListener("pointermove", onMove); if (frame) cancelAnimationFrame(frame); };
  }, []);
  return null;
}
