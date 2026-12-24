"use client";
import { tintBase } from "@/lib/map-tint";
import "maplibre-gl/dist/maplibre-gl.css";
import { quietMissingIcons } from "@/lib/geo/map-icons";
import type { GeoJSONSource, Map as MlMap, Marker as MlMarker, StyleSpecification } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import type { Shape } from "@/lib/domain/territory";
import type { Category, GeoPoint } from "@/lib/domain/types";
import { useI18n } from "@/lib/i18n";
import { renderToStaticMarkup } from "react-dom/server";
import { shade } from "@/lib/map-colors";
import { isLite } from "@/lib/perf";
import { foldCredits } from "@/lib/map-credits";
import { CATEGORY_ICON, Icon, type IconName } from "./icons";
import { ChestArt } from "./game";
import { SleighArt } from "./winter/sleigh";
import { FLAG_ICON } from "@/lib/game/season";
import { bboxOf, centerOf, insideOf, subtractShape } from "@/lib/domain/territory";
import { isPixelFlag, pixelFlagSvg, readFlag } from "@/lib/game/pixel-flag";
import { savedHero, type HeroId } from "@/lib/season/winter";
import type { HeroLayer } from "./winter/hero-layer";

export interface MapArea {
  id: string; shape: Shape; relation: "mine" | "group" | "other"; color: string; name: string; pattern?: string | null; flag?: string | null; pixel?: string | null;
  /** v10: the group's flag (a pennant under the person's own, or the flag itself), the border tier, a flag knocked down */
  groupFlag?: string | null; tier?: "gold" | "silver" | "bronze" | null; fallen?: { byName: string } | null;
}
/** v10: anything else pinned on the map as HTML (planted flags, forts, mahalla flags, friends walking, revenge spots). */
export interface MapOverlay { id: string; point: GeoPoint; html: string; className: string; anchor?: "bottom" | "center"; title?: string; onClick?: () => void }
/** One pixel flag on a pole, as HTML. */
export function flagPoleHtml(data: string, cell = 2, pennant?: string | null) {
  const p = pennant && isPixelFlag(readFlag(pennant) ?? "") ? `<span class="tm-pflag-pennant">${pixelFlagSvg(pennant, 1)}</span>` : "";
  return `<span class="tm-pflag-cloth">${pixelFlagSvg(data, cell)}</span>${p}<span class="tm-pflag-pole"></span>`;
}
/** v7: chests and events on the map. */
export interface MapSpawn { id: string; kind: string; at: GeoPoint; opened: boolean; event?: boolean }
export interface MapMission { id: string; title: string; category: Category; coordinates: GeoPoint; inMyArea: boolean; firstLook: boolean; joined: boolean }

const STYLE = { light: "https://tiles.openfreemap.org/styles/liberty", dark: "https://tiles.openfreemap.org/styles/dark" };
const RASTER: StyleSpecification = {
  version: 8,
  sources: { osm: { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, maxzoom: 19, attribution: "© OpenStreetMap" } },
  layers: [{ id: "osm", type: "raster", source: "osm", paint: { "raster-saturation": -0.6 } }],
};
const themeNow = () => (typeof document !== "undefined" && document.documentElement.dataset.theme === "dark" ? "dark" : "light");
/** v8: the map follows the theme only (a light theme keeps a light map, also in the evening). */
export const isNight = (d = new Date()) => d.getHours() >= 19 || d.getHours() < 6;
const styleNow = () => themeNow();
const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const winterOn = () => typeof document !== "undefined" && document.documentElement.dataset.season === "winter";
/** v8: gifts already dropped today (this browser session), so they are not hidden again on the next visit. */
const FLOWN_KEY = () => `worfix.sleigh.${new Date(Date.now() + 18e6).toISOString().slice(0, 10)}`;
const flownToday = () => { try { return localStorage.getItem(FLOWN_KEY()) === "1"; } catch { return true; } };
const markFlown = () => { try { localStorage.setItem(FLOWN_KEY(), "1"); } catch { /* private mode */ } };
/** Below this zoom chests/gifts are hidden. */
const MIN_GIFT_ZOOM = 14.5;
const css = (name: string, fallback: string) => (typeof document === "undefined" ? fallback : getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback);

const fc = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });
const areaFeature = (a: MapArea): GeoJSON.Feature => ({
  type: "Feature", id: a.id, properties: { id: a.id, relation: a.relation, name: a.name, color: a.color, line: shade(a.color), pattern: a.pattern ?? "", tier: a.tier ?? "" },
  geometry: { type: "MultiPolygon", coordinates: a.shape },
});

/**
 * Where two areas overlap the colours used to mix into mud. Each patch of ground is drawn once, in its owner's colour:
 * the player's own area wins, then the group's, then the others'; between equals the one listed later is on top.
 */
const RANK = { other: 0, group: 1, mine: 2 } as const;
function exclusive(areas: MapArea[]): MapArea[] {
  const boxes = areas.map((a) => (a.shape.length ? bboxOf(a.shape) : null));
  return areas.map((a, i) => {
    let shape = a.shape;
    if (!boxes[i]) return a;
    for (let j = 0; j < areas.length && shape.length; j++) {
      if (j === i || !boxes[j]) continue;
      const above = RANK[areas[j].relation] > RANK[a.relation] || (RANK[areas[j].relation] === RANK[a.relation] && j > i);
      if (!above) continue;
      const [w1, s1, e1, n1] = boxes[i]!, [w2, s2, e2, n2] = boxes[j]!;
      if (w1 > e2 || w2 > e1 || s1 > n2 || s2 > n1) continue;
      try { shape = subtractShape(shape, areas[j].shape) ?? []; } catch { /* keep what is left */ }
    }
    return shape === a.shape ? a : { ...a, shape };
  });
}

/** The tapped area, alone and glowing, above everything else on the map. */
function applySelection(m: MlMap, areas: MapArea[], selRef: { current: string | null }, timer: { current: ReturnType<typeof setInterval> | null }) {
  const src = m.getSource("area-sel") as GeoJSONSource | undefined;
  if (!src) return;
  if (timer.current) { clearInterval(timer.current); timer.current = null; }
  const a = selRef.current ? areas.find((x) => x.id === selRef.current) : undefined;
  src.setData(fc(a ? [areaFeature(a)] : []));
  if (!a || typeof window === "undefined" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  let t = 0;
  timer.current = setInterval(() => {
    t += 0.18;
    const k = 0.5 + 0.5 * Math.sin(t);
    if (!m.getLayer("sel-glow")) return;
    m.setPaintProperty("sel-glow", "line-opacity", 0.45 + 0.4 * k);
    m.setPaintProperty("sel-glow", "line-width", 18 + 10 * k);
    m.setPaintProperty("sel-fill", "fill-opacity", 0.4 + 0.2 * k);
  }, 60);
}

const svgCache = new Map<Category, string>();
const iconSvg = (c: Category) => {
  if (!svgCache.has(c)) svgCache.set(c, renderToStaticMarkup(<Icon name={CATEGORY_ICON[c]} size={15} strokeWidth={1.8} />));
  return svgCache.get(c)!;
};

function missionEl(m: MapMission) {
  const el = document.createElement("button");
  el.type = "button";
  el.className = `tm-pin cat-${m.category}${m.inMyArea ? " is-mine" : ""}${m.firstLook ? " is-first" : ""}${m.joined ? " is-joined" : ""}`;
  el.setAttribute("aria-label", m.title);
  el.innerHTML = `<span class="tm-pin-dot">${iconSvg(m.category)}</span>`;
  return el;
}

/**
 * The game map: this month's areas, the missions on it, where I am and — while capturing — the loop being walked.
 * `flash` briefly fills a newly taken area. Liberty/dark vector tiles, raster OpenStreetMap as a fallback.
 */
/* ───────────── v12: pin sizes and overlaps ───────────── */
type MarkKind = "flag" | "fallen" | "mflag" | "planted" | "mission" | "fort" | "revenge" | "walker" | "done" | "hot" | "other";
interface Mark { s?: number; dx?: number; outer: HTMLElement; scaler: HTMLElement; inner: HTMLElement; point: GeoPoint; kind: MarkKind; anchor: "bottom" | "center"; mine?: boolean; box?: number[]; w: number; h: number }
function overlayKind(cls: string): MarkKind {
  if (cls.includes("tm-mflag")) return "mflag";
  if (cls.includes("is-planted")) return "planted";
  if (cls.includes("tm-pflag")) return "mission";
  if (cls.includes("tm-fort")) return "fort";
  if (cls.includes("tm-revenge")) return "revenge";
  if (cls.includes("tm-walker")) return "walker";
  return "other";
}
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/**
 * Sizes every pin for the current zoom, then hides the ones that would sit on top of a more important pin.
 * An area's flag scales with the area's size on screen (never wider than the area), and disappears when the area
 * is only a few pixels across — unless it is mine. The player's own marker always stays clear.
 */
export function layoutMarks(m: MlMap | null, marks: Map<string, Mark>, me: GeoPoint | null) {
  if (!m) return;
  const z = m.getZoom();
  const cw = m.getContainer().clientWidth, ch = m.getContainer().clientHeight;
  // mission pins and the clusters are MapLibre's own markers: they shrink through classes on the map box
  m.getContainer().classList.toggle("tm-zmid", z < 15);
  m.getContainer().classList.toggle("tm-zfar", z < 13);
  type Box = { r: [number, number, number, number]; prio: number; mark: Mark | null };
  const boxes: Box[] = [];
  // v12: flags that step aside are counted, not lost — they gather into a "+N" badge you can tap to zoom in
  const hidden: { x: number; y: number }[] = [];
  const isFlag = (k: Mark) => (k.kind === "flag" || k.kind === "fallen") && !k.mine;
  for (const k of marks.values()) {
    let s = 1, show = true, prio = 20;
    switch (k.kind) {
      case "flag": case "fallen": {
        let px = 120;
        if (k.box?.length === 4) {
          const a = m.project([k.box[0], k.box[1]]), b = m.project([k.box[2], k.box[3]]);
          px = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
        }
        s = clamp(px / 150, k.mine ? 0.28 : 0.3, 1);
        show = k.mine || px >= (k.kind === "fallen" ? 44 : 28);
        prio = (k.mine ? 80 : k.kind === "fallen" ? 40 : 50) + Math.min(9, px / 40);
        break;
      }
      case "mflag": s = z >= 15.5 ? 0.85 : z >= 13.5 ? 0.7 : 0.55; prio = 60; break;
      case "planted": show = z >= 13; s = z >= 15 ? 1 : 0.7; prio = 45; break;
      case "mission": show = z >= 14; s = z >= 15.5 ? 1 : 0.75; prio = 30; break;
      case "fort": show = z >= 14; s = z >= 15.5 ? 1 : 0.8; prio = 65; break;
      case "revenge": s = z >= 14 ? 1 : 0.75; prio = 85; break;
      case "walker": s = z >= 14 ? 1 : 0.8; prio = 90; break;
      case "done": show = z >= 13; s = z >= 15 ? 1 : 0.8; prio = 35; break;
      case "hot": s = z >= 15 ? 1 : z >= 13 ? 0.75 : 0.55; prio = 0; break;
      default: s = z >= 14 ? 1 : 0.75;
    }
    // never larger than the zoom allows either (a city-wide view gets small pins whatever the area)
    s = Math.min(s, clamp((z - 10) / 7, 0.22, 1));
    k.s = Math.round(s * 100) / 100;
    k.dx = 0;
    k.scaler.style.transform = `scale(${k.s})`;
    // the busiest spot's long label only reads when zoomed in; its glow never hides anything
    if (k.kind === "hot") { k.outer.dataset.lite = z < 14.5 ? "1" : ""; k.outer.style.visibility = ""; continue; }
    if (!show) {
      k.outer.style.visibility = "hidden";
      if (isFlag(k)) { const q = m.project([k.point.lng, k.point.lat]); if (q.x > -20 && q.x < cw + 20 && q.y > -20 && q.y < ch + 20) hidden.push({ x: q.x, y: q.y }); }
      continue;
    }
    if (!k.w) { k.w = k.inner.offsetWidth; k.h = k.inner.offsetHeight; }
    const p = m.project([k.point.lng, k.point.lat]);
    const w = k.w * s * 0.85, h = k.h * s * 0.85;
    const r: [number, number, number, number] = k.anchor === "center" ? [p.x - w / 2, p.y - h / 2, p.x + w / 2, p.y + h / 2] : [p.x - w / 2, p.y - h, p.x + w / 2, p.y];
    // off screen: nothing to collide with
    if (r[2] < -40 || r[0] > cw + 40 || r[3] < -40 || r[1] > ch + 40) { k.outer.style.visibility = ""; continue; }
    boxes.push({ r, prio, mark: k });
  }
  if (me) {
    const p = m.project([me.lng, me.lat]);
    boxes.push({ r: [p.x - 20, p.y - 40, p.x + 20, p.y + 8], prio: 88, mark: null });
  }
  boxes.sort((a, b) => b.prio - a.prio);
  const kept: Box["r"][] = [];
  const meBox = boxes.find((b) => !b.mark)?.r ?? null;
  const meets = (r: Box["r"], q: Box["r"]) => Math.min(r[2], q[2]) > Math.max(r[0], q[0]) && Math.min(r[3], q[3]) > Math.max(r[1], q[1]);
  for (const b of boxes) {
    // my own flag never stands on the player: it steps aside, just right of them
    if (meBox && b.mark && b.mark.kind === "flag" && b.mark.mine && meets(b.r, meBox)) {
      const dx = Math.round(meBox[2] - b.r[0] + 4);
      b.r = [b.r[0] + dx, b.r[1], b.r[2] + dx, b.r[3]];
      b.mark.dx = dx;
      b.mark.scaler.style.transform = `translateX(${dx}px) scale(${b.mark.s ?? 1})`;
    }
    const [x1, y1, x2, y2] = b.r;
    const area = Math.max(1, (x2 - x1) * (y2 - y1));
    const hit = kept.some(([a1, b1, a2, b2]) => {
      const ox = Math.min(x2, a2) - Math.max(x1, a1), oy = Math.min(y2, b2) - Math.max(y1, b1);
      return ox > 0 && oy > 0 && (ox * oy) / Math.min(area, Math.max(1, (a2 - a1) * (b2 - b1))) > 0.2;
    });
    if (b.mark) b.mark.outer.style.visibility = hit ? "hidden" : "";
    if (b.mark && hit && isFlag(b.mark)) hidden.push({ x: (b.r[0] + b.r[2]) / 2, y: b.r[3] });
    if (!hit) kept.push(b.r);
  }
  drawFlagClusters(m, hidden);
}

/** v12: "+N" badges for flags hidden at this zoom — one per ~64 px of screen; a tap zooms in on them. */
function drawFlagClusters(m: MlMap, pts: { x: number; y: number }[]) {
  const box = m.getContainer();
  let layer = box.querySelector<HTMLElement>(":scope > .tm-fcl-layer");
  if (!layer) { layer = document.createElement("div"); layer.className = "tm-fcl-layer"; box.appendChild(layer); }
  const groups: { x: number; y: number; n: number }[] = [];
  for (const p of pts) {
    const g = groups.find((q) => Math.abs(q.x / q.n - p.x) < 64 && Math.abs(q.y / q.n - p.y) < 64);
    if (g) { g.x += p.x; g.y += p.y; g.n += 1; } else groups.push({ x: p.x, y: p.y, n: 1 });
  }
  const els = [...layer.children] as HTMLButtonElement[];
  groups.forEach((g, i) => {
    let el = els[i];
    if (!el) {
      el = document.createElement("button");
      el.type = "button";
      el.className = "tm-fcl";
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        const x = Number(el.dataset.x), y = Number(el.dataset.y);
        m.easeTo({ center: m.unproject([x, y]), zoom: Math.min(17, m.getZoom() + 2.5) });
      });
      layer!.appendChild(el);
    }
    const x = g.x / g.n, y = g.y / g.n;
    el.dataset.x = String(x); el.dataset.y = String(y);
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
    el.innerHTML = `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4m0 0h11l-2 4 2 4H5"/></svg><b>+${g.n}</b>`;
    el.setAttribute("aria-label", `+${g.n}`);
    el.hidden = false;
  });
  for (let i = groups.length; i < els.length; i++) els[i].hidden = true;
}

export function TerritoryMap({ areas, missions, me, trace, flash, taken, hot, done, onDone, spawns, onSpawn, focus, onMission, selected, myColor, height = "100%", borders, overlays, plan, onTap }: {
  /** v10: front lines with neighbours (red), extra pins, the loop being planned, and taps on the map (for planning) */
  borders?: number[][][] | null;
  overlays?: MapOverlay[];
  plan?: GeoPoint[] | null;
  onTap?: ((p: GeoPoint) => void) | null;
  areas: MapArea[];
  missions: MapMission[];
  me: (GeoPoint & { accuracy?: number | null }) | null;
  trace: GeoPoint[];
  flash: Shape | null;
  /** Parts of other people's areas a new loop just took: they flare in their owner's colour and give way. */
  taken?: { shape: Shape; color: string }[] | null;
  /** v4: places where verified work was done (a check pin; tapping shows the before/after photos). */
  done?: { id: string; point: GeoPoint }[];
  onDone?: (id: string) => void;
  /** This week's busiest spot: a slow pulse with a label. */
  hot?: { point: GeoPoint; label: string } | null;
  /** v7: chests and events; tapping one calls onSpawn */
  spawns?: MapSpawn[];
  onSpawn?: (id: string) => void;
  focus: { point: GeoPoint; zoom?: number; key: string } | null;
  onMission: (id: string) => void;
  selected: string | null;
  /** The player's own colour: the loop being walked and a newly taken area. */
  myColor?: string;
  height?: string | number;
}) {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const lib = useRef<typeof import("maplibre-gl") | null>(null);
  const pins = useRef<Map<string, MlMarker>>(new Map());
  const meMarker = useRef<MlMarker | null>(null);
  const heroLayer = useRef<HeroLayer | null>(null);
  const [hero3d, setHero3d] = useState(false);
  const [ready, setReady] = useState(0);
  const [failed, setFailed] = useState(false);
  const pick = useRef(onMission);
  pick.current = onMission;
  const selRef = useRef<string | null>(null);
  const selTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => () => { if (selTimer.current) clearInterval(selTimer.current); }, []);
  const tapRef = useRef(onTap);
  tapRef.current = onTap;
  const latest = useRef({ areas, me, myColor });
  latest.current = { areas, me, myColor };

  /* v12: map pins that keep their size in check. Every HTML pin below (area flags, mahalla flags, forts, revenge spots,
     friends walking, finished work, the busiest spot) sits in a plain wrapper that MapLibre positions; the pin itself
     scales with the zoom — an area's flag is never wider than the area looks on screen — and a pin that would cover a
     more important one steps aside until you zoom in. One pass per frame, on zoom and after every change. */
  const marks = useRef(new Map<string, Mark>());
  const layoutRaf = useRef(0);
  const relayout = () => {
    if (layoutRaf.current || typeof window === "undefined") return;
    layoutRaf.current = requestAnimationFrame(() => { layoutRaf.current = 0; layoutMarks(map.current, marks.current, latest.current.me); });
  };
  const addMark = (ml: typeof import("maplibre-gl"), m: MlMap, key: string, inner: HTMLElement, point: GeoPoint, anchor: "bottom" | "center", kind: MarkKind, extra: { mine?: boolean; box?: number[] } = {}) => {
    // wrapper (MapLibre moves it) > scaler (our transform: scale — works in every WebView) > the pin (keeps its own animations)
    const outer = document.createElement("div");
    outer.className = "tm-mk";
    outer.dataset.kind = kind;
    const scaler = document.createElement("div");
    scaler.className = "tm-mk-s";
    scaler.style.transformOrigin = anchor === "center" ? "50% 50%" : "50% 100%";
    scaler.appendChild(inner);
    outer.appendChild(scaler);
    const marker = new ml.Marker({ element: outer, anchor }).setLngLat([point.lng, point.lat]).addTo(m);
    marks.current.set(key, { outer, scaler, inner, point, kind, anchor, mine: extra.mine, box: extra.box, w: 0, h: 0 });
    return marker;
  };
  const dropMarks = (prefix: string) => { for (const k of [...marks.current.keys()]) if (k.startsWith(prefix)) marks.current.delete(k); };

  useEffect(() => {
    let cancelled = false;
    let observer: MutationObserver | null = null;
    let clock = 0;
    void import("maplibre-gl").then((ml) => {
      if (cancelled || !box.current) return;
      lib.current = ml;
      const a0 = latest.current.areas.find((a) => a.relation === "mine")?.shape[0]?.[0]?.[0] ?? latest.current.areas[0]?.shape[0]?.[0]?.[0];
      const c = latest.current.me ?? (a0 ? { lng: a0[0], lat: a0[1] } : { lat: 39.6542, lng: 66.9597 });
      let raster = false;
      const m = new ml.Map({
        container: box.current, style: STYLE[styleNow()], center: [c.lng, c.lat], zoom: 16, pitch: 42, maxPitch: 60, attributionControl: { compact: true },
        dragRotate: false, pitchWithRotate: false, touchPitch: false, fadeDuration: 0,
      });
      quietMissingIcons(m);
      m.touchZoomRotate.disableRotation();
      m.addControl(new ml.NavigationControl({ showCompass: false }), "bottom-right");
      m.on("error", (e) => {
        const msg = String((e as { error?: Error }).error?.message ?? "");
        if (!raster && /style|Failed to fetch|NetworkError|404|AJAXError/i.test(msg) && !m.isStyleLoaded()) { raster = true; m.setStyle(RASTER); }
      });
      m.on("style.load", () => setReady((n) => n + 1));
      m.on("click", (e) => {
        // a tap on somebody's area lights it up on its own; a tap anywhere else puts the light out
        const hit = m.getLayer("areas-fill") ? m.queryRenderedFeatures(e.point, { layers: ["areas-fill"] })[0] : undefined;
        selRef.current = hit ? String(hit.properties?.id ?? "") || null : null;
        applySelection(m, exclusive(latest.current.areas), selRef, selTimer);
        tapRef.current?.({ lat: e.lngLat.lat, lng: e.lngLat.lng });
      });
      // v12: the credits stay one tap away (ⓘ) instead of covering the bottom of the map; MapLibre opens them on load and after a restyle
      foldCredits(box.current);
      map.current = m;
      if (process.env.NODE_ENV !== "production") (window as unknown as { __tmMap?: MlMap }).__tmMap = m;
      let current = styleNow();
      const restyle = () => { const next = styleNow(); if (!raster && next !== current) { current = next; m.setStyle(STYLE[next]); } };
      observer = new MutationObserver(restyle);
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    }).catch(() => { if (!cancelled) setFailed(true); });
    return () => {
      cancelled = true;
      observer?.disconnect();
      window.clearInterval(clock);
      pins.current.forEach((p) => p.remove());
      pins.current.clear();
      meMarker.current?.remove();
      heroLayer.current = null;
      map.current?.remove();
      map.current = null;
    };
  }, []);

  // Sources and layers (again after every style change).
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || m.getSource("areas")) return;
    const accent = latest.current.myColor ?? css("--accent", "#0a6a2c");
    // Overlays go under the basemap's own labels, so street and place names stay sharp over the area fills.
    const before = m.getStyle().layers.find((l) => l.type === "symbol")?.id;
    const add = (layer: Parameters<MlMap["addLayer"]>[0]) => { m.addLayer(layer, before); };
    // The dark style ships without 3D buildings and place names; add them so it is as detailed as the light one.
    if (m.getSource("openmaptiles") && !m.getLayer("building-3d") && !isLite()) {
      try {
        m.addLayer({ id: "building-3d", type: "fill-extrusion", source: "openmaptiles", "source-layer": "building", minzoom: 15.5,
          paint: { "fill-extrusion-color": "#34483e", "fill-extrusion-height": ["get", "render_height"], "fill-extrusion-base": ["get", "render_min_height"], "fill-extrusion-opacity": 0.85 } }, before);
        m.addLayer({ id: "poi-names", type: "symbol", source: "openmaptiles", "source-layer": "poi", minzoom: 15.5,
          filter: ["all", ["==", ["geometry-type"], "Point"], ["<", ["get", "rank"], 12]],
          layout: { "text-field": ["coalesce", ["get", "name_en"], ["get", "name"]], "text-font": ["Noto Sans Regular"], "text-size": 12, "text-max-width": 8, "text-anchor": "top", "text-offset": [0, 0.4] },
          paint: { "text-color": "#c0ccc5", "text-halo-color": "#0f1814", "text-halo-width": 1.4 } });
        for (const id of ["highway_name_other", "highway_name_motorway", "place_suburb", "place_village", "place_other"]) {
          if (m.getLayer(id)) { m.setPaintProperty(id, "text-color", "#c0ccc5"); m.setPaintProperty(id, "text-halo-color", "#0f1814"); m.setPaintProperty(id, "text-halo-width", 1.4); }
        }
      } catch { /* a style without these sources keeps its own look */ }
    }
    tintBase(m);
    m.addSource("areas", { type: "geojson", data: fc([]) });
    m.addSource("area-sel", { type: "geojson", data: fc([]) });
    // v12: one name per area, at its centre (a multi-part area used to get a label on every part)
    m.addSource("area-names", { type: "geojson", data: fc([]) });
    m.addSource("flash", { type: "geojson", data: fc([]) });
    m.addSource("trace", { type: "geojson", data: fc([]) });
    m.addSource("taken", { type: "geojson", data: fc([]) });
    m.addSource("borders", { type: "geojson", data: fc([]) });
    m.addSource("plan", { type: "geojson", data: fc([]) });
    // v10: a tier border (bronze / silver / gold) glows under the area's own line
    add({ id: "areas-tier", type: "line", source: "areas", filter: ["!=", ["get", "tier"], ""], layout: { "line-join": "round" }, paint: {
      "line-color": ["match", ["get", "tier"], "gold", "#f5b301", "silver", "#b9c3cc", "#c87533"], "line-width": ["match", ["get", "tier"], "gold", 9, "silver", 8, 7], "line-opacity": 0.7, "line-blur": 1.5,
    } });
    add({ id: "areas-fill", type: "fill", source: "areas", paint: {
      "fill-color": ["get", "color"],
      "fill-opacity": ["match", ["get", "relation"], "mine", 0.5, "group", 0.42, 0.36],
    } });
    add({ id: "areas-line", type: "line", source: "areas", filter: ["==", ["get", "pattern"], ""], layout: { "line-join": "round" }, paint: {
      "line-color": ["get", "line"], "line-width": ["match", ["get", "relation"], "mine", 3, 2.4],
      "line-dasharray": ["literal", [1, 0]],
    } });
    // v7: border patterns from the game (one layer each: dash arrays cannot vary per feature)
    const pat = (id: string, paint: Record<string, unknown>, layout: Record<string, unknown> = { "line-join": "round" }) =>
      add({ id: `areas-${id}`, type: "line", source: "areas", filter: ["==", ["get", "pattern"], id], layout, paint: { "line-color": ["get", "line"], ...paint } } as Parameters<MlMap["addLayer"]>[0]);
    pat("pa_dash", { "line-width": 3, "line-dasharray": [3, 2] });
    pat("pa_dots", { "line-width": 3.4, "line-dasharray": [0.1, 2] }, { "line-cap": "round", "line-join": "round" });
    pat("pa_double", { "line-width": 1.8, "line-offset": -3 });
    add({ id: "areas-pa_double2", type: "line", source: "areas", filter: ["==", ["get", "pattern"], "pa_double"], paint: { "line-color": ["get", "line"], "line-width": 1.8, "line-offset": 2 } });
    pat("pa_bold", { "line-width": 5.5 });
    // v8: a garland border — red and gold lights side by side
    add({ id: "areas-pa_garland", type: "line", source: "areas", filter: ["==", ["get", "pattern"], "pa_garland"], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#ff4d5a", "line-width": 6, "line-dasharray": [0.1, 2.4], "line-offset": -2 } });
    add({ id: "areas-pa_garland2", type: "line", source: "areas", filter: ["==", ["get", "pattern"], "pa_garland"], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#ffc93c", "line-width": 6, "line-dasharray": [0.1, 2.4], "line-offset": 3 } });
    add({ id: "areas-pa_garland3", type: "line", source: "areas", filter: ["==", ["get", "pattern"], "pa_garland"], paint: { "line-color": ["get", "line"], "line-width": 1.2, "line-opacity": 0.8 } });
    // v10: the front line with a neighbour, and the loop being planned
    add({ id: "sel-glow", type: "line", source: "area-sel", layout: { "line-join": "round" }, paint: { "line-color": ["get", "color"], "line-width": 22, "line-opacity": 0.7, "line-blur": 12 } });
    add({ id: "sel-fill", type: "fill", source: "area-sel", paint: { "fill-color": ["get", "color"], "fill-opacity": 0.5 } });
    add({ id: "sel-line", type: "line", source: "area-sel", layout: { "line-join": "round" }, paint: { "line-color": "#ffffff", "line-width": 3, "line-opacity": 0.95 } });
    add({ id: "sel-line2", type: "line", source: "area-sel", layout: { "line-join": "round" }, paint: { "line-color": ["get", "color"], "line-width": 7, "line-opacity": 0.9, "line-blur": 1 } });
    add({ id: "borders-glow", type: "line", source: "borders", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#b5392f", "line-width": 12, "line-opacity": 0.35, "line-blur": 6 } });
    add({ id: "borders-line", type: "line", source: "borders", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#b5392f", "line-width": 3, "line-dasharray": [1.2, 1] } });
    add({ id: "plan-fill", type: "fill", source: "plan", filter: ["==", ["get", "k"], "poly"], paint: { "fill-color": accent, "fill-opacity": 0.18 } });
    add({ id: "plan-line", type: "line", source: "plan", filter: ["==", ["get", "k"], "line"], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": accent, "line-width": 3.5, "line-dasharray": [1.4, 1] } });
    add({ id: "plan-dots", type: "circle", source: "plan", filter: ["==", ["get", "k"], "dot"], paint: { "circle-radius": 6, "circle-color": "#ffffff", "circle-stroke-color": accent, "circle-stroke-width": 3 } });
    add({ id: "taken-fill", type: "fill", source: "taken", paint: { "fill-color": ["get", "color"], "fill-opacity": 0 } });
    add({ id: "taken-line", type: "line", source: "taken", paint: { "line-color": ["get", "color"], "line-width": 3, "line-opacity": 0, "line-dasharray": [1.5, 1] } });
    add({ id: "flash-fill", type: "fill", source: "flash", paint: { "fill-color": accent, "fill-opacity": 0 } });
    add({ id: "flash-line", type: "line", source: "flash", paint: { "line-color": accent, "line-width": 4, "line-opacity": 0 } });
    add({ id: "trace-glow", type: "line", source: "trace", filter: ["==", ["get", "k"], "path"], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": accent, "line-width": 28, "line-opacity": 0.35, "line-blur": 10 } });
    add({ id: "trace-casing", type: "line", source: "trace", filter: ["==", ["get", "k"], "path"], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#ffffff", "line-width": 9, "line-opacity": 0.95 } });
    add({ id: "trace-close", type: "line", source: "trace", filter: ["==", ["get", "k"], "close"], layout: { "line-cap": "round" }, paint: { "line-color": accent, "line-width": 2.5, "line-dasharray": [1, 1.6], "line-opacity": 0.8 } });
    add({ id: "trace-line", type: "line", source: "trace", filter: ["==", ["get", "k"], "path"], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": accent, "line-width": 5 } });
    add({ id: "trace-halo", type: "circle", source: "trace", filter: ["==", ["get", "k"], "head"], paint: { "circle-radius": 14, "circle-color": accent, "circle-opacity": 0.25, "circle-blur": 0.4 } });
    add({ id: "trace-head", type: "circle", source: "trace", filter: ["==", ["get", "k"], "head"], paint: { "circle-radius": 6, "circle-color": accent, "circle-stroke-color": "#ffffff", "circle-stroke-width": 2.5 } });
    add({ id: "trace-start", type: "circle", source: "trace", filter: ["==", ["get", "k"], "start"], paint: { "circle-radius": 8, "circle-color": "#ffffff", "circle-stroke-color": accent, "circle-stroke-width": 4 } });
    try {
      m.addLayer({ id: "areas-name", type: "symbol", source: "area-names", minzoom: 13.5, layout: {
        "text-field": ["get", "name"], "text-size": 12, "text-font": ["Noto Sans Regular"], "text-allow-overlap": false, "symbol-placement": "point",
        // v12: below the centre, where the flag (above) and the player (on it) do not cover it
        "text-anchor": "top", "text-offset": [0, 1.6], "text-max-width": 9,
      }, paint: styleNow() === "dark"
        ? { "text-color": "#f3f0e8", "text-halo-color": "#16181c", "text-halo-width": 1.6 }
        : { "text-color": css("--text", "#1b1b1b"), "text-halo-color": css("--surface", "#ffffff"), "text-halo-width": 1.6 } });
    } catch { /* raster fallback has no glyphs */ }
    // v8: me as a 3D person (three.js in the map's own WebGL context); the flat dot stays if that cannot run
    const ml = lib.current;
    if (ml && !m.getLayer("hero3d") && typeof WebGL2RenderingContext !== "undefined" && !isLite()) {
      void import("./winter/hero-layer").then(({ makeHeroLayer }) => {
        if (map.current !== m || m.getLayer("hero3d") || !m.getSource("areas")) return;
        try {
          const layer = makeHeroLayer(ml, savedHero());
          m.addLayer(layer);
          heroLayer.current = layer;
          layer.set(latest.current.me);
          setHero3d(true);
        } catch { setHero3d(false); }
      }).catch(() => setHero3d(false));
    }
    setReady((n) => n + 1);
  }, [ready]);

  // v8: a new hero picked anywhere in the app
  useEffect(() => {
    const on = (e: Event) => heroLayer.current?.setHero((e as CustomEvent<HeroId>).detail);
    window.addEventListener("worfix:hero", on);
    return () => window.removeEventListener("worfix:hero", on);
  }, []);

  // Areas.
  useEffect(() => {
    const src = map.current?.getSource("areas") as GeoJSONSource | undefined;
    if (!src) return;
    const shown = exclusive(areas);
    src.setData(fc(shown.map(areaFeature)));
    if (map.current) applySelection(map.current, shown, selRef, selTimer);
    (map.current?.getSource("area-names") as GeoJSONSource | undefined)?.setData(fc(areas.filter((a) => a.shape.length).map((a) => {
      const c = insideOf(a.shape);
      return { type: "Feature" as const, properties: { name: a.name }, geometry: { type: "Point" as const, coordinates: [c.lng, c.lat] } };
    })));
  }, [areas, ready]);

  // My own colour for the walked loop and the new-area flash (it can arrive after the layers exist).
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !myColor || !m.getLayer("trace-line")) return;
    const dark = shade(myColor);
    m.setPaintProperty("trace-line", "line-color", myColor);
    m.setPaintProperty("trace-close", "line-color", myColor);
    m.setPaintProperty("trace-glow", "line-color", myColor);
    m.setPaintProperty("trace-halo", "circle-color", myColor);
    m.setPaintProperty("trace-head", "circle-color", myColor);
    m.setPaintProperty("trace-start", "circle-stroke-color", dark);
    m.setPaintProperty("flash-fill", "fill-color", myColor);
    m.setPaintProperty("flash-line", "line-color", dark);
  }, [myColor, ready]);

  // The loop being walked: the path, a dashed line back to the start, and the start point.
  useEffect(() => {
    const src = map.current?.getSource("trace") as GeoJSONSource | undefined;
    if (!src) return;
    if (trace.length < 1) { src.setData(fc([])); return; }
    const line = trace.map((p) => [p.lng, p.lat]);
    const first = line[0], last = line[line.length - 1];
    src.setData(fc([
      { type: "Feature", properties: { k: "start" }, geometry: { type: "Point", coordinates: first } },
      ...(line.length > 1 ? [{ type: "Feature" as const, properties: { k: "path" }, geometry: { type: "LineString" as const, coordinates: line } }] : []),
      ...(line.length > 2 ? [{ type: "Feature" as const, properties: { k: "close" }, geometry: { type: "LineString" as const, coordinates: [last, first] } }] : []),
      ...(line.length > 1 ? [{ type: "Feature" as const, properties: { k: "head" }, geometry: { type: "Point" as const, coordinates: last } }] : []),
    ]));
  }, [trace, ready]);

  // The head of the walked line breathes while a loop is being walked.
  const walking = trace.length > 1;
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !walking || reduced() || !m.getLayer("trace-halo")) return;
    let raf = 0;
    const step = (now: number) => {
      const k = (Math.sin(now / 420) + 1) / 2;
      m.setPaintProperty("trace-halo", "circle-radius", 11 + 9 * k);
      m.setPaintProperty("trace-halo", "circle-opacity", 0.32 - 0.2 * k);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [walking, ready]);

  // Ground taken from others flares in its owner's colour, then gives way to the new area.
  useEffect(() => {
    const m = map.current;
    const src = m?.getSource("taken") as GeoJSONSource | undefined;
    if (!m || !src || !taken?.length) return;
    src.setData(fc(taken.map((x) => ({ type: "Feature" as const, properties: { color: x.color }, geometry: { type: "MultiPolygon" as const, coordinates: x.shape } }))));
    if (reduced()) return;
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / 1500);
      const pulse = k < 0.5 ? Math.abs(Math.sin(k * Math.PI * 4)) : 1 - (k - 0.5) / 0.5;
      m.setPaintProperty("taken-fill", "fill-opacity", 0.5 * pulse);
      m.setPaintProperty("taken-line", "line-opacity", pulse);
      m.setPaintProperty("taken-line", "line-width", 3 + 5 * (1 - pulse));
      if (k < 1) raf = requestAnimationFrame(step);
      else src.setData(fc([]));
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [taken, ready]);

  // v10: front lines (they breathe) and the planned loop
  useEffect(() => {
    const src = map.current?.getSource("borders") as GeoJSONSource | undefined;
    if (!src) return;
    src.setData(fc((borders ?? []).map((line) => ({ type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: line } }))));
  }, [borders, ready]);
  const hasBorders = Boolean(borders?.length);
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !hasBorders || reduced() || !m.getLayer("borders-glow")) return;
    let raf = 0;
    const step = (now: number) => { m.setPaintProperty("borders-glow", "line-opacity", 0.2 + 0.3 * ((Math.sin(now / 500) + 1) / 2)); raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [hasBorders, ready]);
  useEffect(() => {
    const src = map.current?.getSource("plan") as GeoJSONSource | undefined;
    if (!src) return;
    const pts = (plan ?? []).map((p) => [p.lng, p.lat]);
    src.setData(fc([
      ...pts.map((c) => ({ type: "Feature" as const, properties: { k: "dot" }, geometry: { type: "Point" as const, coordinates: c } })),
      ...(pts.length > 1 ? [{ type: "Feature" as const, properties: { k: "line" }, geometry: { type: "LineString" as const, coordinates: pts.length > 2 ? [...pts, pts[0]] : pts } }] : []),
      ...(pts.length > 2 ? [{ type: "Feature" as const, properties: { k: "poly" }, geometry: { type: "Polygon" as const, coordinates: [[...pts, pts[0]]] } }] : []),
    ]));
  }, [plan, ready]);
  const overlayPins = useRef<MlMarker[]>([]);
  const overlayKey = (overlays ?? []).map((o) => `${o.id}:${o.className}:${o.html.length}:${o.point.lat},${o.point.lng}`).join("|");
  const overlayRef = useRef(overlays);
  overlayRef.current = overlays;
  useEffect(() => {
    const m = map.current, ml = lib.current;
    overlayPins.current.forEach((p) => p.remove());
    overlayPins.current = [];
    if (!m || !ml) return;
    for (const o of overlayRef.current ?? []) {
      const el = document.createElement(o.onClick ? "button" : "span");
      el.className = o.className;
      if (o.title) { el.title = o.title; el.setAttribute("aria-label", o.title); }
      if (o.onClick) { (el as HTMLButtonElement).type = "button"; el.addEventListener("click", (e) => { e.stopPropagation(); o.onClick?.(); }); }
      el.innerHTML = o.html;
      overlayPins.current.push(addMark(ml, m, `ov:${o.id}`, el, o.point, o.anchor ?? "bottom", overlayKind(o.className)));
    }
    relayout();
    return () => { overlayPins.current.forEach((p) => p.remove()); overlayPins.current = []; dropMarks("ov:"); };
  }, [overlayKey, ready > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  // Work already done.
  const donePins = useRef<MlMarker[]>([]);
  const pickDone = useRef(onDone);
  pickDone.current = onDone;
  useEffect(() => {
    const m = map.current, ml = lib.current;
    donePins.current.forEach((p) => p.remove());
    donePins.current = [];
    if (!m || !ml || !done?.length) return;
    const check = renderToStaticMarkup(<Icon name="check" size={14} strokeWidth={2.4} />);
    done.forEach((x, i) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "tm-done";
      el.setAttribute("aria-label", t("dn.title"));
      el.style.setProperty("--i", String(Math.min(i, 12)));
      el.innerHTML = check;
      el.addEventListener("click", (e) => { e.stopPropagation(); pickDone.current?.(x.id); });
      donePins.current.push(addMark(ml, m, `dn:${x.id}`, el, x.point, "center", "done"));
    });
    relayout();
    return () => { donePins.current.forEach((p) => p.remove()); donePins.current = []; dropMarks("dn:"); };
  }, [done, ready > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  // v7: chests and events.
  const spawnPins = useRef<MlMarker[]>([]);
  const pickSpawn = useRef(onSpawn);
  pickSpawn.current = onSpawn;
  const spawnKey = (spawns ?? []).map((x) => `${x.id}${x.opened ? "o" : ""}`).join("|");
  const spawnEls = useRef(new Map<string, { el: HTMLElement; at: GeoPoint }>());
  const [spawnTick, setSpawnTick] = useState(0);
  useEffect(() => {
    const m = map.current, ml = lib.current;
    spawnPins.current.forEach((p) => p.remove());
    spawnPins.current = [];
    spawnEls.current.clear();
    if (!m || !ml || !spawns?.length) return;
    const awaitDrop = winterOn() && !reduced() && !flownToday();
    for (const x of spawns) {
      const el = document.createElement("button");
      el.type = "button";
      el.className = x.event ? "tm-spawn tm-event" : "tm-spawn";
      el.dataset.kind = x.kind;
      if (x.opened) el.dataset.opened = "1";
      el.setAttribute("aria-label", t(x.event ? `mev.${x.kind}` : `cs.${x.kind}`));
      el.innerHTML = x.event ? renderToStaticMarkup(<Icon name={x.kind === "boost" ? "zap" : "target"} size={16} strokeWidth={2.4} />) : renderToStaticMarkup(<ChestArt kind={x.kind} size={30} open={x.opened} />);
      el.addEventListener("click", (e) => { e.stopPropagation(); pickSpawn.current?.(x.id); });
      // v8: in the season, a gift waits hidden until Qorbobo flies over and drops it
      if (awaitDrop && !x.event && !x.opened) el.dataset.await = "1";
      spawnEls.current.set(x.id, { el, at: x.at });
      spawnPins.current.push(new ml.Marker({ element: el, anchor: "bottom" }).setLngLat([x.at.lng, x.at.lat]).addTo(m));
    }
    setSpawnTick((n) => n + 1);
    return () => { spawnPins.current.forEach((p) => p.remove()); spawnPins.current = []; };
  }, [spawnKey, ready > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  // v8: Qorbobo comes ONCE a day: on the first map visit of the day his sleigh flies over and drops the gifts in view.
  // Gifts outside the view are simply there when the flight ends. No repeat flights.
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const m = map.current;
    if (!m || !stage.current || !spawnTick || !winterOn() || reduced() || flownToday()) return;
    let raf = 0, started = false, soon = 0;
    const sleigh = document.createElement("button");
    sleigh.type = "button";
    sleigh.className = "tm-sleigh";
    sleigh.setAttribute("aria-label", t("ny.santa"));
    sleigh.innerHTML = renderToStaticMarkup(<SleighArt width={150} />) + `<span class="tm-sleigh-say">${t("ny.hoho")}</span>`;
    sleigh.addEventListener("click", () => { sleigh.classList.remove("says"); void sleigh.offsetWidth; sleigh.classList.add("says"); });
    stage.current.appendChild(sleigh);
    const giftSvg = (kind: string) => renderToStaticMarkup(<ChestArt kind={kind} size={30} />);
    const revealAll = () => spawnEls.current.forEach((v) => { if (v.el.dataset.await) { delete v.el.dataset.await; v.el.classList.add("tm-dropped"); } });

    const drop = (id: string, from: { x: number; y: number }) => {
      const s0 = spawnEls.current.get(id);
      if (!s0 || !stage.current || !s0.el.dataset.await) return;
      const to = m.project([s0.at.lng, s0.at.lat]);
      const g = document.createElement("span");
      g.className = "tm-gift-fall";
      g.innerHTML = giftSvg(s0.el.dataset.kind ?? "common");
      stage.current.appendChild(g);
      const a = g.animate([
        { transform: `translate(${from.x - 15}px, ${from.y}px) rotate(0deg) scale(.6)` },
        { transform: `translate(${(from.x + to.x) / 2 - 15}px, ${from.y - 18}px) rotate(160deg) scale(.9)`, offset: 0.3 },
        { transform: `translate(${to.x - 15}px, ${to.y - 30}px) rotate(360deg) scale(1)` },
      ], { duration: 820, easing: "cubic-bezier(.45,0,.9,.6)" });
      a.onfinish = () => { g.remove(); delete s0.el.dataset.await; s0.el.classList.add("tm-dropped"); };
    };

    const fly = () => {
      const box = stage.current;
      if (started || document.hidden || !box || m.getZoom() < MIN_GIFT_ZOOM) return;
      const W = box.clientWidth, H = box.clientHeight;
      const inView = (p: { x: number; y: number }) => p.x > 20 && p.x < W - 20 && p.y > 60 && p.y < H - 40;
      const waiting = [...spawnEls.current.entries()]
        .filter(([, v]) => v.el.dataset.await)
        .map(([id, v]) => ({ id, p: m.project([v.at.lng, v.at.lat]) }))
        .filter((x) => inView(x.p))
        .sort((a, b) => a.p.x - b.p.x)
        .slice(0, 12);
      if (!waiting.length) return; // wait until some gifts are in view
      started = true;
      markFlown();
      const yMid = waiting.reduce((s2, w) => s2 + w.p.y, 0) / waiting.length;
      const startP = { x: -180, y: Math.max(80, yMid - 80) };
      const endP = { x: W + 180, y: Math.max(60, yMid - 140) };
      const scr = [startP, ...waiting.map((w) => w.p), endP];
      const pts = scr.map((p) => m.unproject([p.x, p.y]));
      const cum = [0];
      for (let i = 1; i < scr.length; i++) cum.push(cum[i - 1] + Math.hypot(scr[i].x - scr[i - 1].x, scr[i].y - scr[i - 1].y));
      const total = cum[cum.length - 1];
      const dur = Math.max(5000, Math.min(14000, (total / 230) * 1000));
      const lift = 74;
      let next = 1, lastSpark = 0;
      const t0 = performance.now();
      sleigh.classList.add("on");
      sleigh.style.setProperty("--dir", "1");
      const step = (now: number) => {
        const k = Math.min(1, (now - t0) / dur);
        const d = k * total;
        let i = 1;
        while (i < cum.length - 1 && cum[i] < d) i++;
        const f = (d - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]);
        const a = m.project(pts[i - 1]), b = m.project(pts[i]);
        const x = a.x + (b.x - a.x) * f, y = a.y + (b.y - a.y) * f - lift + Math.sin(now / 180) * 4;
        sleigh.style.transform = `translate(${x - 75}px, ${y - 32}px)`;
        while (next < scr.length - 1 && d >= cum[next]) { drop(waiting[next - 1].id, { x, y: y + 20 }); next++; }
        if (now - lastSpark > 70 && stage.current) {
          lastSpark = now;
          const sp = document.createElement("span");
          sp.className = "tm-spark";
          sp.style.transform = `translate(${x - 70 + (Math.random() * 16 - 8)}px, ${y + 14 + Math.random() * 10}px)`;
          stage.current.appendChild(sp);
          window.setTimeout(() => sp.remove(), 900);
        }
        if (k < 1) raf = requestAnimationFrame(step);
        else { sleigh.classList.remove("on"); window.setTimeout(revealAll, 900); m.off("moveend", onMove); }
      };
      raf = requestAnimationFrame(step);
    };
    const onMove = () => { window.clearTimeout(soon); soon = window.setTimeout(fly, 700); };
    soon = window.setTimeout(fly, 1400);
    m.on("moveend", onMove);
    return () => {
      window.clearTimeout(soon); cancelAnimationFrame(raf);
      m.off("moveend", onMove);
      sleigh.remove();
      stage.current?.querySelectorAll(".tm-gift-fall,.tm-spark").forEach((n) => n.remove());
      // a flight cut short: everything is shown
      if (started) revealAll();
    };
  }, [ready > 0, spawnTick > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  // v7/v8: gifts show only when zoomed in (zoomed out they would pile up into one heap)
  useEffect(() => {
    const m = map.current, el = box.current?.parentElement;
    if (!m || !el) return;
    const z = () => el.classList.toggle("tm-far", m.getZoom() < MIN_GIFT_ZOOM);
    z();
    m.on("zoomend", z);
    return () => { m.off("zoomend", z); };
  }, [ready > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  // v12: pins re-fit on every zoom step (and once the map settles)
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    m.on("zoom", relayout);
    m.on("move", relayout);
    m.on("moveend", relayout);
    m.on("resize", relayout);
    relayout();
    return () => { m.off("zoom", relayout); m.off("move", relayout); m.off("moveend", relayout); m.off("resize", relayout); };
  }, [ready > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  // v7: area flags.
  const flagPins = useRef<MlMarker[]>([]);
  const flagKey = areas.filter((a) => a.flag || a.pixel).map((a) => `${a.id}${a.flag}${a.pixel}${a.fallen ? "f" : ""}${a.shape.length}`).join("|");
  useEffect(() => {
    const m = map.current, ml = lib.current;
    flagPins.current.forEach((p) => p.remove());
    flagPins.current = [];
    if (!m || !ml) return;
    for (const a of areas) {
      // v13: the person's own flag only, standing INSIDE the area; the group's flag is looked at separately (Flags page)
      const own = readFlag(a.pixel);
      if ((!a.flag && !own) || !a.shape.length) continue;
      const c = insideOf(a.shape);
      const el = document.createElement("span");
      el.style.setProperty("--c", a.color);
      if (own) {
        // the owner's own pixel flag on a pole; knocked over when someone took the centre
        el.className = `tm-pflag${a.relation === "mine" ? " is-mine" : ""}${a.fallen ? " is-fallen" : ""}`;
        el.title = a.fallen ? `${a.name} · ${a.fallen.byName}` : a.name;
        el.innerHTML = flagPoleHtml(own, 2, null);
      } else {
        el.className = "tm-flag";
        el.innerHTML = renderToStaticMarkup(<Icon name={(FLAG_ICON[a.flag!] ?? "flag") as IconName} size={14} strokeWidth={2.4} />);
      }
      flagPins.current.push(addMark(ml, m, `fl:${a.id}`, el, c, "bottom", a.fallen ? "fallen" : "flag", { mine: a.relation === "mine", box: bboxOf(a.shape) }));
    }
    relayout();
    return () => { flagPins.current.forEach((p) => p.remove()); flagPins.current = []; dropMarks("fl:"); };
  }, [flagKey, ready > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  // This week's busiest spot.
  const hotMarker = useRef<MlMarker | null>(null);
  useEffect(() => {
    const m = map.current, ml = lib.current;
    hotMarker.current?.remove(); hotMarker.current = null;
    if (!m || !ml || !hot) return;
    const el = document.createElement("div");
    el.className = "tm-hot";
    el.innerHTML = `<span class="tm-hot-ring"></span><span class="tm-hot-ring r2"></span><span class="tm-hot-label"></span>`;
    (el.querySelector(".tm-hot-label") as HTMLElement).textContent = hot.label;
    hotMarker.current = addMark(ml, m, "hot", el, hot.point, "center", "hot");
    relayout();
    return () => { hotMarker.current?.remove(); hotMarker.current = null; dropMarks("hot"); };
  }, [hot?.point.lat, hot?.point.lng, hot?.label, ready > 0]);

  // A newly taken area fills in, glows, then settles into the areas layer.
  useEffect(() => {
    const m = map.current;
    const src = m?.getSource("flash") as GeoJSONSource | undefined;
    if (!m || !src || !flash) return;
    src.setData(fc([{ type: "Feature", properties: {}, geometry: { type: "MultiPolygon", coordinates: flash } }]));
    if (reduced()) { m.setPaintProperty("flash-fill", "fill-opacity", 0); return; }
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / 2200);
      const rise = Math.min(1, k / 0.25);
      const fall = k < 0.45 ? 1 : 1 - (k - 0.45) / 0.55;
      m.setPaintProperty("flash-fill", "fill-opacity", 0.55 * rise * fall);
      m.setPaintProperty("flash-line", "line-opacity", rise * fall);
      m.setPaintProperty("flash-line", "line-width", 4 + 10 * (1 - fall));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [flash, ready]);

  // Mission pins (kept by id so they do not flicker).
  useEffect(() => {
    const m = map.current, ml = lib.current;
    if (!m || !ml) return;
    const keep = new Set(missions.map((x) => x.id));
    for (const [id, p] of pins.current) if (!keep.has(id)) { p.remove(); pins.current.delete(id); }
    missions.forEach((x, i) => {
      const old = pins.current.get(x.id);
      if (old) old.remove();
      const el = missionEl(x);
      el.style.setProperty("--i", String(Math.min(i, 12)));
      if (x.id === selected) el.classList.add("is-selected");
      el.addEventListener("click", (e) => { e.stopPropagation(); pick.current(x.id); });
      pins.current.set(x.id, new ml.Marker({ element: el, anchor: "center" }).setLngLat([x.coordinates.lng, x.coordinates.lat]).addTo(m));
    });
  }, [missions, selected, ready]);

  // Design rec. 5: pins closer than 40 px fold into one numbered bubble; tapping it zooms in. Recomputed after every move.
  const clusters = useRef<MlMarker[]>([]);
  useEffect(() => {
    const m = map.current, ml = lib.current;
    if (!m || !ml) return;
    const run = () => {
      clusters.current.forEach((c) => c.remove());
      clusters.current = [];
      const items = missions.filter((x) => pins.current.has(x.id)).map((x) => ({ x, p: m.project([x.coordinates.lng, x.coordinates.lat]) }));
      const used = new Set<string>();
      for (const a of items) {
        if (used.has(a.x.id)) continue;
        const group = items.filter((b) => !used.has(b.x.id) && Math.hypot(a.p.x - b.p.x, a.p.y - b.p.y) < 40);
        const keepAlone = group.length < 3 || m.getZoom() >= 16 || group.some((g) => g.x.id === selected);
        for (const g of group) {
          (pins.current.get(g.x.id)!.getElement() as HTMLElement).style.visibility = keepAlone ? "" : "hidden";
          if (!keepAlone) used.add(g.x.id);
        }
        if (keepAlone) continue;
        const lng = group.reduce((s2, g) => s2 + g.x.coordinates.lng, 0) / group.length;
        const lat = group.reduce((s2, g) => s2 + g.x.coordinates.lat, 0) / group.length;
        const el = document.createElement("button");
        el.type = "button";
        el.className = "tm-cluster";
        el.textContent = String(group.length);
        el.setAttribute("aria-label", String(group.length));
        el.addEventListener("click", (e) => { e.stopPropagation(); m.easeTo({ center: [lng, lat], zoom: Math.min(17, m.getZoom() + 2) }); });
        clusters.current.push(new ml.Marker({ element: el, anchor: "center" }).setLngLat([lng, lat]).addTo(m));
      }
    };
    run();
    m.on("moveend", run);
    return () => { m.off("moveend", run); clusters.current.forEach((c) => c.remove()); clusters.current = []; };
  }, [missions, selected, ready]);

  // Me.
  useEffect(() => {
    const m = map.current, ml = lib.current;
    if (!m || !ml) return;
    heroLayer.current?.set(me);
    if (!me) { meMarker.current?.remove(); meMarker.current = null; return; }
    if (!meMarker.current) {
      const el = document.createElement("div");
      el.className = "tm-me";
      el.innerHTML = '<span class="tm-me-ring"></span><span class="tm-me-dot"></span>';
      meMarker.current = new ml.Marker({ element: el }).setLngLat([me.lng, me.lat]).addTo(m);
    } else meMarker.current.setLngLat([me.lng, me.lat]);
    // with the 3D person on, only the pulsing ring stays at the feet
    (meMarker.current.getElement() as HTMLElement).classList.toggle("tm-me-3d", hero3d);
  }, [me, ready, hero3d]);

  // Fly somewhere when asked.
  useEffect(() => {
    const m = map.current;
    if (!m || !focus) return;
    m.easeTo({ center: [focus.point.lng, focus.point.lat], zoom: focus.zoom ?? Math.max(m.getZoom(), 15), duration: reduced() ? 0 : 900 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.key, ready > 0]);

  return (
    <div className="tm" style={{ height }} role="region" aria-label={t("map.label")}>
      <div ref={box} className="tm-canvas" />
      <div ref={stage} className="tm-stage" />
      {failed && <div className="map-failed t-small secondary"><Icon name="map" size={18} />{t("map.failed")}</div>}
    </div>
  );
}
