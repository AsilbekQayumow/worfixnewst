/**
 * v12: a row that scrolls sideways (tabs, sub-menus, chip rows) fades out at the edge where more is hidden,
 * so it is clear that it scrolls. One listener for the whole app; rows are found by class.
 */
const SEL = ".tabs, .seg, .subnav, .chip-scroll, .pf-presets, .results-strip";

function mark(el: HTMLElement) {
  const max = el.scrollWidth - el.clientWidth;
  if (max <= 2) { if (el.dataset.fade) delete el.dataset.fade; return; }
  const l = el.scrollLeft > 2, r = el.scrollLeft < max - 2;
  const v = l && r ? "both" : l ? "l" : r ? "r" : "";
  if ((el.dataset.fade ?? "") !== v) { if (v) el.dataset.fade = v; else delete el.dataset.fade; }
}

export function initScrollFades(): () => void {
  let raf = 0;
  const all = () => { raf = 0; document.querySelectorAll<HTMLElement>(SEL).forEach(mark); };
  const soon = () => { if (!raf) raf = requestAnimationFrame(all); };
  const onScroll = (e: Event) => { const t = e.target; if (t instanceof HTMLElement && t.matches(SEL)) mark(t); };
  document.addEventListener("scroll", onScroll, true);
  window.addEventListener("resize", soon);
  const mo = new MutationObserver(soon);
  mo.observe(document.body, { childList: true, subtree: true });
  soon();
  return () => { document.removeEventListener("scroll", onScroll, true); window.removeEventListener("resize", soon); mo.disconnect(); cancelAnimationFrame(raf); };
}
