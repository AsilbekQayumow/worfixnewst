"use client";
import { useMemo, useRef, useState } from "react";
import { boxOf, ICON_GROUPS, ICON_PATHS, shrinkImage } from "@/lib/cards/render";
import { DESIGNS, fromChannelCard, POOL_KEYS, POOL_LABEL, poolSize, cardPicture } from "@/lib/cards/templates";
import {
  BRAND, FONTS, SIZES, layerLabel, newIcon, newImage, newLogo, newShape, newText, uid,
  type CardDoc, type FontKey, type Grad, type IconLayer, type ImageLayer, type Layer, type ShapeKind, type ShapeLayer, type TextLayer,
} from "@/lib/cards/types";
import { Btn, ColorField, Field, NumInput, Section, Seg, Slider, Toggle } from "./ui";

export interface Ctx {
  doc: CardDoc;
  set(fn: (d: CardDoc) => CardDoc, key?: string): void;
  selId: string | null;
  select(id: string | null): void;
  patch(id: string, p: Partial<Layer>, key?: string): void;
  add(l: Layer): void;
  toast(msg: string): void;
  focusText(): void;
}
const sel = (c: Ctx) => c.doc.layers.find((l) => l.id === c.selId) ?? null;

/* ───────────── add ───────────── */
const SHAPES: { k: ShapeKind; t: string }[] = [{ k: "rect", t: "Kvadrat" }, { k: "ellipse", t: "Doira" }, { k: "triangle", t: "Uchburchak" }, { k: "star", t: "Yulduz" }, { k: "heart", t: "Yurak" }, { k: "line", t: "Chiziq" }];
const EMOJI = "🌿 🌳 🌱 ♻️ 💧 🐾 📚 ❤️ 🤝 🎉 🏆 ⭐ 🔥 ☀️ 🌍 🚮 🧤 🧺 🦺 🐶 🐱 👏 🙌 💚 ✅ 📍 🗓 👥".split(" ");

export function IconGrid({ onPick, current }: { onPick(name: string): void; current?: string }) {
  const [q, setQ] = useState("");
  const [g, setG] = useState(0);
  const names = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? Object.keys(ICON_PATHS).filter((n) => n.includes(t)) : ICON_GROUPS[g].icons;
  }, [q, g]);
  return (
    <div>
      <input className="ce-input" placeholder="Ikonka qidirish (inglizcha: leaf, heart…)" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Ikonka qidirish" />
      {!q && <div className="ce-chips">{ICON_GROUPS.map((x, i) => <button key={x.name} type="button" className={i === g ? "on" : ""} onClick={() => setG(i)}>{x.name}</button>)}</div>}
      <div className="ce-icons">
        {names.map((n) => <button key={n} type="button" title={n} className={n === current ? "on" : ""} onClick={() => onPick(n)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={ICON_PATHS[n]} /></svg></button>)}
        {!names.length && <p className="ce-hint">Topilmadi</p>}
      </div>
    </div>
  );
}

export function AddPanel(c: Ctx) {
  const file = useRef<HTMLInputElement>(null);
  const upload = async (f: File | undefined) => {
    if (!f) return;
    if (c.doc.layers.filter((l) => l.type === "image").length >= 3) { c.toast("Bitta kartada 3 tagacha rasm bo‘ladi."); return; }
    try {
      const { src, w, h } = await shrinkImage(f);
      const k = Math.min(1, (c.doc.w * 0.6) / w, (c.doc.h * 0.7) / h);
      const l = newImage(src, Math.round(w * k), Math.round(h * k), { x: Math.round((c.doc.w - w * k) / 2), y: Math.round((c.doc.h - h * k) / 2) });
      c.add(l);
    } catch { c.toast("Rasmni o‘qib bo‘lmadi."); }
  };
  const mid = { x: Math.round(c.doc.w / 2), y: Math.round(c.doc.h / 2) };
  return (
    <div>
      <Section title="Matn">
        <div className="ce-grid2">
          <Btn onClick={() => { c.add(newText("Sarlavha", { x: 96, y: mid.y - 60, w: c.doc.w - 192, size: 96, weight: 900 })); c.focusText(); }}>Sarlavha</Btn>
          <Btn onClick={() => { c.add(newText("Oddiy matn yozing", { x: 96, y: mid.y, w: c.doc.w - 192, size: 48, weight: 600 })); c.focusText(); }}>Oddiy matn</Btn>
          <Btn onClick={() => { c.add(newText("Kichik izoh", { x: 96, y: mid.y, w: c.doc.w - 192, size: 30, weight: 500, opacity: 0.85 })); c.focusText(); }}>Kichik izoh</Btn>
          <Btn onClick={() => { c.add(newText("Tugma", { x: mid.x - 200, y: mid.y, w: 400, size: 40, weight: 800, color: "#086B2E", align: "center", box: { color: "#ffffff", padX: 40, padY: 20, radius: 60 } })); c.focusText(); }}>Tugma</Btn>
        </div>
      </Section>
      <Section title="Shakl">
        <div className="ce-grid3">{SHAPES.map((s) => <Btn key={s.k} onClick={() => c.add(newShape(s.k, { x: mid.x - 150, y: s.k === "line" ? mid.y : mid.y - 150, w: s.k === "line" ? 400 : 300, h: s.k === "line" ? 12 : 300, fill: "#ffffff" }))}>{s.t}</Btn>)}</div>
      </Section>
      <Section title="Rasm va logo">
        <div className="ce-grid2">
          <Btn onClick={() => file.current?.click()}>Rasm yuklash</Btn>
          <Btn onClick={() => c.add(newLogo({ x: mid.x - 42, y: mid.y - 42 }))}>WORFIX logosi</Btn>
        </div>
        <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
      </Section>
      <Section title="Ikonka"><IconGrid onPick={(n) => c.add(newIcon(n, { x: mid.x - 150, y: mid.y - 150, w: 300, h: 300 }))} /></Section>
      <Section title="Emoji">
        <div className="ce-emoji">{EMOJI.map((e) => <button key={e} type="button" onClick={() => c.add(newText(e, { x: mid.x - 100, y: mid.y - 100, w: 200, size: 160, weight: 400, align: "center" }))}>{e}</button>)}</div>
      </Section>
    </div>
  );
}

/* ───────────── background ───────────── */
const BG_GRADS: [string, string][] = [["#086B2E", "#4DAA27"], ["#064d21", "#4DAA27"], ["#0b6b34", "#a3e635"], ["#0e1915", "#086B2E"], ["#14532d", "#14b8a6"], ["#f4f8f1", "#d9f99d"], ["#facc15", "#f59e0b"], ["#1f2937", "#0e1915"]];
export function BackgroundPanel(c: Ctx) {
  const bg = c.doc.bg;
  const file = useRef<HTMLInputElement>(null);
  const up = (p: Partial<typeof bg>, key = "bg") => c.set((d) => ({ ...d, bg: { ...d.bg, ...p } }), key);
  const upG = (p: Partial<Grad>) => up({ grad: { ...bg.grad, ...p }, color: p.from ?? bg.color }, "bg:grad");
  return (
    <div>
      <Section title="Fon turi">
        <Seg value={bg.kind} onChange={(kind) => up({ kind })} options={[{ v: "solid", t: "Bir rang" }, { v: "linear", t: "Gradient" }, { v: "radial", t: "Doira" }]} />
        {bg.kind === "solid" ? <ColorField label="Rang" value={bg.color} onChange={(color) => up({ color, grad: { ...bg.grad, from: color } }, "bg:color")} /> : (
          <>
            <ColorField label="Boshlanish rangi" value={bg.grad.from} onChange={(from) => upG({ from })} />
            <ColorField label="Tugash rangi" value={bg.grad.to} onChange={(to) => upG({ to })} />
            {bg.kind === "linear" && <Slider label="Burchak" value={bg.grad.angle} min={0} max={360} unit="°" onChange={(angle) => upG({ angle })} />}
            <div className="ce-grads">{BG_GRADS.map(([a, b]) => <button key={a + b} type="button" aria-label={`Gradient ${a} ${b}`} style={{ background: `linear-gradient(135deg,${a},${b})` }} onClick={() => up({ grad: { ...bg.grad, from: a, to: b }, color: a })} />)}</div>
          </>
        )}
      </Section>
      <Section title="Fon rasmi">
        <div className="ce-grid2">
          <Btn onClick={() => file.current?.click()}>{bg.image ? "Almashtirish" : "Rasm tanlash"}</Btn>
          {bg.image && <Btn kind="danger" onClick={() => up({ image: null })}>Olib tashlash</Btn>}
        </div>
        <input ref={file} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; try { up({ image: (await shrinkImage(f, 1280, 0.8)).src }); } catch { c.toast("Rasmni o‘qib bo‘lmadi."); } }} />
        <ColorField label="Qoplama (matn o‘qilishi uchun)" value={bg.overlay.color} swatches={["#000000", "#0e1915", "#086B2E", "#ffffff"]} onChange={(color) => up({ overlay: { ...bg.overlay, color } }, "bg:ov")} />
        <Slider label="Qoplama zichligi" value={Math.round(bg.overlay.opacity * 100)} min={0} max={90} unit="%" onChange={(v) => up({ overlay: { ...bg.overlay, opacity: v / 100 } }, "bg:ovo")} />
      </Section>
    </div>
  );
}

/* ───────────── layers ───────────── */
export function LayersPanel(c: Ctx) {
  const list = [...c.doc.layers].reverse();
  const move = (id: string, dir: -1 | 1) => c.set((d) => {
    const i = d.layers.findIndex((l) => l.id === id), j = i + dir;
    if (i < 0 || j < 0 || j >= d.layers.length) return d;
    const a = [...d.layers]; [a[i], a[j]] = [a[j], a[i]]; return { ...d, layers: a };
  });
  if (!list.length) return <p className="ce-hint">Hali qatlam yo‘q. «Qo‘shish» bo‘limidan matn, ikonka yoki rasm qo‘shing.</p>;
  return (
    <ul className="ce-layers">
      {list.map((l) => (
        <li key={l.id} className={l.id === c.selId ? "on" : ""}>
          <button type="button" className="ce-lname" onClick={() => c.select(l.id)}>{l.hidden ? "🚫 " : l.locked ? "🔒 " : ""}{layerLabel(l)}</button>
          <button type="button" aria-label="Ko‘rsatish/yashirish" title="Ko‘rsatish/yashirish" onClick={() => c.patch(l.id, { hidden: !l.hidden })}>{l.hidden ? "◌" : "👁"}</button>
          <button type="button" aria-label="Yuqoriga" title="Yuqoriga" onClick={() => move(l.id, 1)}>↑</button>
          <button type="button" aria-label="Pastga" title="Pastga" onClick={() => move(l.id, -1)}>↓</button>
        </li>
      ))}
    </ul>
  );
}

/* ───────────── inspector ───────────── */
const FONT_KEYS = Object.keys(FONTS) as FontKey[];
function TextProps({ l, c }: { l: TextLayer; c: Ctx }) {
  const p = (x: Partial<TextLayer>) => c.patch(l.id, x as Partial<Layer>, `t:${l.id}:${Object.keys(x)[0]}`);
  return (
    <>
      <Section title="Matn">
        <textarea id="ce-text-input" className="ce-input ce-area" value={l.text} rows={3} onChange={(e) => p({ text: e.target.value })} aria-label="Matn" />
        <div className="ce-chips">{FONT_KEYS.map((k) => <button key={k} type="button" className={k === l.font ? "on" : ""} style={{ fontFamily: FONTS[k].css }} onClick={() => p({ font: k })}>{FONTS[k].label}</button>)}</div>
        <Slider label="O‘lcham" value={l.size} min={8} max={400} unit="px" onChange={(size) => p({ size })} />
        <Seg label="Qalinlik" value={l.weight} onChange={(weight) => p({ weight })} options={[{ v: 400, t: "Oddiy" }, { v: 600, t: "Yarim" }, { v: 800, t: "Qalin" }, { v: 900, t: "Juda" }]} />
        <div className="ce-grid3">
          <Toggle label="Qiya" on={l.italic} onChange={(italic) => p({ italic })} />
          <Toggle label="Tagiga chiz" on={l.underline} onChange={(underline) => p({ underline })} />
          <Toggle label="KATTA" on={l.upper} onChange={(upper) => p({ upper })} />
        </div>
        <Seg label="Tekislash" value={l.align} onChange={(align) => p({ align })} options={[{ v: "left", t: "⇤ Chap" }, { v: "center", t: "↔ O‘rta" }, { v: "right", t: "O‘ng ⇥" }]} />
        <Slider label="Qator oralig‘i" value={l.lineHeight} min={0.8} max={2} step={0.02} onChange={(lineHeight) => p({ lineHeight })} />
        <Slider label="Harf oralig‘i" value={l.spacing} min={-5} max={30} step={0.5} onChange={(spacing) => p({ spacing })} />
        <ColorField label="Rang" value={l.color} onChange={(color) => p({ color })} />
      </Section>
      <Section title="Chiziq va fon">
        <Toggle label="Matn atrofida chiziq" on={Boolean(l.stroke)} onChange={(on) => p({ stroke: on ? { color: "#0e1915", width: 4 } : null })} />
        {l.stroke && <><ColorField label="Chiziq rangi" value={l.stroke.color} onChange={(color) => p({ stroke: { ...l.stroke!, color } })} /><Slider label="Chiziq qalinligi" value={l.stroke.width} min={1} max={20} onChange={(width) => p({ stroke: { ...l.stroke!, width } })} /></>}
        <Toggle label="Matn orqasida taxta" on={Boolean(l.box)} onChange={(on) => p({ box: on ? { color: "#ffffff", padX: 36, padY: 18, radius: 40 } : null })} />
        {l.box && <><ColorField label="Taxta rangi" value={l.box.color} onChange={(color) => p({ box: { ...l.box!, color } })} /><Slider label="Yon bo‘sh joy" value={l.box.padX} min={0} max={120} onChange={(padX) => p({ box: { ...l.box!, padX } })} /><Slider label="Tepa-past bo‘sh joy" value={l.box.padY} min={0} max={120} onChange={(padY) => p({ box: { ...l.box!, padY } })} /><Slider label="Yumaloqlik" value={l.box.radius} min={0} max={120} onChange={(radius) => p({ box: { ...l.box!, radius } })} /></>}
      </Section>
    </>
  );
}
function ShapeProps({ l, c }: { l: ShapeLayer; c: Ctx }) {
  const p = (x: Partial<ShapeLayer>) => c.patch(l.id, x as Partial<Layer>, `s:${l.id}:${Object.keys(x)[0]}`);
  const kind = l.fill === null ? "none" : typeof l.fill === "string" ? "solid" : "grad";
  const g = typeof l.fill === "object" && l.fill ? l.fill : { angle: 135, from: "#086B2E", to: "#4DAA27" };
  return (
    <Section title="Shakl">
      <div className="ce-chips">{SHAPES.map((s) => <button key={s.k} type="button" className={s.k === l.shape ? "on" : ""} onClick={() => p({ shape: s.k })}>{s.t}</button>)}</div>
      <Seg label="To‘ldirish" value={kind} onChange={(k) => p({ fill: k === "none" ? null : k === "solid" ? (typeof l.fill === "string" ? l.fill : g.from) : g })} options={[{ v: "solid", t: "Rang" }, { v: "grad", t: "Gradient" }, { v: "none", t: "Yo‘q" }]} />
      {kind === "solid" && <ColorField label="Rang" value={l.fill as string} onChange={(fill) => p({ fill })} />}
      {kind === "grad" && <><ColorField label="Boshlanish" value={g.from} onChange={(from) => p({ fill: { ...g, from } })} /><ColorField label="Tugash" value={g.to} onChange={(to) => p({ fill: { ...g, to } })} /><Slider label="Burchak" value={g.angle} min={0} max={360} unit="°" onChange={(angle) => p({ fill: { ...g, angle } })} /></>}
      <Toggle label="Atrof chizig‘i" on={Boolean(l.stroke)} onChange={(on) => p({ stroke: on ? { color: "#ffffff", width: 6 } : null })} />
      {l.stroke && <><ColorField label="Chiziq rangi" value={l.stroke.color} onChange={(color) => p({ stroke: { ...l.stroke!, color } })} /><Slider label="Chiziq qalinligi" value={l.stroke.width} min={1} max={40} onChange={(width) => p({ stroke: { ...l.stroke!, width } })} /></>}
      {l.shape === "rect" && <Slider label="Burchak yumaloqligi" value={l.radius} min={0} max={300} onChange={(radius) => p({ radius })} />}
    </Section>
  );
}
function IconProps({ l, c }: { l: IconLayer; c: Ctx }) {
  const p = (x: Partial<IconLayer>) => c.patch(l.id, x as Partial<Layer>, `i:${l.id}:${Object.keys(x)[0]}`);
  return (
    <Section title="Ikonka">
      <ColorField label="Rang" value={l.color} onChange={(color) => p({ color })} />
      <Slider label="Chiziq qalinligi" value={l.strokeWidth} min={0.4} max={3} step={0.1} onChange={(strokeWidth) => p({ strokeWidth })} />
      <IconGrid current={l.icon} onPick={(icon) => p({ icon })} />
    </Section>
  );
}
function ImageProps({ l, c }: { l: ImageLayer; c: Ctx }) {
  const p = (x: Partial<ImageLayer>) => c.patch(l.id, x as Partial<Layer>, `m:${l.id}:${Object.keys(x)[0]}`);
  return (
    <Section title="Rasm">
      <Seg label="Joylashuv" value={l.fit} onChange={(fit) => p({ fit })} options={[{ v: "cover", t: "To‘ldirish" }, { v: "contain", t: "Sig‘dirish" }]} />
      <Slider label="Burchak yumaloqligi" value={l.radius} min={0} max={400} onChange={(radius) => p({ radius })} />
      <Toggle label="Ramka" on={Boolean(l.border)} onChange={(on) => p({ border: on ? { color: "#ffffff", width: 10 } : null })} />
      {l.border && <><ColorField label="Ramka rangi" value={l.border.color} onChange={(color) => p({ border: { ...l.border!, color } })} /><Slider label="Ramka qalinligi" value={l.border.width} min={1} max={60} onChange={(width) => p({ border: { ...l.border!, width } })} /></>}
      <Btn onClick={() => { c.set((d) => ({ ...d, bg: { ...d.bg, image: l.src }, layers: d.layers.filter((x) => x.id !== l.id) })); c.select(null); }}>Fon qilish</Btn>
    </Section>
  );
}

export function Inspector(c: Ctx) {
  const l = sel(c);
  if (!l) return <p className="ce-hint">Tahrirlash uchun kartadan yoki «Qatlamlar» ro‘yxatidan biror narsani tanlang.</p>;
  const p = (x: Partial<Layer>) => c.patch(l.id, x, `p:${l.id}:${Object.keys(x)[0]}`);
  const b = boxOf(l);
  const align = (a: "l" | "c" | "r" | "t" | "m" | "b") => p(a === "l" ? { x: 0 } : a === "c" ? { x: Math.round((c.doc.w - b.w) / 2) } : a === "r" ? { x: Math.round(c.doc.w - b.w) } : a === "t" ? { y: 0 } : a === "m" ? { y: Math.round((c.doc.h - b.h) / 2) } : { y: Math.round(c.doc.h - b.h) });
  const reorder = (to: "front" | "back") => c.set((d) => { const rest = d.layers.filter((x) => x.id !== l.id); return { ...d, layers: to === "front" ? [...rest, l] : [l, ...rest] }; });
  const dup = () => { const copy = { ...l, id: uid(), x: l.x + 30, y: l.y + 30 } as Layer; c.add(copy); };
  const del = () => { c.set((d) => ({ ...d, layers: d.layers.filter((x) => x.id !== l.id) })); c.select(null); };
  return (
    <div>
      <div className="ce-actions">
        <Btn onClick={dup} title="Nusxa">⧉ Nusxa</Btn>
        <Btn onClick={() => p({ locked: !l.locked })}>{l.locked ? "🔓 Ochish" : "🔒 Qulflash"}</Btn>
        <Btn onClick={() => reorder("front")} title="Eng oldinga">⤒ Oldinga</Btn>
        <Btn onClick={() => reorder("back")} title="Eng orqaga">⤓ Orqaga</Btn>
        <Btn kind="danger" onClick={del}>🗑 O‘chirish</Btn>
      </div>
      {l.type === "text" && <TextProps l={l} c={c} />}
      {l.type === "shape" && <ShapeProps l={l} c={c} />}
      {l.type === "icon" && <IconProps l={l} c={c} />}
      {l.type === "image" && <ImageProps l={l} c={c} />}
      {l.type === "logo" && <Section title="Logo"><Slider label="Burchak yumaloqligi" value={l.radius} min={0} max={200} onChange={(radius) => p({ radius })} /></Section>}
      <Section title="Joylashuv">
        <div className="ce-aligns">
          {([["l", "⇤"], ["c", "↔"], ["r", "⇥"], ["t", "⤒"], ["m", "↕"], ["b", "⤓"]] as const).map(([a, t]) => <button key={a} type="button" aria-label={`Tekislash ${a}`} onClick={() => align(a)}>{t}</button>)}
        </div>
        <div className="ce-nums">
          <NumInput label="X" value={l.x} onChange={(x) => p({ x })} /><NumInput label="Y" value={l.y} onChange={(y) => p({ y })} />
          <NumInput label="Eni" value={b.w} onChange={(w) => p({ w: Math.max(8, w) })} />
          {l.type !== "text" && <NumInput label="Bo‘yi" value={l.h} onChange={(h) => p({ h: Math.max(8, h) })} />}
        </div>
        <Slider label="Burish" value={l.rot} min={-180} max={180} unit="°" onChange={(rot) => p({ rot })} />
        <Slider label="Shaffoflik" value={Math.round(l.opacity * 100)} min={0} max={100} unit="%" onChange={(v) => p({ opacity: v / 100 })} />
      </Section>
      <Section title="Soya">
        <Toggle label="Soya" on={Boolean(l.shadow)} onChange={(on) => p({ shadow: on ? { color: "#00000066", blur: 24, dx: 0, dy: 10 } : null })} />
        {l.shadow && <>
          <ColorField label="Soya rangi" value={l.shadow.color.slice(0, 7)} swatches={["#000000", "#0e1915", "#086B2E", "#ffffff"]} onChange={(color) => p({ shadow: { ...l.shadow!, color: `${color}66` } })} />
          <Slider label="Xiralik" value={l.shadow.blur} min={0} max={80} onChange={(blur) => p({ shadow: { ...l.shadow!, blur } })} />
          <Slider label="Surilish ←→" value={l.shadow.dx} min={-60} max={60} onChange={(dx) => p({ shadow: { ...l.shadow!, dx } })} />
          <Slider label="Surilish ↑↓" value={l.shadow.dy} min={-60} max={60} onChange={(dy) => p({ shadow: { ...l.shadow!, dy } })} />
        </>}
      </Section>
    </div>
  );
}

/* ───────────── templates and size ───────────── */
export function TemplatesPanel(c: Ctx & { load(d: CardDoc, label: string): void }) {
  const [pool, setPool] = useState(POOL_KEYS[0]);
  return (
    <div>
      <Section title="Dizaynlar">
        <div className="ce-grid3">{DESIGNS.map((t) => <Btn key={t.key} onClick={() => c.load(t.build(), t.label)}>{t.label}</Btn>)}</div>
      </Section>
      <Section title="Kanal kartalari (tahrirlanadi)">
        <div className="ce-chips">{POOL_KEYS.map((k) => <button key={k} type="button" className={k === pool ? "on" : ""} onClick={() => setPool(k)}>{POOL_LABEL[k]}</button>)}</div>
        <div className="ce-thumbs">
          {Array.from({ length: poolSize(pool) }, (_, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <button key={i} type="button" onClick={() => c.load(fromChannelCard(pool, i), `${POOL_LABEL[pool]} ${i + 1}`)}><img src={cardPicture(pool, i)} alt={`${POOL_LABEL[pool]} ${i + 1}`} loading="lazy" /></button>
          ))}
        </div>
      </Section>
    </div>
  );
}
export function SizePanel(c: Ctx) {
  return (
    <Section title="Karta o‘lchami">
      <div className="ce-grid2">{SIZES.map((s) => <Btn key={s.key} kind={c.doc.w === s.w && c.doc.h === s.h ? "primary" : undefined} onClick={() => c.set((d) => ({ ...d, w: s.w, h: s.h }))}>{s.label}<small>{s.w}×{s.h}</small></Btn>)}</div>
      <p className="ce-hint">O‘lchamni o‘zgartirsangiz, qatlamlar joyida qoladi: kerak bo‘lsa qaytadan joylashtiring.</p>
    </Section>
  );
}
export { BRAND };
