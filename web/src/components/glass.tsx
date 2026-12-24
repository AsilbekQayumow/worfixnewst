"use client";
import { useEffect, useRef, type HTMLAttributes, type ReactNode } from "react";

/**
 * A row (or column) of links with one liquid-glass lens that slides to the current one. With a mouse the lens follows the pointer and
 * returns when it leaves. `active` finds the current item; `k` changes when the current item may have changed.
 */
export function GlassRow({ as: Tag = "nav", active, k, follow, children, ...rest }: { as?: "nav" | "div"; active: string; k: string; follow?: boolean; children: ReactNode } & HTMLAttributes<HTMLElement>) {
  const ref = useRef<HTMLElement>(null);
  const lens = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current, l = lens.current;
    if (!el || !l) return;
    let shown = false;
    const put = (to: HTMLElement | null, jump = false) => {
      if (!to || !to.offsetWidth) { l.style.opacity = "0"; shown = false; return; }
      if (jump || !shown) l.style.transition = "none";
      l.style.width = `${to.offsetWidth}px`; l.style.height = `${to.offsetHeight}px`;
      l.style.translate = `${to.offsetLeft}px ${to.offsetTop}px`;
      l.style.opacity = "1";
      if (jump || !shown) { void l.offsetWidth; l.style.transition = ""; }
      shown = true;
    };
    const current = () => el.querySelector<HTMLElement>(active);
    put(current());
    const ro = new ResizeObserver(() => put(current(), true)); ro.observe(el);
    const fine = follow && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const over = (e: PointerEvent) => { const a = (e.target as HTMLElement).closest<HTMLElement>("a,button"); if (a && a.offsetParent === el) { put(a); el.dataset.over = ""; } };
    const out = () => { delete el.dataset.over; put(current()); };
    if (fine) { el.addEventListener("pointerover", over); el.addEventListener("pointerleave", out); }
    return () => { ro.disconnect(); el.removeEventListener("pointerover", over); el.removeEventListener("pointerleave", out); };
  }, [active, k, follow]);
  return <Tag ref={ref as never} {...rest}><span ref={lens} className="lens" aria-hidden />{children}</Tag>;
}

/** The bend at the edge of the glass (only Chromium can use an SVG filter behind an element; other browsers show plain frosted glass). */
export function LiquidFilter() {
  useEffect(() => {
    const b = (navigator as Navigator & { userAgentData?: { brands?: { brand: string }[] } }).userAgentData?.brands;
    if (b?.some((x) => x.brand === "Chromium") && window.matchMedia("(pointer: fine)").matches) document.documentElement.dataset.liquid = "";
  }, []);
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden focusable="false">
      <filter id="liquid" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.008 0.03" numOctaves="2" seed="7" result="n" />
        <feGaussianBlur in="n" stdDeviation="3" result="s" />
        <feDisplacementMap in="SourceGraphic" in2="s" scale="46" xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
  );
}
