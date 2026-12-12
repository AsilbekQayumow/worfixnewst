"use client";
import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";
import { boxOf, exportCard } from "@/lib/cards/render";
import { DESIGNS } from "@/lib/cards/templates";
import { uid, type CardDoc, type Layer } from "@/lib/cards/types";
import "./card-editor.css";
import { LibraryPanel, PostDialog, SaveDialog } from "./dialogs";
import { AddPanel, BackgroundPanel, Inspector, LayersPanel, SizePanel, TemplatesPanel, type Ctx } from "./panels";
import { Stage } from "./stage";
import { useHistory } from "./state";
import { buzz, callCards, confirmAsk, useTelegram } from "./tg";

type Tab = "add" | "edit" | "bg" | "layers" | "tpl" | "size" | "lib";
const TABS: { k: Tab; t: string }[] = [{ k: "add", t: "➕ Qo‘shish" }, { k: "edit", t: "✏️ Tahrir" }, { k: "bg", t: "🎨 Fon" }, { k: "layers", t: "☰ Qatlamlar" }, { k: "tpl", t: "🖼 Shablon" }, { k: "size", t: "📐 O‘lcham" }, { k: "lib", t: "📁 Kutubxona" }];
const DRAFT = "worfix.cards.draft";

export function CardEditor() {
  const { initData, inTelegram } = useTelegram();
  const h = useHistory(DESIGNS[1].build());
  const { doc, set } = h;
  const [selId, setSelId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("add");
  const [zoom, setZoom] = useState(1);
  const [name, setName] = useState("Yangi karta");
  const [cardId, setCardId] = useState<string | null>(null);
  const [toastMsg, setToast] = useState("");
  const [dlg, setDlg] = useState<null | { kind: "save" } | { kind: "post"; id: string | null; title: string }>(null);
  const [nonce, setNonce] = useState(0);
  const [channelOk, setChannelOk] = useState(false);
  const toastT = useRef<ReturnType<typeof setTimeout>>(undefined);
  const toast = useCallback((m: string) => { setToast(m); clearTimeout(toastT.current); toastT.current = setTimeout(() => setToast(""), 2600); }, []);

  // keep the work if Telegram reloads the page
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT);
      if (raw) { const s = JSON.parse(raw) as { doc: CardDoc; name: string; cardId: string | null }; if (s.doc?.v === 1 && Array.isArray(s.doc.layers)) { h.reset(s.doc); setName(s.name || "Yangi karta"); setCardId(s.cardId ?? null); setTab("edit"); } }
    } catch { /* ignore */ }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const t = setTimeout(() => { try { localStorage.setItem(DRAFT, JSON.stringify({ doc, name, cardId })); } catch { /* too big or private mode */ } }, 800);
    return () => clearTimeout(t);
  }, [doc, name, cardId]);
  useEffect(() => { if (initData) callCards<{ channel: boolean }>(initData, { action: "me" }).then((r) => setChannelOk(Boolean(r.channel))); }, [initData]);

  const patch = useCallback((id: string, p: Partial<Layer>, key?: string) => set((d) => ({ ...d, layers: d.layers.map((l) => (l.id === id ? ({ ...l, ...p } as Layer) : l)) }), key), [set]);
  const add = useCallback((l: Layer) => { set((d) => ({ ...d, layers: [...d.layers, l] })); setSelId(l.id); setTab("edit"); }, [set]);
  const focusText = useCallback(() => { setTab("edit"); setTimeout(() => { const el = document.getElementById("ce-text-input") as HTMLTextAreaElement | null; el?.focus(); el?.select(); }, 60); }, []);
  const load = useCallback((d: CardDoc, label: string) => { set(() => d); setSelId(null); setCardId(null); setName(label); setZoom(1); toast("Shablon yuklandi. Bekor qilish: ↶"); }, [set, toast]);
  const ctx: Ctx = { doc, set, selId, select: setSelId, patch, add, toast, focusText };

  // keyboard (desktop)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? h.redo() : h.undo(); return; }
      if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); h.redo(); return; }
      const l = doc.layers.find((x) => x.id === selId);
      if (!l) return;
      if (mod && e.key.toLowerCase() === "d") { e.preventDefault(); add({ ...l, id: uid(), x: l.x + 30, y: l.y + 30 } as Layer); return; }
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); set((d) => ({ ...d, layers: d.layers.filter((x) => x.id !== l.id) })); setSelId(null); return; }
      if (e.key === "Escape") { setSelId(null); return; }
      const step = e.shiftKey ? 10 : 1;
      const mv: Record<string, Partial<Layer>> = { ArrowLeft: { x: l.x - step }, ArrowRight: { x: l.x + step }, ArrowUp: { y: l.y - step }, ArrowDown: { y: l.y + step } };
      if (mv[e.key] && !l.locked) { e.preventDefault(); patch(l.id, mv[e.key], `k:${l.id}`); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [doc, selId, h, set, add, patch]);

  const download = async () => {
    const url = await exportCard(doc, { quality: 0.92 });
    const a = document.createElement("a"); a.href = url; a.download = `${(name || "karta").replace(/[^\p{L}\p{N}._ -]/gu, "").trim() || "karta"}.jpg`; a.click();
    toast("Rasm yuklab olindi.");
  };
  const save = async (n: string, asNew: boolean) => {
    const [jpeg, thumb] = await Promise.all([exportCard(doc, { quality: 0.88 }), exportCard(doc, { width: 320, quality: 0.6 })]);
    const r = await callCards<{ id: string }>(initData, { action: "save", id: asNew ? undefined : cardId ?? undefined, name: n, docJson: JSON.stringify(doc), jpeg, thumb });
    if (r.error) { toast(r.error); buzz("error"); return; }
    setCardId(r.id); setName(n); setDlg(null); setNonce((x) => x + 1); buzz("success"); toast("Kutubxonaga saqlandi ✅");
  };
  const openCard = async (id: string) => {
    const r = await callCards<{ name: string; docJson: string }>(initData, { action: "get", id });
    if (r.error) { toast(r.error); return; }
    try { h.reset(JSON.parse(r.docJson) as CardDoc); setCardId(id); setName(r.name); setSelId(null); setTab("edit"); toast("Karta ochildi."); } catch { toast("Karta buzuq."); }
  };
  const newCard = async () => { if (doc.layers.length && !(await confirmAsk("Joriy karta o‘chib, yangi karta ochiladi. Saqlanmagan o‘zgarishlar yo‘qoladi."))) return; h.reset(DESIGNS[0].build()); setCardId(null); setName("Yangi karta"); setSelId(null); setTab("add"); };

  const Body = { add: AddPanel, edit: Inspector, bg: BackgroundPanel, layers: LayersPanel, size: SizePanel }[tab as "add"];
  const sel = doc.layers.find((l) => l.id === selId);
  return (
    <div className="ce-root">
      <Script src="https://telegram.org/js/telegram-web-app.js" strategy="afterInteractive" />
      <div className="ce-top">
        <button className="ce-ib" onClick={h.undo} disabled={!h.canUndo} aria-label="Bekor qilish" title="Bekor qilish">↶</button>
        <button className="ce-ib" onClick={h.redo} disabled={!h.canRedo} aria-label="Qaytarish" title="Qaytarish">↷</button>
        <input className="ce-title" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} aria-label="Karta nomi" />
        <button className="ce-ib" onClick={newCard} title="Yangi karta" aria-label="Yangi karta">＋<span className="ce-lbl"> Yangi</span></button>
        <button className="ce-ib" onClick={download} title="JPEG yuklab olish">⬇</button>
        <button className="ce-ib" onClick={() => setDlg({ kind: "save" })} disabled={!inTelegram} aria-label="Saqlash">💾<span className="ce-lbl"> Saqlash</span></button>
        <button className="ce-ib primary" onClick={() => setDlg({ kind: "post", id: null, title: name })} disabled={!inTelegram} aria-label="Joylash">📣<span className="ce-lbl"> Joylash</span></button>
      </div>
      <div className="ce-main">
        <div className="ce-stagecol">
          <Stage doc={doc} selId={selId} zoom={zoom} onSelect={(id) => { setSelId(id); if (id && tab !== "layers") setTab("edit"); }} onPatch={patch} onEditText={focusText} />
          <div className="ce-zoom">
            <button onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))} aria-label="Kichraytirish">−</button>
            <span>{Math.round(zoom * 100)}%</span>
            <button onClick={() => setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))} aria-label="Kattalashtirish">+</button>
            <span>{doc.w}×{doc.h}{sel ? ` · ${sel.type === "text" ? Math.round(boxOf(sel).h) : Math.round(sel.h)}` : ""}</span>
          </div>
        </div>
        <div className="ce-side">
          <div className="ce-tabs" role="tablist">{TABS.map((t) => <button key={t.k} role="tab" aria-selected={tab === t.k} className={tab === t.k ? "on" : ""} onClick={() => setTab(t.k)}>{t.t}</button>)}</div>
          <div className="ce-body">
            {!inTelegram && <p className="ce-note">Telegram tashqarisida muharrir ishlaydi, lekin saqlash va kanalga joylash o‘chiq. Rasmni ⬇ bilan yuklab oling yoki botga /panel yuboring.</p>}
            {tab === "tpl" ? <TemplatesPanel {...ctx} load={load} />
              : tab === "lib" ? <LibraryPanel initData={initData} nonce={nonce} onOpen={openCard} onPost={(id, title) => setDlg({ kind: "post", id, title })} toast={toast} />
              : <Body {...ctx} />}
          </div>
        </div>
      </div>
      {dlg?.kind === "save" && <SaveDialog name={name} hasId={Boolean(cardId)} onSave={save} onClose={() => setDlg(null)} />}
      {dlg?.kind === "post" && <PostDialog initData={initData} cardId={dlg.id} title={dlg.title} channelReady={channelOk} getJpeg={() => exportCard(doc, { quality: 0.9 })} onClose={() => setDlg(null)} toast={toast} />}
      {toastMsg && <div className="ce-toast" role="status">{toastMsg}</div>}
    </div>
  );
}
