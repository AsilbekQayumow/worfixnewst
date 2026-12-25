"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { CATEGORY_ICON, Icon } from "@/components/icons";
import { MissionsBoard } from "@/components/missions-board";
import { useMe } from "@/components/providers";
import { flagPoleHtml, TerritoryMap, type MapArea, type MapMission, type MapOverlay, type MapSpawn } from "@/components/territory-map";
import { Avatar, Button, Dialog, Segmented, Skeleton, useToast } from "@/components/ui";
import { GroupMark } from "@/components/group-bits";
import { buzz, celebrate } from "@/lib/fx";
import { personColor } from "@/lib/map-colors";
import { distanceM, overlapShape, shapeArea, TERRITORY, type Shape } from "@/lib/domain/territory";
import { SeasonReplay } from "@/components/season-replay";
import type { GeoPoint } from "@/lib/domain/types";
import { useTracker } from "@/lib/geo/tracker";
import { useErrorText, useFmt, useI18n } from "@/lib/i18n";
import { api } from "@/lib/store/api";
import { FIREBASE } from "@/lib/store/db";
import { useApi } from "@/lib/store/hooks";
import { api7 } from "@/lib/store/api7";
import { BoostBar, ChestArt, QuizDialog, useAct } from "@/components/game";
import { HeroPicker } from "@/components/winter/hero-picker";
import type { QuizAsk } from "@/lib/game/quiz";
import { SPAWN } from "@/lib/game/spawn";
import { PixelFlagEditor } from "@/components/pixel-flag";
import { readFlag } from "@/lib/game/pixel-flag";
import { Checkbox } from "@/components/ui";
import { SeasonShare } from "@/components/season-share";
import { isOfflineError, savePendingWalk } from "@/components/pending-walk";
import { CaptureShow, type CaptureShowData } from "@/components/capture-show";

type Data = NonNullable<Awaited<ReturnType<typeof api.territoryMap>>>;
type Capture = Awaited<ReturnType<typeof api.captureTerritory>>;
// v12: the tutorial gained flags, revenge, forts and the night rule — everyone sees the new one once
const INTRO_KEY = "worfix.map.intro2";
const LAYERS_KEY = "worfix.map.layers";
type Layers = { done: boolean; missionFlags: boolean; borders: boolean; feed: boolean };
const LAYERS0: Layers = { done: true, missionFlags: true, borders: true, feed: true };
const esc = (x: string) => x.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const hhmm = (ms: number) => { const m = Math.max(0, Math.round(ms / 60_000)); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`; };

/** v3.2: the Map menu — the territory game, with the mission lists one tap away. */
function MapMenu() {
  const { t } = useI18n();
  const router = useRouter();
  const params = useSearchParams();
  const view = params.get("view") === "list" ? "list" : "map";
  const setView = (v: "map" | "list") => router.replace(v === "list" ? "/app/map?view=list" : "/app/map", { scroll: false });
  if (view === "list") {
    return (
      <div className="stack g24 enter">
        <div className="page-head">
          <h1 className="t-h1">{t("tm.viewList")}</h1>
          <Segmented value={view} onChange={setView} label={t("tm.title")} items={[{ value: "map", label: <span className="row g8"><Icon name="map" size={16} />{t("tm.viewMap")}</span> }, { value: "list", label: <span className="row g8"><Icon name="list" size={16} />{t("tm.viewList")}</span> }]} />
        </div>
        <MissionsBoard embedded />
      </div>
    );
  }
  return <TerritoryGame onList={() => setView("list")} />;
}

function TerritoryGame({ onList }: { onList: () => void }) {
  const { t } = useI18n();
  const f = useFmt();
  const toast = useToast();
  const errText = useErrorText();
  const router = useRouter();
  const { me } = useMe();
  const q = useApi(() => api.territoryMap());
  const myColor = me ? personColor(me.id, me.mapColor) : "#16a34a";
  // v5: in the app the phone records the walk itself and shows it on the lock screen.
  const walkLabels = useMemo(() => ({
    channel: t("nt.walkChannel"), title: t("nt.walkTitle"), distance: t("nt.walkDistance"), area: t("nt.walkArea"), hint: t("nt.walkHint"),
    toStart: t("nt.walkToStart", { d: "{d}" }), closed: t("nt.walkClosed"), stop: t("nt.walkStop"),
  }), [t]);
  const gps = useTracker({ color: myColor, labels: walkLabels });
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<"missions" | "season">("missions");
  const [intro, setIntro] = useState(false);
  // v8: choose the 3D person you walk as
  const [heroOpen, setHeroOpen] = useState(false);
  // v10: draw your own flag
  const [flagOpen, setFlagOpen] = useState(false);
  // v10: layers, the tools menu, planning a loop, a result's photos, the season card
  const [layers, setLayersState] = useState<Layers>(LAYERS0);
  useEffect(() => { try { const raw = localStorage.getItem(LAYERS_KEY); if (raw) setLayersState({ ...LAYERS0, ...JSON.parse(raw) }); } catch { /* ignore */ } }, []);
  const setLayer = (k: keyof Layers, v: boolean) => setLayersState((x) => { const n = { ...x, [k]: v }; try { localStorage.setItem(LAYERS_KEY, JSON.stringify(n)); } catch { /* ignore */ } return n; });
  const [layersOpen, setLayersOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [rvHidden, setRvHidden] = useState<string | null>(null);
  const [noticePick, setNoticePick] = useState<string | null>(null);
  const [plan, setPlan] = useState<GeoPoint[] | null>(null);
  const [doneSel, setDoneSel] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [flash, setFlash] = useState<Shape | null>(null);
  const [taken, setTaken] = useState<{ shape: Shape; color: string }[] | null>(null);
  const [replay, setReplay] = useState(false);
  const [focus, setFocus] = useState<{ point: GeoPoint; zoom?: number; key: string } | null>(null);
  const [result, setResult] = useState<Capture | null>(null);
  // v20: the capture plays full screen first, then the result card opens
  const [show, setShow] = useState<{ data: CaptureShowData; r: Capture } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [sheet, setSheet] = useState(false);
  // Design rec. 5: the sheet follows the finger on the grip and snaps open or closed by position and flick speed.
  const dragMoved = useRef(false);
  const drag = useRef<{ y: number; t: number; panel: HTMLElement; base: number } | null>(null);
  const sheetDrag = {
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      const panel = e.currentTarget.parentElement as HTMLElement;
      if (window.matchMedia("(min-width: 861px)").matches) return;
      const closed = panel.getBoundingClientRect().height - Number.parseFloat(getComputedStyle(panel).getPropertyValue("--peek") || "252");
      drag.current = { y: e.clientY, t: performance.now(), panel, base: sheet ? 0 : Math.max(0, closed) };
      dragMoved.current = false;
      e.currentTarget.setPointerCapture(e.pointerId);
      panel.style.transition = "none";
    },
    onPointerMove: (e: React.PointerEvent<HTMLButtonElement>) => {
      const d = drag.current;
      if (!d) return;
      const dy = e.clientY - d.y;
      if (Math.abs(dy) > 4) dragMoved.current = true;
      d.panel.style.transform = `translateY(${Math.max(0, d.base + dy)}px)`;
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      const d = drag.current;
      drag.current = null;
      if (!d) return;
      const dy = e.clientY - d.y;
      const v = dy / Math.max(1, performance.now() - d.t);
      d.panel.style.transition = "";
      d.panel.style.transform = "";
      if (!dragMoved.current) return;
      const open = Math.abs(v) > 0.5 ? v < 0 : d.base + dy < d.base / 2 + (sheet ? 120 : 0);
      setSheet(open);
    },
  };
  const closing = useRef(false);
  const capturing = gps.status !== "idle";

  useEffect(() => { try { if (!localStorage.getItem(INTRO_KEY)) setIntro(true); } catch { /* ignore */ } }, []);
  // v10: the map ends exactly at the tab bar, whatever sits above it (a notice, the demo banner), so the dock is never hidden under it
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const fit = () => {
      const el = rootRef.current;
      if (!el || document.documentElement.classList.contains("is-native")) return;
      const tab = document.querySelector(".tabbar");
      const bottom = tab && getComputedStyle(tab).display !== "none" ? tab.getBoundingClientRect().top : window.innerHeight;
      const h = Math.round(bottom - el.getBoundingClientRect().top);
      el.style.height = h > 320 ? `${h}px` : "";
    };
    fit();
    const id = window.setTimeout(fit, 700);
    window.addEventListener("resize", fit);
    return () => { window.clearTimeout(id); window.removeEventListener("resize", fit); };
  }, []);
  useEffect(() => { gps.locate(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // App shortcut / widget "Walk a loop" (?walk=1): start right away.
  const params = useSearchParams();
  const autoWalk = useRef(false);
  useEffect(() => {
    if (params.get("walk") !== "1" || autoWalk.current || gps.status !== "idle" || !me) return;
    autoWalk.current = true;
    setIntro(false); // straight to the walk: no intro over it
    try { localStorage.setItem(INTRO_KEY, "1"); } catch { /* ignore */ }
    router.replace("/app/map", { scroll: false });
    startCapture();
  }, [params, gps.status, me]); // eslint-disable-line react-hooks/exhaustive-deps

  const d = q.data;
  const areas: MapArea[] = useMemo(() => (d?.areas ?? []).map((a) => ({
    id: a.id, shape: a.shape, relation: a.relation, name: a.name, color: personColor(a.userId, a.mapColor), pattern: a.pattern, flag: a.flag, pixel: a.pixel,
    groupFlag: a.groupFlag, tier: a.tier, fallen: a.fallen ? { byName: a.fallen.byName } : null,
  })), [d]);
  const missions: MapMission[] = useMemo(() => (d?.missions ?? []).flatMap((m) => m.coordinates ? [{
    id: m.id, title: m.title, category: m.category, coordinates: m.coordinates, inMyArea: m.inMyArea, firstLook: Boolean(m.firstLookUntil), joined: m.joined,
  }] : []), [d]);
  const here = gps.me;
  // v13: the map opens where you were last time, then flies to you as soon as the GPS answers (once) — no more hunting for yourself
  const LASTPOS_KEY = "worfix.lastpos";
  const flewToMe = useRef(false);
  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(LASTPOS_KEY) ?? "null") as { lat: number; lng: number } | null;
      if (raw && Number.isFinite(raw.lat) && Number.isFinite(raw.lng)) setFocus((f) => f ?? { point: { lat: raw.lat, lng: raw.lng }, zoom: 16, key: "last" });
    } catch { /* ignore */ }
  }, []);
  useEffect(() => {
    if (!here) return;
    try { localStorage.setItem(LASTPOS_KEY, JSON.stringify({ lat: here.lat, lng: here.lng })); } catch { /* private mode */ }
    if (flewToMe.current) return;
    flewToMe.current = true;
    setFocus((f) => (f && f.key !== "last" && f.key !== "me0" ? f : { point: { lat: here.lat, lng: here.lng }, zoom: 16, key: "me0" }));
  }, [here]);
  const sorted = useMemo(() => [...(d?.missions ?? [])].sort((a, b) =>
    Number(b.inMyArea) - Number(a.inMyArea) || (here && a.coordinates && b.coordinates ? distanceM(here, a.coordinates) - distanceM(here, b.coordinates) : Date.parse(a.date) - Date.parse(b.date))), [d, here]);
  const sel = d?.missions.find((m) => m.id === selected) ?? null;

  // v10: everything else pinned on the map
  const results = useApi(() => (layers.done ? api.recentResults(40) : Promise.resolve([])), [layers.done]);
  const done = useMemo(() => (results.data ?? []).flatMap((r) => (r.point ? [{ id: r.id, point: r.point }] : [])), [results.data]);
  const doneItem = (results.data ?? []).find((r) => r.id === doneSel) ?? null;
  const overlays: MapOverlay[] = useMemo(() => {
    if (!d || capturing) return [];
    const out: MapOverlay[] = [];
    const pole = (flag: string | null, cell = 2) => (readFlag(flag) ? flagPoleHtml(flag!, cell) : `<span class="tm-pflag-cloth tm-pflag-plain"></span><span class="tm-pflag-pole"></span>`);
    for (const p of d.planted) out.push({ id: p.id, point: p.point, className: `tm-pflag is-planted${p.mine ? " is-enemy" : ""}`, html: pole(p.flag), title: p.by });
    if (layers.missionFlags) for (const f of d.missionFlags) out.push({ id: f.id, point: f.point, className: "tm-pflag is-small", html: pole(f.flag, 1), title: f.name });
    for (const f of d.mahallaFlags) out.push({ id: `mh_${f.groupId}`, point: f.point, className: "tm-mflag", title: t("tm.mahallaFlag", { mahalla: f.mahalla, group: f.name }),
      html: `${pole(f.flag, 3)}<span class="tm-mflag-label" style="--c:${esc(f.color)}">${esc(f.mahalla)} · ${esc(f.name)}</span>` });
    for (const a of d.areas) for (const [i, fo] of (a.forts ?? []).entries()) out.push({ id: `fort_${a.id}_${i}`, point: fo.point, className: `tm-fort${fo.hits ? " is-hit" : ""}`, anchor: "center", title: `${t("tm.fort")} · ${a.name}`,
      html: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/></svg><b>${fo.hits}/2</b>` });
    for (const r of d.revengeSpots) out.push({ id: `rv_${r.point.lat},${r.point.lng}`, point: r.point, className: "tm-revenge", anchor: "center", title: t("tm.revengeBody", { by: r.by, time: hhmm(Date.parse(r.until) - Date.now()) }), html: `<i></i><i></i><b>2×</b>` });
    for (const w of d.walkers) out.push({ id: `wk_${w.id}`, point: w.point, className: "tm-walker", anchor: "center", title: w.name, html: `<b>${esc(w.name.slice(0, 1))}</b>` });
    return out;
  }, [d, capturing, layers.missionFlags, t]);
  const borderLines = useMemo(() => (layers.borders && d && !capturing ? d.borders.flatMap((b) => b.lines) : null), [d, layers.borders, capturing]);
  const planStat = useMemo(() => {
    if (!plan || plan.length < 3) return null;
    const ring = [...plan, plan[0]];
    let len = 0;
    for (let i = 1; i < ring.length; i++) len += distanceM(ring[i - 1], ring[i]);
    return { area: shapeArea([[ring.map((p) => [p.lng, p.lat])]]), len };
  }, [plan]);

  // v10: while a loop is walked, tell friends (they can walk with me); stop when it ends
  const pinged = useRef(false);
  useEffect(() => {
    if (!capturing) { if (pinged.current) { pinged.current = false; void api.walkEnd().catch(() => undefined); } return; }
    const ping = () => { const p = gps.me; if (p) { pinged.current = true; void api.walkPing(p).catch(() => undefined); } };
    ping();
    const id = window.setInterval(ping, 60_000);
    return () => window.clearInterval(id);
  }, [capturing]); // eslint-disable-line react-hooks/exhaustive-deps

  // v7: chests and events around the person (or their area until the GPS answers); refreshed every ~200 m.
  const anchor = here ?? d?.areas.find((a) => a.relation === "mine")?.center ?? null;
  const anchorKey = anchor ? `${anchor.lat.toFixed(3)},${anchor.lng.toFixed(3)}` : "";
  const game = useApi(() => api7.game(anchor), [anchorKey]);
  // v13: a gift that was taken never comes back: remembered here too, so it vanishes even while the server state is still syncing
  const [gone, setGone] = useState<Set<string>>(() => { try { return new Set<string>(JSON.parse(localStorage.getItem("worfix.gone") ?? "[]")); } catch { return new Set<string>(); } });
  const markGone = (id: string) => setGone((s) => { const n = new Set(s).add(id); try { localStorage.setItem("worfix.gone", JSON.stringify([...n].slice(-300))); } catch { /* private mode */ } return n; });
  const spawns: MapSpawn[] = useMemo(() => (game.data ? [
    ...game.data.chests.filter((c) => !c.opened && !gone.has(c.id)).map((c) => ({ id: c.id, kind: c.kind, at: c.at, opened: c.opened })),
    ...game.data.events.filter((e) => !e.opened && !gone.has(e.id)).map((e) => ({ id: e.id, kind: e.kind, at: e.at, opened: false, event: true })),
  ] : []), [game.data, gone]);
  const [quiz, setQuiz] = useState<QuizAsk | null>(null);
  const { run: act, busy: acting } = useAct();
  const reachable = here ? spawns.filter((x) => !x.opened && distanceM(here, x.at) <= SPAWN.reachM + Math.min(here.accuracy ?? 0, 20)) : [];
  const openSpawn = async (id: string) => {
    const x = spawns.find((s) => s.id === id);
    if (!x) return;
    if (x.opened) { toast(t("cs.opened")); return; }
    if (!here) { gps.locate(); toast(t("cs.needGps"), "error"); return; }
    const dist = distanceM(here, x.at);
    if (dist > SPAWN.reachM + Math.min(here.accuracy ?? 0, 20)) { toast(t("cs.far", { d: f.distance(dist) })); setFocus({ point: x.at, zoom: 17, key: `sp${Date.now()}` }); return; }
    const r = await act(id, { t: "open", id, pos: { lat: here.lat, lng: here.lng, acc: here.accuracy ?? null, mock: gps.fairplay().mock } }, undefined, (e) => { if (/g\.e\.(taken|gone)/.test(String((e as Error)?.message))) markGone(id); });
    if (!r) return;
    markGone(id);
    buzz(30);
    if (r.quiz) setQuiz(r.quiz);
    else if (r.kind === "boost") toast(t("mev.boostOn"));
  };
  // v7: "someone took part of your area" opens here with the spot
  const retake = params.get("retake");
  const retakeBy = params.get("by");
  const [retakeOpen, setRetakeOpen] = useState(Boolean(retake));
  useEffect(() => {
    if (!retake) return;
    const [lat, lng] = retake.split(",").map(Number);
    if (Number.isFinite(lat) && Number.isFinite(lng)) setFocus({ point: { lat, lng }, zoom: 16, key: `rt${retake}` });
  }, [retake]);

  // The loop closes on its own when the walker comes back to the start.
  useEffect(() => {
    if (gps.status === "tracking" && gps.loop.canAutoClose && !closing.current) void finish(false);
  }, [gps.loop.canAutoClose, gps.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const startCapture = () => {
    if (d?.night) { toast(t("tm.e.night"), "error"); return; }
    setSelected(null);
    setSheet(false);
    buzz(18);
    gps.start();
  };
  const startDemo = () => {
    // Walk next to someone else's area so the demo also shows taking ground from them.
    const other = d?.areas.find((a) => a.relation === "other")?.center;
    const c = other ?? here ?? d?.areas.find((a) => a.relation === "mine")?.center ?? { lat: 39.6542, lng: 66.9597 };
    const spot = other ? { lat: c.lat + 0.0006, lng: c.lng + 0.0036 } : { lat: c.lat + 0.0042, lng: c.lng - 0.0035 };
    setFocus({ point: spot, zoom: 15.2, key: `demo${Date.now()}` });
    setSelected(null);
    setSheet(false);
    gps.simulate(spot, 170);
  };
  async function finish(force: boolean) {
    if (closing.current) return;
    closing.current = true;
    setBusy(true);
    try {
      const before = areas.filter((a) => a.relation === "other");
      const opts = { forceClose: force, ...gps.fairplay() };
      // v12: no internet — the walk waits on the phone and goes by itself once the connection is back
      if (FIREBASE && typeof navigator !== "undefined" && !navigator.onLine) {
        savePendingWalk({ trace: gps.points, opts, at: Date.now() });
        gps.reset();
        toast(t("pw.saved"));
        return;
      }
      let r;
      try { r = await api.captureTerritory(gps.points, opts); } catch (e) {
        if (!isOfflineError(e)) throw e;
        savePendingWalk({ trace: gps.points, opts, at: Date.now() });
        gps.reset();
        toast(t("pw.saved"));
        return;
      }
      if (r.ok) {
        gps.reset();
        const pieces = r.takenFrom.length ? before.flatMap((a) => { const part = overlapShape(a.shape, r.shape); return part ? [{ shape: part, color: a.color }] : []; }) : [];
        if (pieces.length) setTaken(pieces);
        setFlash(r.shape);
        buzz(40);
        setShow({ r, data: { shape: r.shape, color: myColor, gainedM2: r.gainedM2, areaM2: r.areaM2, takenFrom: r.takenFrom, taken: pieces, revenge: r.revenge, flagsDown: r.flagsDown, fortsTaken: r.fortsTaken } });
        window.setTimeout(() => celebrate(null, r.takenFrom.length ? 200 : 140), 900);
      } else {
        setResult(r);
        if (r.error !== "not_closed") gps.reset();
        else gps.pause();
      }
    } catch (e) {
      toast(errText(e), "error");
    } finally {
      setBusy(false);
      closing.current = false;
    }
  }

  const monthEnd = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1);
  const daysLeft = Math.max(1, Math.ceil((monthEnd.getTime() - Date.now()) / 86_400_000));

  // v12: one card on the map at a time — the rest wait behind a small counter at the top (tap it for the next one)
  const noticeKeys = ([
    retake && retakeOpen && !capturing ? "retake" : null,
    reachable[0] ? "chest" : null,
    !capturing && !plan && d && d.revengeSpots[0] && rvHidden !== d.revengeSpots[0].until ? "revenge" : null,
  ].filter(Boolean) as string[]);
  const shownNotice = noticeKeys.includes(noticePick ?? "") ? noticePick! : noticeKeys[0] ?? null;
  const nextNotice = () => { const i = noticeKeys.indexOf(shownNotice ?? ""); setNoticePick(noticeKeys[(i + 1) % noticeKeys.length]); buzz(6); };
  const morePill = noticeKeys.length > 1 && !capturing ? (
    <button type="button" className="mapx-nq" onClick={nextNotice} aria-label={t("tm.moreNotices", { n: noticeKeys.length - 1 })} title={t("tm.moreNotices", { n: noticeKeys.length - 1 })}>
      <Icon name="bell" size={13} /><b className="num">+{noticeKeys.length - 1}</b>
    </button>
  ) : null;
  return (
    <div className="mapx" ref={rootRef} data-capturing={capturing || undefined}>
      <TerritoryMap
        areas={areas} missions={capturing ? [] : missions} me={here} trace={gps.points} flash={flash} taken={taken} myColor={myColor}
        hot={d?.hot && !capturing ? { point: d.hot.point, label: t("tm.hot", { n: d.hot.people }) } : null} focus={focus} selected={selected}
        onMission={(id) => { setSelected(id); setSheet(false); buzz(8); }}
        spawns={spawns} onSpawn={(id) => void openSpawn(id)}
        borders={borderLines} overlays={overlays} plan={plan} onTap={plan ? (p) => setPlan((x) => [...(x ?? []), p]) : null}
        done={capturing ? [] : done} onDone={(id) => setDoneSel(id)}
      />
      {/* v10: the live ticker */}
      {layers.feed && !capturing && d && d.feed.length > 0 && !plan && noticeKeys.length === 0 && !gps.problem && <FeedTicker items={d.feed} />}


      {/* v7: the nearest chest or event within reach, one big button (also while walking) */}
      {reachable[0] && (shownNotice === "chest" || capturing) && (
        <div className="mapx-chest" role="status">
          {reachable[0].event ? <span className="tm-spawn tm-event" data-kind={reachable[0].kind} aria-hidden="true"><Icon name="zap" size={16} /></span> : <ChestArt kind={reachable[0].kind} size={40} />}
          <span className="stack g4 grow" style={{ minWidth: 0 }}><strong>{reachable[0].event ? t(`mev.${reachable[0].kind}`) : t(`cs.${reachable[0].kind}`)}</strong><span className="t-small secondary">{t("cs.here")}</span></span>
          {morePill}
          <Button variant="primary" loading={acting === reachable[0].id} onClick={() => void openSpawn(reachable[0].id)}>{t("cs.open")}</Button>
        </div>
      )}
      {game.data?.boostUntil && <div className="mapx-boost"><BoostBar until={game.data.boostUntil} /></div>}
      {shownNotice === "retake" && (
        <div className="mapx-retake is-stack" role="alert">
          <div className="mapx-rt-head">
            <Icon name="flag" size={18} />
            <span className="stack g4 grow" style={{ minWidth: 0 }}><strong>{t("rtk.title")}</strong><span className="t-small">{t("rtk.body", { name: retakeBy ?? "—" })}</span></span>
            <button type="button" className="mapx-card-x" style={{ position: "static" }} onClick={() => setRetakeOpen(false)} aria-label={t("a.close")}><Icon name="x" size={16} /></button>
          </div>
          {(d?.me.canCapture || morePill) && (
            <div className="row g8">
              {d?.me.canCapture && <Button variant="primary" size="sm" icon="footprints" onClick={() => { setRetakeOpen(false); startCapture(); }}>{t("rtk.go")}</Button>}
              {morePill}
            </div>
          )}
        </div>
      )}
      {/* v12: revenge is a one-line chip (it no longer covers the top of the map) and can be put away */}
      {shownNotice === "revenge" && d && (
        <div className="mapx-retake mapx-revenge is-chip">
          <button type="button" className="mapx-rv-go" onClick={() => setFocus({ point: d.revengeSpots[0].point, zoom: 16.5, key: `rv${Date.now()}` })}
            title={t("tm.revengeBody", { by: d.revengeSpots[0].by, time: hhmm(Date.parse(d.revengeSpots[0].until) - Date.now()) })}>
            <Icon name="zap" size={16} />
            <strong>{t("tm.revengeTitle")}</strong>
            <span className="t-small secondary num">2× XP · {hhmm(Date.parse(d.revengeSpots[0].until) - Date.now())}</span>
          </button>
          {morePill}
          <button type="button" className="mapx-card-x" style={{ position: "static" }} onClick={() => setRvHidden(d.revengeSpots[0].until)} aria-label={t("a.close")}><Icon name="x" size={14} /></button>
        </div>
      )}
      {/* v10: planning a loop */}
      {plan && !capturing && (
        <div className="mapx-plan" role="region" aria-label={t("tm.plan")}>
          <div className="stack g4 grow" style={{ minWidth: 0 }}>
            <strong>{t("tm.plan")}</strong>
            <span className="t-small secondary">{planStat ? t("tm.planStat", { area: f.area(planStat.area), d: f.distance(planStat.len) }) : t("tm.planHint")}</span>
          </div>
          <div className="row g8">
            <button type="button" className="mapx-card-x" style={{ position: "static" }} disabled={!plan.length} onClick={() => setPlan((x) => (x ?? []).slice(0, -1))} aria-label={t("tm.planUndo")}><Icon name="arrowLeft" size={16} /></button>
            <button type="button" className="mapx-card-x" style={{ position: "static" }} onClick={() => setPlan(null)} aria-label={t("tm.planClose")}><Icon name="x" size={16} /></button>
          </div>
          {planStat && d?.me.canCapture && <Button variant="primary" block icon="footprints" disabled={d.night || d.me.capturesLeft === 0} onClick={() => { startCapture(); }}>{t("tm.planGo")}</Button>}
        </div>
      )}
      <QuizDialog quiz={quiz} onClose={() => setQuiz(null)} />

      {/* v10: the tools — one slim column on the right, so the map keeps the screen */}
      {!capturing && (
        <div className="mapx-tools" role="toolbar" aria-label={t("tm.title")}>
          <button type="button" className="mapx-tool" onClick={onList}><Icon name="list" size={20} /><span>{t("tm.listShort")}</span></button>
          <button type="button" className="mapx-tool" onClick={() => setFlagOpen(true)}><Icon name="flag" size={20} /><span>{t("tm.flag")}</span></button>
          <button type="button" className="mapx-tool" aria-pressed={Boolean(plan)} onClick={() => { setPlan((x) => (x ? null : [])); setSelected(null); setSheet(false); }}><Icon name="route" size={20} /><span>{t("tm.plan")}</span></button>
          <button type="button" className="mapx-tool" onClick={() => setLayersOpen(true)}><Icon name="layers" size={20} /><span>{t("tm.layers")}</span></button>
          <button type="button" className="mapx-tool" onClick={() => setMoreOpen(true)} aria-label={t("tm.more")}><Icon name="menu" size={20} /><span>{t("tm.more")}</span></button>
        </div>
      )}
      <button type="button" className="mapx-locate" aria-label={t("tm.locate")} onClick={() => { gps.locate(); if (here) setFocus({ point: here, zoom: 16, key: `me${Date.now()}` }); }}><Icon name="crosshair" size={20} /></button>

      {gps.problem && !capturing && <div className="mapx-alert" role="status"><Icon name="alert" size={16} />{t(`tm.g.${gps.problem}`)}</div>}

      {/* the panel: my standing, the big button, missions and the season */}
      {!capturing && (
        <aside className="mapx-panel" data-open={sheet || undefined} aria-label={t("tm.myArea")}>
          <button type="button" className="mapx-grip" {...sheetDrag} onClick={() => { if (!dragMoved.current) setSheet((x) => !x); }} aria-label={t("tm.myArea")} aria-expanded={sheet}><span /></button>
          {!d ? <div style={{ padding: 16 }}><Skeleton rows={3} /></div> : (
            <>
              {/* v10: the dock — what you hold and the one action, in a single row */}
              <div className="mapx-dock">
                <button type="button" className="mapx-dock-stat" onClick={() => setSheet((x) => !x)} aria-expanded={sheet}>
                  {d.me.areaM2 > 0
                    ? <strong className="mapx-area num">{f.area(d.me.areaM2)}</strong>
                    : <strong className="mapx-dock-none">{t("tm.noArea")}</strong>}
                  <span className="mapx-dock-meta">
                    {d.night
                      ? <span className="mapx-dock-night"><Icon name="moon" size={13} />{t("tm.night")}</span>
                      : d.me.ignored.length > 0
                      ? <span className="mapx-dock-warn"><Icon name="clock" size={13} />{t("tm.shrinking")}</span>
                      : <>{d.me.rank ? <span className="num">#{d.me.rank}/{d.me.of}</span> : null}{d.me.canCapture && <span className="num">{t("tm.leftShort", { n: d.me.capturesLeft })}</span>}</>}
                    {d.tier?.tier && <span className={`mapx-tier is-${d.tier.tier}`} title={`${t(`tm.tier.${d.tier.tier}`)} · ${t("tm.tierBody", { n: d.tier.n })}`} aria-label={t(`tm.tier.${d.tier.tier}`)}>{d.tier.n}×</span>}
                    {d.borders[0] && <span className="mapx-dock-border num" title={t("tm.border", { name: d.borders[0].name, sign: d.borders[0].pct >= 0 ? "+" : "−", pct: Math.abs(d.borders[0].pct) })}>⚔ {d.borders[0].name.split(" ")[0]} {d.borders[0].pct >= 0 ? "+" : "−"}{Math.abs(d.borders[0].pct)}%</span>}
                  </span>
                </button>
                {d.me.canCapture && (
                  <Button variant="primary" size="lg" icon={d.night ? "moon" : "footprints"} className="mapx-go btn-shine" disabled={d.me.capturesLeft === 0 || d.night} onClick={startCapture}>{t("tm.go")}</Button>
                )}
              </div>

              <div className="mapx-more stack g16">
              <span className="t-small secondary">{t("tm.season", { month: f.month(), n: daysLeft })}</span>
              {d.me.group && <Link href={`/app/groups/${d.me.group.id}`} className="row g8 t-small secondary mapx-group"><GroupMark name={d.me.group.name} color={d.me.group.color} size={20} />{t("tm.groupArea", { group: d.me.group.name, area: f.area(d.me.group.areaM2) })}{d.me.group.rank ? ` · #${d.me.group.rank}` : ""}</Link>}
              {d.night && <span className="t-small secondary row g8"><Icon name="moon" size={14} />{t("tm.nightBody")}</span>}
              {d.tier?.tier && <span className="row g8 t-small"><span className={`mapx-tier is-${d.tier.tier}`}>{t(`tm.tier.${d.tier.tier}`)}</span><span className="secondary">{t("tm.tierBody", { n: d.tier.n })}</span></span>}
              {d.borders.length > 0 && <span className="stack g4 t-small">{d.borders.slice(0, 3).map((b) => <span key={b.userId} className="mapx-dock-border">⚔ {t("tm.border", { name: b.name, sign: b.pct >= 0 ? "+" : "−", pct: Math.abs(b.pct) })}</span>)}</span>}
              {d.me.canCapture && d.me.capturesLeft === 0 && <span className="t-small muted">{t("tm.noCapturesLeft")}</span>}
              {d.me.canCapture && !FIREBASE && d.me.capturesLeft > 0 && <Button variant="ghost" size="sm" icon="play" className="mapx-demo" onClick={startDemo} title={t("tm.c.demoHint")}>{t("tm.c.demo")}</Button>}

              {d.defend.length > 0 && (
                <div className="mapx-warn is-defend">
                  <Icon name="shield" size={16} />
                  <span className="stack g4">
                    <strong className="t-small">{t("tm.defendTitle", { n: d.defend.length })}</strong>
                    <span className="t-small secondary">{t("tm.defendBody", { time: hhmm(Date.parse(d.defend[0].until) - Date.now()) })}</span>
                    <Link href="/app/map?view=list&tab=explore" className="chip">{t("tm.defend")}</Link>
                  </span>
                </div>
              )}
              {d.me.ignored.length > 0 && (
                <div className="mapx-warn">
                  <Icon name="clock" size={16} />
                  <span className="stack g4">
                    <strong className="t-small">{t("tm.warnTitle")}</strong>
                    <span className="t-small secondary">{d.me.ignored.some((x) => Date.parse(x.dueAt) <= Date.now()) ? t("tm.warnBody", { n: d.me.ignored.length }) : t("tm.warnSoon", { n: d.me.ignored.length })}</span>
                    <span className="row g8 wrap">{d.me.ignored.slice(0, 3).map((x) => <Link key={x.id} href={`/app/missions/${x.id}`} className="chip">{x.title}</Link>)}</span>
                  </span>
                </div>
              )}

              <div className="mapx-tabs" role="tablist">
                <button type="button" role="tab" aria-selected={tab === "missions"} onClick={() => setTab("missions")}>{t("tm.tabMissions")} <span className="t-meta">{d.missions.length}</span></button>
                <button type="button" role="tab" aria-selected={tab === "season"} onClick={() => setTab("season")}>{t("tm.tabSeason")}</button>
              </div>

              {tab === "missions" ? (
                d.missions.length === 0 ? <p className="t-small secondary" style={{ padding: "8px 4px" }}>{t("tm.noMissions")}</p> : (
                  <ul className="mapx-list">
                    {sorted.map((m, i) => (
                      <li key={m.id} style={{ ["--i" as string]: Math.min(i, 8) }}>
                        <button type="button" className="mapx-mission" data-on={m.id === selected || undefined} onClick={() => { setSelected(m.id); setSheet(false); if (m.coordinates) setFocus({ point: m.coordinates, key: m.id }); }}>
                          <span className={`mapx-cat cat-${m.category}`}><Icon name={CATEGORY_ICON[m.category]} size={16} /></span>
                          <span className="stack grow" style={{ minWidth: 0, textAlign: "left" }}>
                            <span className="clamp2" style={{ fontWeight: 500 }}>{m.title}</span>
                            <span className="t-small secondary truncate">
                              {m.firstLookUntil ? <span className="first-look">{t("tm.firstLook", { time: f.time(m.firstLookUntil) })}</span> : m.inMyArea ? <span className="in-area">{t("tm.inYourArea")}</span> : null}
                              {(m.firstLookUntil || m.inMyArea) ? " · " : ""}{here && m.coordinates ? t("tm.away", { d: f.distance(distanceM(here, m.coordinates)) }) : f.dayTime(m.date)}
                            </span>
                          </span>
                          <span className="t-small num" style={{ fontWeight: 500 }}>+{m.rewardXP} XP</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )
              ) : (
                <div className="stack g16">
                  <div className="row g8 wrap">
                    {d.me.captures > 0 && <Button icon="play" onClick={() => setReplay(true)}>{t("tl.open")}</Button>}
                    <Button icon="share" onClick={() => setShareOpen(true)}>{t("tm.shareSeason")}</Button>
                  </div>
                  {d.board.people.length === 0 ? <p className="t-small secondary">{t("tm.boardEmpty")}</p> : (
                    <>
                      <BoardList title={t("tm.people")} rows={d.board.people.map((p) => ({ id: p.id, name: p.name, area: p.areaM2, me: p.me, mark: <span className="map-tint" style={{ ["--tint" as string]: personColor(p.id, p.mapColor) }}><Avatar name={p.name} src={p.avatar} size={28} /></span> }))} />
                      {d.board.groups.length > 0 && <BoardList title={t("tm.groups")} rows={d.board.groups.map((g) => ({ id: g.id, name: g.name, area: g.areaM2, me: g.mine, mark: <GroupMark name={g.name} color={g.color} size={28} />, href: `/app/groups/${g.id}` }))} />}
                    </>
                  )}
                </div>
              )}

              <div className="mapx-legend t-small secondary">
                <span><i style={{ background: myColor }} />{t("tm.legendMine")}</span>
                {d.me.group && <span><i className="solid" />{t("tm.legendGroup")}</span>}
                <span><i className="dash" />{t("tm.legendOther")}</span>
              </div>
              </div>
            </>
          )}
        </aside>
      )}

      {/* the selected mission */}
      {sel && !capturing && (
        <div className="mapx-card" key={sel.id}>
          <button type="button" className="mapx-card-x" onClick={() => setSelected(null)} aria-label={t("a.close")}><Icon name="x" size={16} /></button>
          <span className={`tag cat-${sel.category}`}><span className="cat-dot" />{t(`cat.${sel.category}`)}</span>
          <strong className="t-h3" style={{ paddingRight: 28 }}>{sel.title}</strong>
          <span className="t-small secondary">{f.dayTime(sel.date)} · {sel.location}</span>
          {sel.firstLookUntil ? <span className="first-look t-small">{t("tm.firstLook", { time: f.time(sel.firstLookUntil) })}</span> : sel.inMyArea ? <span className="in-area t-small">{t("tm.inYourArea")}</span> : null}
          <div className="row between g8" style={{ marginTop: 4 }}>
            <span className="t-small num" style={{ fontWeight: 500 }}>+{sel.rewardXP} XP · +{sel.rewardPoints} Fixcoin</span>
            <Button variant="primary" size="sm" onClick={() => router.push(`/app/missions/${sel.id}`)}>{sel.joined ? t("tm.joined") : t("tm.open")}<Icon name="arrowRight" size={16} /></Button>
          </div>
        </div>
      )}

      {/* while walking */}
      {capturing && (
        <CaptureHud gps={gps} busy={busy} onFinish={() => finish(true)} onCancel={() => setConfirmCancel(true)} walkers={d?.walkers ?? []} partner={d?.myWalk?.partner ?? null} reload={q.reload} myId={me?.id ?? ""} />
      )}

      <Dialog open={heroOpen} onClose={() => setHeroOpen(false)} title={t("hero.title")}>
        {heroOpen && <HeroPicker onDone={() => setHeroOpen(false)} />}
      </Dialog>
      <Dialog open={flagOpen} onClose={() => setFlagOpen(false)} title={t("pf.title")}>
        {flagOpen && <PixelFlagEditor mine={d?.myFlag ?? me?.look?.pixel ?? null} group={d?.me.group ? { id: d.me.group.id, name: d.me.group.name, flag: d.groupFlag, leader: d.leader } : null} hasArea={(d?.me.areaM2 ?? 0) > 0} onDone={() => setFlagOpen(false)} />}
      </Dialog>
      <Dialog open={layersOpen} onClose={() => setLayersOpen(false)} title={t("tm.layers")}>
        <div className="stack g12">
          {(["borders", "missionFlags", "done", "feed"] as const).map((k) => <Checkbox key={k} checked={layers[k]} onChange={(v) => setLayer(k, v)}>{t(`tm.layer.${k}`)}</Checkbox>)}
        </div>
      </Dialog>
      <Dialog open={moreOpen} onClose={() => setMoreOpen(false)} title={t("tm.more")}>
        <div className="mapx-menu">
          <button type="button" onClick={() => { setMoreOpen(false); setHeroOpen(true); }}><Icon name="user" size={20} /><span className="stack"><b>{t("hero.title")}</b><small>{t("tm.more.hero")}</small></span></button>
          <Link href="/app/issues" onClick={() => setMoreOpen(false)}><Icon name="alert" size={20} /><span className="stack"><b>{t("iss.title")}</b><small>{t("iss.cardBody")}</small></span></Link>
          <Link href="/app/trees" onClick={() => setMoreOpen(false)}><Icon name="tree" size={20} /><span className="stack"><b>{t("tr2.title")}</b><small>{t("tr2.cardBody")}</small></span></Link>
          <Link href="/app/flags" onClick={() => setMoreOpen(false)}><Icon name="image" size={20} /><span className="stack"><b>{t("pf.galleryTitle")}</b><small>{t("tm.more.flags")}</small></span></Link>
          <Link href="/app/play" onClick={() => setMoreOpen(false)}><Icon name="gift" size={20} /><span className="stack"><b>{t("tm.more.play")}</b><small>{t("tm.more.playHint")}</small></span></Link>
          <button type="button" onClick={() => { setMoreOpen(false); setShareOpen(true); }}><Icon name="share" size={20} /><span className="stack"><b>{t("tm.shareSeason")}</b><small>{t("tm.more.share")}</small></span></button>
          <button type="button" onClick={() => { setMoreOpen(false); setIntro(true); }}><Icon name="info" size={20} /><span className="stack"><b>{t("tm.how")}</b><small>{t("tm.more.how")}</small></span></button>
        </div>
      </Dialog>
      <Dialog open={Boolean(doneItem)} onClose={() => setDoneSel(null)} title={doneItem?.title ?? ""}>
        {doneItem && (
          <div className="stack g12">
            <div className="ba-pair">
              <figure><img src={doneItem.before} alt="" /><figcaption className="t-meta">{t("ba.before")}</figcaption></figure>
              <figure><img src={doneItem.after} alt="" /><figcaption className="t-meta">{t("ba.after")}</figcaption></figure>
            </div>
            <span className="t-small secondary">{doneItem.person.name} · {f.date(doneItem.at)}</span>
          </div>
        )}
      </Dialog>
      <Dialog open={shareOpen} onClose={() => setShareOpen(false)} title={t("tm.shareSeason")}>
        {shareOpen && d && <SeasonShare areas={d.areas} name={me?.fullName ?? ""} myAreaM2={d.me.areaM2} rank={d.me.rank} of={d.me.of} color={myColor} />}
      </Dialog>
      <Dialog open={replay} onClose={() => setReplay(false)} title={t("tl.title")} wide>
        {replay && <SeasonReplay color={myColor} />}
      </Dialog>

      <Dialog open={confirmCancel} onClose={() => setConfirmCancel(false)} title={t("tm.c.cancel")} footer={<>
        <Button variant="ghost" onClick={() => setConfirmCancel(false)}>{t("tm.e.keep")}</Button>
        <Button variant="danger" onClick={() => { setConfirmCancel(false); gps.reset(); }}>{t("tm.c.cancel")}</Button>
      </>}><p className="secondary">{t("tm.c.cancelQ")}</p></Dialog>

      <Dialog open={Boolean(result)} onClose={() => setResult(null)} title={result?.ok ? t("tm.r.title") : t("tm.e.title")} footer={result?.ok ? <>
        <Button variant="ghost" onClick={() => setResult(null)}>{t("a.close")}</Button>
        <Button variant="primary" onClick={() => { setResult(null); setTab("missions"); setSheet(true); }}>{t("tm.r.see")}</Button>
      </> : <>
        {result && !result.ok && result.error === "not_closed" ? <Button variant="primary" onClick={() => { setResult(null); gps.resume(); }}>{t("tm.e.keep")}</Button> : <Button variant="primary" onClick={() => setResult(null)}>{t("a.close")}</Button>}
      </>}>
        {result?.ok ? (
          <div className="stack g12 capture-result">
            <span className="capture-big num">{t("tm.r.gained", { area: f.area(result.gainedM2) })}</span>
            <span className="secondary">{t("tm.r.total", { area: f.area(result.areaM2) })}</span>
            {result.takenFrom.map((x) => <span key={x.name} className="row g8 t-small"><Icon name="zap" size={14} style={{ color: "var(--warn)" }} />{t("tm.r.taken", { name: x.name, area: f.area(x.areaM2) })}</span>)}
            {result.takenFrom.length > 0 && <span className="row g8 t-small secondary"><Icon name="clock" size={14} />{t("tm.r.protect")}</span>}
            {result.revenge && <span className="row g8 t-small capture-revenge"><Icon name="zap" size={14} />{t("tm.r.revenge")}</span>}
            {result.duo && <span className="row g8 t-small"><Icon name="users" size={14} />{t("tm.r.duo", { name: result.duo })}</span>}
            {result.flagsDown.length > 0 && <span className="row g8 t-small"><Icon name="flag" size={14} style={{ color: "var(--coral, #ef4444)" }} />{t("tm.r.flagsDown", { names: result.flagsDown.join(", ") })}</span>}
            {result.fortsHeld.length > 0 && <span className="row g8 t-small"><Icon name="shield" size={14} />{t("tm.r.fortHeld", { names: result.fortsHeld.join(", ") })}</span>}
            {result.fortsTaken.length > 0 && <span className="row g8 t-small"><Icon name="shield" size={14} />{t("tm.r.fortTaken", { names: result.fortsTaken.join(", ") })}</span>}
            {result.neighbors.slice(0, 2).map((n) => <span key={n.name} className="row g8 t-small">⚔ {t("tm.r.neighbor", { name: n.name, sign: n.pct >= 0 ? "+" : "−", pct: Math.abs(n.pct) })}</span>)}
            <span className="row g8 t-small"><Icon name="flag" size={14} />{result.missionsInside ? t("tm.r.missions", { n: result.missionsInside }) : t("tm.r.noMissions")}</span>
          </div>
        ) : result ? (
          <div className="stack g12">
            <p className="secondary">{t(`tm.e.${result.error}`, { d: f.distance(result.toStartM ?? 0) })}</p>
            {/* v12: why a walk was not counted, in plain words — so an honest player knows what happened */}
            {result.reasons && result.reasons.length > 0 && (
              <ul className="fp-why">
                {result.reasons.map((r) => <li key={r}><Icon name="alert" size={15} /><span>{t(`fp.why.${r}`)}</span></li>)}
              </ul>
            )}
            {result.reasons && result.reasons.length > 0 && <p className="t-small muted">{t("fp.why.tip")}</p>}
          </div>
        ) : null}
      </Dialog>

      {show && <CaptureShow data={show.data} onDone={() => { const r = show.r; setShow(null); setResult(r); }} />}
      <MapTutorial open={intro} onClose={() => { setIntro(false); try { localStorage.setItem(INTRO_KEY, "1"); } catch { /* ignore */ } }} />
      {me === null && null}
    </div>
  );
}

/** v12: the territory game in four cards, one at a time — walk a loop, fly a flag, take it back, the rules. */
const TUTORIAL: { icon: Parameters<typeof Icon>[0]["name"] }[] = [
  { icon: "footprints" }, { icon: "flag" }, { icon: "zap" }, { icon: "shield" },
];
function MapTutorial({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const [i, setI] = useState(0);
  useEffect(() => { if (open) setI(0); }, [open]);
  const last = i === TUTORIAL.length - 1;
  const c = TUTORIAL[i];
  return (
    <Dialog open={open} onClose={onClose} title={t("tut.title")} footer={
      <div className="row between g8" style={{ width: "100%" }}>
        {i > 0 ? <Button variant="ghost" onClick={() => setI(i - 1)}>{t("tut.back")}</Button> : <Button variant="ghost" onClick={onClose}>{t("tut.skip")}</Button>}
        <Button variant="primary" icon={last ? "check" : undefined} onClick={() => (last ? onClose() : setI(i + 1))}>{last ? t("tm.h.ok") : t("tut.next")}</Button>
      </div>
    }>
      <div className="tut" key={i}>
        <div className="tut-art" aria-hidden><span className="tut-orb"><Icon name={c.icon} size={52} /></span></div>
        <h3 className="t-h3">{t(`tut.${i + 1}t`)}</h3>
        <p className="secondary">{t(`tut.${i + 1}b`)}</p>
        <ul className="tut-points">
          {[1, 2].map((n) => <li key={n}><Icon name="check" size={14} /><span>{t(`tut.${i + 1}p${n}`)}</span></li>)}
        </ul>
        <div className="tut-dots" role="tablist" aria-label={t("tut.title")}>
          {TUTORIAL.map((_, k) => <button key={k} type="button" role="tab" aria-selected={k === i} aria-label={`${k + 1}/${TUTORIAL.length}`} onClick={() => setI(k)} />)}
        </div>
      </div>
    </Dialog>
  );
}

/** v10: what just happened on the map, one line at a time. */
function FeedTicker({ items }: { items: { id: string; kind: string; name: string; areaM2: number; at: string; color: string | null }[] }) {
  const { t } = useI18n();
  const f = useFmt();
  const [i, setI] = useState(0);
  useEffect(() => { const id = window.setInterval(() => setI((n) => n + 1), 4500); return () => window.clearInterval(id); }, []);
  const e = items[i % items.length];
  if (!e) return null;
  const mins = Math.max(1, Math.round((Date.now() - Date.parse(e.at)) / 60_000));
  return (
    <div className="mapx-ticker" role="status" aria-live="polite" key={e.id}>
      <i style={{ background: e.color ?? "var(--accent)" }} />
      <span className="truncate">{t(`tm.feed.${e.kind}`, { name: e.name.split(" ")[0], area: f.area(e.areaM2) })}</span>
      <span className="t-meta">{t("tm.ago", { n: mins })}</span>
    </div>
  );
}

function CaptureHud({ gps, busy, onFinish, onCancel, walkers, partner, reload, myId }: {
  gps: ReturnType<typeof useTracker>; busy: boolean; onFinish: () => void; onCancel: () => void;
  walkers: { id: string; name: string; point: GeoPoint; partner: string | null }[]; partner: string | null; reload: () => void; myId: string;
}) {
  const { t } = useI18n();
  const f = useFmt();
  const toast = useToast();
  const errText = useErrorText();
  const [, tick] = useState(0);
  useEffect(() => { const id = window.setInterval(() => tick((n) => n + 1), 1000); return () => window.clearInterval(id); }, []);
  // v10: offline notice, power saver, walking together
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const on = () => setOnline(navigator.onLine);
    on();
    window.addEventListener("online", on); window.addEventListener("offline", on);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", on); };
  }, []);
  const [saver, setSaver] = useState(false);
  const [duoOpen, setDuoOpen] = useState(false);
  const nearby = walkers.filter((w) => gps.me && distanceM(gps.me, w.point) < 600);
  const asking = walkers.find((w) => w.partner === myId && w.id !== partner) ?? null;
  const mate = partner ? walkers.find((w) => w.id === partner) ?? null : null;
  const pickDuo = async (id: string | null) => {
    try { await api.walkWith(id); reload(); setDuoOpen(false); } catch (e) { toast(errText(e), "error"); }
  };
  const secs = gps.elapsedSec();
  const { loop, stats } = gps;
  const toStart = loop.toStartM;
  const goingBack = loop.pathM >= TERRITORY.minPathM;
  const phase = gps.points.length < 2 ? "wait" : loop.canFinish ? "close" : goingBack && toStart != null ? "back" : "walk";
  const hint = phase === "wait" ? t("tm.c.waiting") : phase === "close" ? t("tm.c.hintClose") : phase === "back" ? t("tm.c.hintBack", { d: f.distance(toStart ?? 0) }) : t("tm.c.hintWalk");
  // progress: path toward the minimum, then closing the gap
  const progress = !goingBack ? Math.min(0.5, (loop.pathM / TERRITORY.minPathM) * 0.5) : toStart == null ? 0.5 : 0.5 + 0.5 * Math.max(0, Math.min(1, 1 - (toStart - TERRITORY.autoCloseM) / 400));
  return (
    <>
      <div className="hud" role="status" aria-live="polite">
        <div className="hud-ring" style={{ ["--p" as string]: progress }}>
          <svg viewBox="0 0 44 44" aria-hidden><circle cx="22" cy="22" r="19" /><circle cx="22" cy="22" r="19" pathLength={1} className="hud-ring-on" /></svg>
          <Icon name="footprints" size={18} />
        </div>
        <div className="hud-cells">
          <span><span className="t-meta">{t("tm.c.time")}</span><strong className="num">{f.clock(secs)}</strong></span>
          <span><span className="t-meta">{t("tm.c.distance")}</span><strong className="num">{f.distance(stats.distanceM)}</strong></span>
          <span><span className="t-meta">{t("tm.c.toStart")}</span><strong className="num">{toStart == null ? "—" : f.distance(toStart)}</strong></span>
        </div>
      </div>
      <div className="hud-hint" data-ready={loop.canFinish || undefined} key={phase}>{hint}</div>
      {!online && <div className="hud-offline" role="status"><Icon name="alert" size={14} />{t("tm.offline")}</div>}
      <div className="hud-side">
        <button type="button" className="mapx-tool" onClick={() => setSaver(true)}><Icon name="moon" size={18} /><span>{t("tm.saver")}</span></button>
        <button type="button" className="mapx-tool" aria-pressed={Boolean(mate)} onClick={() => setDuoOpen(true)}><Icon name="users" size={18} /><span>{t("tm.duo")}</span></button>
      </div>
      {mate && <div className="hud-duo t-small">{mate.partner ? t("tm.duoWith", { name: mate.name.split(" ")[0] }) : t("tm.duoWait", { name: mate.name.split(" ")[0] })}</div>}
      {saver && (
        <button type="button" className="hud-saver" onClick={() => setSaver(false)} aria-label={t("tm.saverOn")}>
          <span className="num hud-saver-big">{f.distance(stats.distanceM)}</span>
          <span className="num">{f.clock(secs)} · {toStart == null ? "—" : f.distance(toStart)}</span>
          <span className="t-small">{hint}</span>
          <span className="t-meta">{t("tm.saverOn")}</span>
        </button>
      )}
      <Dialog open={duoOpen} onClose={() => setDuoOpen(false)} title={t("tm.duo")}>
        <div className="stack g8">
          {asking && <p className="t-small">{t("tm.duoAsks", { name: asking.name })}</p>}
          {nearby.length === 0 ? <p className="t-small secondary">{t("tm.duoNone")}</p> : nearby.map((w) => (
            <Button key={w.id} variant={partner === w.id ? "primary" : "secondary"} icon="users" onClick={() => void pickDuo(w.id)}>{t("tm.duoPick", { name: w.name })}</Button>
          ))}
          {partner && <Button variant="ghost" onClick={() => void pickDuo(null)}>{t("tm.duoStop")}</Button>}
        </div>
      </Dialog>
      {stats.droppedFast > 2 && <div className="mapx-alert" style={{ top: 168 }}><Icon name="alert" size={16} />{t("tm.c.fast", { n: stats.droppedFast })}</div>}
      <div className="hud-bar">
        <span className="t-small secondary row g8">{gps.awake ? <><Icon name="sun" size={14} />{t("tm.c.awake")}</> : t("tm.c.keepOpen")}</span>
        <div className="row g8">
          <Button variant="ghost" onClick={onCancel}>{t("tm.c.cancel")}</Button>
          {gps.status === "tracking"
            ? <Button variant="secondary" icon="pause" onClick={gps.pause}>{t("tm.c.pause")}</Button>
            : <Button variant="secondary" icon="play" onClick={gps.resume}>{t("tm.c.resume")}</Button>}
          <Button variant="primary" icon="check" loading={busy} disabled={!loop.canFinish} onClick={onFinish} className={loop.canFinish ? "hud-go" : undefined}>{t("tm.c.finish")}</Button>
        </div>
      </div>
    </>
  );
}

function BoardList({ title, rows }: { title: string; rows: { id: string; name: string; area: number; me: boolean; mark: React.ReactNode; href?: string }[] }) {
  const f = useFmt();
  const max = Math.max(...rows.map((r) => r.area), 1);
  return (
    <section className="stack g8">
      <h3 className="t-small secondary">{title}</h3>
      <ol className="board-mini">
        {rows.map((r, i) => {
          const body = (
            <>
              <span className="num t-meta" style={{ width: 16 }}>{i + 1}</span>
              {r.mark}
              <span className="stack grow" style={{ minWidth: 0 }}>
                <span className="truncate" style={{ fontWeight: r.me ? 600 : 500 }}>{r.name}</span>
                <span className="board-bar"><span style={{ ["--w" as string]: r.area / max, ["--i" as string]: i }} /></span>
              </span>
              <span className="t-small num">{f.area(r.area)}</span>
            </>
          );
          return <li key={r.id} data-me={r.me || undefined}>{r.href ? <Link href={r.href} className="row g12">{body}</Link> : <span className="row g12">{body}</span>}</li>;
        })}
      </ol>
    </section>
  );
}

export default function MapPage() {
  return <Suspense fallback={null}><MapMenu /></Suspense>;
}
