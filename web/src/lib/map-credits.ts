/**
 * v12: MapLibre unfolds the map credits on load and again on every resize of a narrow map, where they cover the
 * bottom of the map. They stay folded behind the ⓘ button until the person opens them.
 */
export function foldCredits(root: HTMLElement | null) {
  const el = root?.querySelector<HTMLElement>(".maplibregl-ctrl-attrib");
  if (!el) return;
  let open = false;
  el.addEventListener("click", () => { open = el.classList.contains("maplibregl-compact-show"); });
  const fold = () => { if (!open && el.classList.contains("maplibregl-compact-show")) el.classList.remove("maplibregl-compact-show"); };
  new MutationObserver(fold).observe(el, { attributes: true, attributeFilter: ["class"] });
  fold();
}
