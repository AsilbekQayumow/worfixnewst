"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { buzz, callCards, confirmAsk } from "./tg";
import { Btn, Field, Section } from "./ui";

export interface CardMeta { id: string; name: string; thumb: string; w: number; h: number; updatedAt: string }

/* ───────────── library ───────────── */
export function LibraryPanel({ initData, nonce, onOpen, onPost, toast }: { initData: string; nonce: number; onOpen(id: string): void; onPost(id: string, name: string): void; toast(m: string): void }) {
  const [cards, setCards] = useState<CardMeta[] | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    if (!initData) return;
    const r = await callCards<{ cards: CardMeta[] }>(initData, { action: "list" });
    if (r.error) { setErr(r.error); setCards([]); } else { setErr(""); setCards(r.cards); }
  }, [initData]);
  useEffect(() => { load(); }, [load, nonce]);
  if (!initData) return <p className="ce-hint">Kutubxona faqat Telegram ichida, admin akkauntida ishlaydi. Botga /panel yuboring va tugmani bosing.</p>;
  if (cards === null) return <p className="ce-hint">Yuklanmoqda…</p>;
  return (
    <div>
      {err && <p className="ce-err">{err}</p>}
      {!cards.length && !err && <p className="ce-hint">Hali saqlangan karta yo‘q. Karta yasab «Saqlash» ni bosing.</p>}
      <div className="ce-lib">
        {cards.map((c) => (
          <div key={c.id} className="ce-libcard">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <button type="button" className="ce-libthumb" onClick={() => onOpen(c.id)} aria-label={`${c.name}: tahrirlash`}><img src={c.thumb} alt={c.name} /></button>
            <div className="ce-libname">{c.name}</div>
            <div className="ce-libbtns">
              <button type="button" onClick={() => onOpen(c.id)}>Tahrir</button>
              <button type="button" onClick={() => onPost(c.id, c.name)}>Joylash</button>
              <button type="button" className="danger" onClick={async () => {
                if (!(await confirmAsk(`«${c.name}» o‘chirilsinmi?`))) return;
                const r = await callCards(initData, { action: "delete", id: c.id });
                if (r.error) toast(r.error); else { toast("O‘chirildi."); load(); }
              }}>O‘chir</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ───────────── post ───────────── */
const TAGS = ["#worfix", "#kongillilik", "#tabiat", "#mahalla", "#toshkent", "#yaxshilik"];
const LINKS = [{ t: "Missiyalar", u: "/missions" }, { t: "Ro‘yxatdan o‘tish", u: "/register" }, { t: "Ilova", u: "/app" }];
export function PostDialog({ initData, cardId, title, getJpeg, channelReady, onClose, toast }: { initData: string; cardId: string | null; title: string; getJpeg(): Promise<string | null>; channelReady: boolean; onClose(): void; toast(m: string): void }) {
  const [text, setText] = useState("");
  const [btn, setBtn] = useState(false);
  const [btnText, setBtnText] = useState("Batafsil");
  const [btnUrl, setBtnUrl] = useState("/missions");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const area = useRef<HTMLTextAreaElement>(null);
  const visible = text.replace(/\*\*(.+?)\*\*/g, "$1").replace(/__(.+?)__/g, "$1").replace(/~~(.+?)~~/g, "$1").length;

  const wrap = (mark: string) => {
    const el = area.current; if (!el) return;
    const a = el.selectionStart, b = el.selectionEnd;
    setText(text.slice(0, a) + mark + (text.slice(a, b) || "matn") + mark + text.slice(b));
  };
  const send = async (to: "me" | "channel") => {
    if (to === "channel" && !(await confirmAsk("Karta kanalga joylansinmi? Obunachilar darhol ko‘radi."))) return;
    setBusy(true); setMsg("");
    const jpeg = cardId ? undefined : await getJpeg();
    if (!cardId && !jpeg) { setBusy(false); setMsg("Kartani tayyorlab bo‘lmadi."); return; }
    const r = await callCards(initData, { action: "post", to, id: cardId ?? undefined, jpeg, caption: text, button: btn ? { text: btnText, url: btnUrl } : null });
    setBusy(false);
    if (r.error) { setMsg(r.error); buzz("error"); return; }
    buzz("success"); toast(to === "channel" ? "Kanalga joylandi ✅" : "Sizga yuborildi ✅");
    if (to === "channel") onClose();
  };
  return (
    <div className="ce-modal" role="dialog" aria-modal="true" aria-label="Postga joylash">
      <div className="ce-sheet">
        <div className="ce-between"><h2>Postga joylash</h2><button type="button" className="ce-x" onClick={onClose} aria-label="Yopish">✕</button></div>
        <p className="ce-hint">Karta: <b>{title || "joriy karta"}</b></p>
        <Field label={`Izoh (${visible}/1024)`}>
          <textarea ref={area} className="ce-input ce-area" rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder="Post matni. **qalin**, __qiya__, ~~o‘chirilgan~~" aria-label="Izoh" />
          <div className="ce-chips">
            <button type="button" onClick={() => wrap("**")}><b>B</b> qalin</button>
            <button type="button" onClick={() => wrap("__")}><i>I</i> qiya</button>
            <button type="button" onClick={() => wrap("~~")}><s>S</s> chizilgan</button>
            {TAGS.map((t) => <button key={t} type="button" onClick={() => setText((x) => `${x}${x && !x.endsWith(" ") && !x.endsWith("\n") ? " " : ""}${t}`)}>{t}</button>)}
          </div>
        </Field>
        <button type="button" className={`ce-toggle${btn ? " on" : ""}`} role="switch" aria-checked={btn} onClick={() => setBtn(!btn)}><span>Post tagida tugma</span><i /></button>
        {btn && (
          <Section title="Tugma">
            <input className="ce-input" value={btnText} maxLength={40} onChange={(e) => setBtnText(e.target.value)} aria-label="Tugma yozuvi" />
            <input className="ce-input" value={btnUrl} onChange={(e) => setBtnUrl(e.target.value)} placeholder="/missions yoki https://…" aria-label="Tugma havolasi" />
            <div className="ce-chips">{LINKS.map((l) => <button key={l.u} type="button" onClick={() => setBtnUrl(l.u)}>{l.t}</button>)}</div>
          </Section>
        )}
        {msg && <p className="ce-err">{msg}</p>}
        <div className="ce-grid2">
          <Btn disabled={busy} onClick={() => send("me")}>Menga sinov</Btn>
          <Btn kind="primary" disabled={busy || !channelReady} onClick={() => send("channel")}>{busy ? "Yuborilmoqda…" : "Kanalga joylash"}</Btn>
        </div>
        {!channelReady && <p className="ce-hint">Kanal sozlanmagan: Cloudflare'da TELEGRAM_CHANNEL_ID kerak. Sinov yuborish ishlaydi.</p>}
      </div>
    </div>
  );
}

/* ───────────── save ───────────── */
export function SaveDialog({ name, hasId, onSave, onClose }: { name: string; hasId: boolean; onSave(name: string, asNew: boolean): Promise<void>; onClose(): void }) {
  const [n, setN] = useState(name);
  const [busy, setBusy] = useState(false);
  const go = async (asNew: boolean) => { setBusy(true); await onSave(n, asNew); setBusy(false); };
  return (
    <div className="ce-modal" role="dialog" aria-modal="true" aria-label="Saqlash">
      <div className="ce-sheet">
        <div className="ce-between"><h2>Kutubxonaga saqlash</h2><button type="button" className="ce-x" onClick={onClose} aria-label="Yopish">✕</button></div>
        <Field label="Karta nomi"><input className="ce-input" value={n} maxLength={60} onChange={(e) => setN(e.target.value)} aria-label="Karta nomi" /></Field>
        <div className="ce-grid2">
          {hasId && <Btn disabled={busy} kind="primary" onClick={() => go(false)}>Yangilash</Btn>}
          <Btn disabled={busy} kind={hasId ? undefined : "primary"} onClick={() => go(true)}>{hasId ? "Yangi nusxa" : "Saqlash"}</Btn>
        </div>
      </div>
    </div>
  );
}
