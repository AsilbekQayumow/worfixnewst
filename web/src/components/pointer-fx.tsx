"use client";
import { useEffect } from "react";
import { blow } from "@/lib/wind";

const CARDS = ".mcard, .lp-cause, .lp-tile, .bento > *, .rank-me, .shop-card, .daily7-card, .flagx-card, .profile5-head";
const PULL = ".lp .btn-lg, .site-head .btn-primary, .auth16 .sso, .hm .btn";
const PIXELS = ["#ffd84d", "#9bd5ff", "#ffa995", "#bdf078", "#cfc0ff", "#0b8446"];

/**
 * What the mouse does (never on touch, never with "reduce motion"): colour cards lean toward it and catch a light, big buttons are
 * pulled a little, the landing's sky and town shift in depth, moving over a flag stirs the wind, and a press on a main button throws
 * a few flag pixels. One listener for the whole app; it only writes styles on the one element under the pointer.
 */
export function PointerFx() {
  useEffect(() => {
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let card: HTMLElement | null = null, btn: HTMLElement | null = null, raf = 0, ev: PointerEvent | null = null, px = 0, py = 0;
    const rest = (el: HTMLElement | null) => { if (!el) return; el.style.transform = ""; el.style.translate = ""; delete el.dataset.lit; const o = el.querySelector<HTMLElement>(".o3"); if (o) o.style.translate = ""; };
    const frame = () => {
      raf = 0;
      const e = ev; if (!e) return;
      const at = e.target instanceof Element ? e.target : null;
      const c = at?.closest<HTMLElement>(CARDS) ?? null;
      if (c !== card) { rest(card); card = c; }
      if (c) {
        const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
        const k = Math.min(1, 380 / r.width) * 9; // wide cards lean less
        c.style.transform = `perspective(900px) rotateX(${(-y * k).toFixed(2)}deg) rotateY(${(x * k).toFixed(2)}deg)`;
        c.style.setProperty("--lx", `${((x + 0.5) * 100).toFixed(1)}%`); c.style.setProperty("--ly", `${((y + 0.5) * 100).toFixed(1)}%`);
        c.dataset.lit = "";
        const o = c.querySelector<HTMLElement>(".o3"); if (o) o.style.translate = `${(x * 16).toFixed(1)}px ${(y * 12).toFixed(1)}px`;
      }
      const b = at?.closest<HTMLElement>(PULL) ?? null;
      if (b !== btn) { if (btn) btn.style.translate = ""; btn = b; }
      if (b) { const r = b.getBoundingClientRect(); const x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2; b.style.translate = `${(x * 0.14).toFixed(1)}px ${(y * 0.22).toFixed(1)}px`; }
      const hero = at?.closest<HTMLElement>(".lp-hero");
      if (hero) {
        const x = e.clientX / window.innerWidth - 0.5, y = e.clientY / window.innerHeight - 0.5;
        const m = hero.querySelector<HTMLElement>(".scene"), s = hero.querySelector<HTMLElement>(".lp-clouds");
        if (m) m.style.translate = `${(-x * 22).toFixed(1)}px ${(-y * 12).toFixed(1)}px`;
        if (s) s.style.translate = `${(x * 34).toFixed(1)}px ${(y * 14).toFixed(1)}px`;
      }
      const v = Math.hypot(e.clientX - px, e.clientY - py); px = e.clientX; py = e.clientY;
      if (v > 6 && at?.closest(".lp-hero, .lp-flags, .auth16-grid, .hm, .wflag, .flagx-top")) blow(Math.min(0.16, v / 420));
    };
    const move = (e: PointerEvent) => { ev = e; if (!raf) raf = requestAnimationFrame(frame); };
    const leave = () => { rest(card); card = null; if (btn) btn.style.translate = ""; btn = null; };
    const click = (e: MouseEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest(".btn-primary, .lp-cause, .chip") || !e.clientX) return;
      for (let i = 0; i < 12; i++) {
        const p = document.createElement("i"); p.className = "px"; p.style.cssText = `left:${e.clientX}px;top:${e.clientY}px;background:${PIXELS[i % PIXELS.length]}`;
        document.body.appendChild(p);
        const a = (i / 12) * Math.PI * 2 + Math.random() * 0.5, d = 34 + Math.random() * 46;
        p.animate([{ transform: "translate(-50%,-50%) scale(1)", opacity: 1 }, { transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d + 22}px) rotate(${Math.random() * 220 - 110}deg) scale(.4)`, opacity: 0 }], { duration: 520 + Math.random() * 200, easing: "cubic-bezier(.23,1,.32,1)" }).onfinish = () => p.remove();
      }
    };
    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    window.addEventListener("click", click);
    return () => { cancelAnimationFrame(raf); leave(); window.removeEventListener("pointermove", move); document.documentElement.removeEventListener("pointerleave", leave); window.removeEventListener("click", click); };
  }, []);
  return null;
}
