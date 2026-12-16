"use client";
/** v15: chat groups — many per person, @handle, public/private, roles, channels, polls, pinned message, search, QR, sharing. */
import Link from "next/link";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { api } from "@/lib/store/api";
import { ReactionBurst, ReactionPicker } from "./reaction-picker";
import { cg, HANDLE_RE, isMuted, markSeen, roomLink, ROOM_MAX, roomUnread, setMuted, useJoinRequests, useMarks, useMyRooms, usePeople, useRoom, useRoomMessages, type Room, type RoomMessage } from "@/lib/store/cgroups";
import { useApi } from "@/lib/store/hooks";
import { sendTyping, useTyping } from "@/lib/store/presence";
import * as cloud from "@/lib/store/cloud";
import { Icon } from "./icons";
import { GroupMark, GroupSpot } from "./group-bits";
import { Thread } from "./chat-view";
import { ReportDialog } from "./v6-bits";
import { RecordingBar, VoiceBubble, canRecordVoice, useVoiceRecorder } from "./voice";
import { Avatar, Button, Dialog, Empty, Field, Skeleton, useToast } from "./ui";

/** Three-language text without touching the big dictionaries. */
function useTr() {
  const { lang } = useI18n();
  return (uz: string, ru: string, en: string) => (lang === "ru" ? ru : lang === "en" ? en : uz);
}
const slug = (s: string) => s.toLowerCase().replace(/ʻ|ʼ|'|’|‘/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 24);
const errMsg = (e: unknown, tr: ReturnType<typeof useTr>) => {
  const m = e instanceof Error ? e.message : "";
  if (m === "cg.handleTaken") return tr("Bu @havola band", "Эта @ссылка занята", "That @handle is taken");
  if (m === "cg.badHandle") return tr("Havola 4–32 belgi: a–z, 0–9, _", "Ссылка 4–32 символа: a–z, 0–9, _", "Handle: 4–32 characters, a–z, 0–9, _");
  if (m === "cg.pollNeeds") return tr("Savol va kamida 2 ta variant kerak", "Нужен вопрос и минимум 2 варианта", "A question and at least 2 options are needed");
  if (m === "e.groupFull") return tr("Guruh to‘lgan (200)", "Группа заполнена (200)", "The room is full (200)");
  return tr("Bajarilmadi. Biroz keyin urinib ko‘ring.", "Не получилось. Попробуйте позже.", "That didn’t work. Try again shortly.");
};

export function RoomsPane({ openId, teamId = null, onCreate }: { openId: string | null; teamId?: string | null; onCreate: (kind: "group" | "channel") => void }) {
  const tr = useTr();
  const toast = useToast();
  const router = useRouter();
  const { rooms, denied } = useMyRooms();
  const [finding, setFinding] = useState(false);
  const me = cloud.currentUid() ?? "";
  useMarks();
  const team = useApi(() => api.groupChats());
  const open = openId ?? teamId;
  useEffect(() => {
    if (!open) return;
    document.body.dataset.chatOpen = "true";
    return () => { delete document.body.dataset.chatOpen; };
  }, [open]);
  const openSaved = async () => {
    try { router.push(`/app/chat/rm_${await cg.ensureSaved(rooms ?? [])}`); } catch (e) { toast(errMsg(e, tr), "error"); }
  };
  return (
    <>
      <div className="card chat" data-open={Boolean(open)}>
        <div className="chat-list">
          <div className="row between g8" style={{ padding: "14px 16px 8px" }}>
            <h2 className="t-h3">{tr("Guruh chatlar", "Групповые чаты", "Group chats")}</h2>
            <span className="row g8">
              <button type="button" className="btn btn-secondary btn-sm btn-icon" onClick={() => setFinding(true)} aria-label={tr("@havola bo‘yicha topish", "Найти по @ссылке", "Find by @handle")} title={tr("@havola bo‘yicha topish", "Найти по @ссылке", "Find by @handle")}><Icon name="search" size={16} /></button>
              <button type="button" className="btn btn-primary btn-sm btn-icon" onClick={() => onCreate("group")} aria-label={tr("Yangi guruh", "Новая группа", "New room")} title={tr("Yangi guruh", "Новая группа", "New room")}><Icon name="plus" size={16} /></button>
            </span>
          </div>
          <div style={{ padding: "0 12px 8px" }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={openSaved}><Icon name="check" size={16} />{tr("Saqlangan xabarlar", "Избранное", "Saved messages")}</button>
          </div>
          {(team.data ?? []).length > 0 && (
            <ul>
              {(team.data ?? []).map((c) => {
                const gid = `g_${c.group.id}`;
                return (
                  <li key={gid}>
                    <Link href={`/app/chat/${gid}`} className="row g12 chat-row" aria-current={teamId === gid ? "page" : undefined}>
                      <GroupMark name={c.group.name} color={c.group.color} size={40} />
                      <span className="stack grow" style={{ minWidth: 0 }}>
                        <span className="truncate" style={{ fontWeight: c.unread ? 600 : 500, fontSize: 14 }}>{c.group.name}</span>
                        <span className="t-small secondary truncate">{tr("Jamoa", "Команда", "Team")} · {c.last ? (c.last.kind === "voice" ? "🎤" : c.last.text) : tr("Yozishni boshlang", "Начните общение", "Say hello")}</span>
                      </span>
                      {c.unread > 0 && <span className="count-badge">{c.unread}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          {!rooms ? <div style={{ padding: 16 }}><Skeleton rows={3} height={48} /></div> : rooms.length === 0 && (team.data ?? []).length > 0 ? null : rooms.length === 0 ? (
            <div style={{ padding: 16 }}>
              <Empty icon="users" title={denied ? tr("Tez orada ishga tushadi", "Скоро заработает", "Coming online soon") : tr("Hali guruh yo‘q", "Групп пока нет", "No rooms yet")}
                body={denied ? tr("Administrator qoidalarni yoqishi bilan guruhlar ochiladi.", "Группы откроются, когда администратор включит правила.", "Rooms open as soon as the administrator turns the rules on.") : tr("Yangi guruh oching yoki @havola bilan qo‘shiling.", "Создайте группу или присоединитесь по @ссылке.", "Create a room or join one with an @handle.")}
                action={denied ? undefined : <Button variant="primary" icon="plus" onClick={() => onCreate("group")}>{tr("Yangi guruh", "Новая группа", "New room")}</Button>} />
            </div>
          ) : (
            <ul>
              {rooms.filter((r) => r.kind !== "saved").map((r) => (
                <li key={r.id}>
                  <Link href={`/app/chat/rm_${r.id}`} className="row g12 chat-row" aria-current={openId === r.id ? "page" : undefined}>
                    <GroupMark name={r.name} color={r.color} size={40} />
                    <span className="stack grow" style={{ minWidth: 0 }}>
                      <span className="truncate" style={{ fontWeight: roomUnread(r, me) ? 600 : 500, fontSize: 14 }}>{r.name}{isMuted(r.id) ? " 🔕" : ""}</span>
                      <span className="t-small secondary truncate">{r.last ? r.last.text : `${r.kind === "channel" ? tr("Kanal", "Канал", "Channel") : tr("Guruh", "Группа", "Room")} · ${r.members.length}${r.handle ? ` · @${r.handle}` : ""}`}</span>
                    </span>
                    {roomUnread(r, me) && <span className="count-badge" aria-label={tr("Yangi xabar", "Новое сообщение", "New message")}>•</span>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <div style={{ padding: "8px 12px" }}><GroupSpot compact /></div>
        </div>
        <div className="chat-pane">
          {teamId ? <Thread id={teamId} base="/app/chat" /> : openId ? <RoomThread id={openId} /> : <div style={{ margin: "auto" }}><Empty icon="message" title={tr("Guruhni tanlang", "Выберите группу", "Pick a room")} body={tr("Do‘stlar, jamoa yoki mahalla bilan alohida chat.", "Отдельный чат с друзьями, командой или районом.", "A separate chat for friends, a crew or a neighbourhood.")} /></div>}
        </div>
      </div>
      {finding && <FindRoom onClose={() => setFinding(false)} />}
    </>
  );
}

export function CreateRoom({ onClose, onDone, initialKind = "group" }: { onClose: () => void; onDone: (id: string) => void; initialKind?: "group" | "channel" }) {
  const tr = useTr();
  const toast = useToast();
  const [name, setName] = useState("");
  const [handle, setHandle] = useState("");
  const [touched, setTouched] = useState(false);
  const [description, setDescription] = useState("");
  const [kind, setKind] = useState<"group" | "channel">(initialKind);
  const [visibility, setVisibility] = useState<"public" | "private">("public");
  const [busy, setBusy] = useState(false);
  const h = touched ? handle : slug(name);
  const ok = name.trim().length >= 2 && HANDLE_RE.test(h);
  const go = async () => {
    setBusy(true);
    try { onDone(await cg.create({ name, handle: h, description, kind, visibility })); } catch (e) { toast(errMsg(e, tr), "error"); setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} title={tr("Yangi guruh", "Новая группа", "New room")} footer={<>
      <Button variant="ghost" onClick={onClose}>{tr("Bekor qilish", "Отмена", "Cancel")}</Button>
      <Button variant="primary" loading={busy} disabled={!ok} onClick={go}>{tr("Yaratish", "Создать", "Create")}</Button>
    </>}>
      <div className="stack g12">
        <Field label={tr("Guruh nomi", "Название", "Name")}><input className="input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
        <Field label="@havola" hint={`worfix.uz/g/${h || "…"}`}><input className="input" value={h} maxLength={32} onChange={(e) => { setTouched(true); setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "")); }} /></Field>
        <Field label={tr("Tavsif (ixtiyoriy)", "Описание (необязательно)", "Description (optional)")}><input className="input" value={description} maxLength={300} onChange={(e) => setDescription(e.target.value)} /></Field>
        <div className="row g8">
          {([["group", tr("Guruh", "Группа", "Room"), tr("Hamma yozadi", "Пишут все", "Everyone posts")], ["channel", tr("Kanal", "Канал", "Channel"), tr("Faqat adminlar yozadi", "Пишут только админы", "Only admins post")]] as const).map(([v, l, b]) => (
            <label key={v} className="radio-card grow" data-on={kind === v} style={{ position: "relative" }}><input type="radio" name="kind" checked={kind === v} onChange={() => setKind(v)} /><span className="stack g4"><span style={{ fontWeight: 500 }}>{l}</span><span className="t-small secondary">{b}</span></span></label>
          ))}
        </div>
        <div className="row g8">
          {([["public", tr("Ochiq", "Открытая", "Public"), tr("Havola bilan bir bosishda qo‘shiladi", "Вступление в одно касание", "Join in one tap")], ["private", tr("Yopiq", "Закрытая", "Private"), tr("Admin tasdiqlaydi", "Подтверждает админ", "An admin approves")]] as const).map(([v, l, b]) => (
            <label key={v} className="radio-card grow" data-on={visibility === v} style={{ position: "relative" }}><input type="radio" name="vis" checked={visibility === v} onChange={() => setVisibility(v)} /><span className="stack g4"><span style={{ fontWeight: 500 }}>{l}</span><span className="t-small secondary">{b}</span></span></label>
          ))}
        </div>
      </div>
    </Dialog>
  );
}

export function FindRoom({ onClose }: { onClose: () => void }) {
  const tr = useTr();
  const [q, setQ] = useState("");
  const [res, setRes] = useState<Room | null | undefined>(undefined);
  useEffect(() => {
    const h = q.trim().toLowerCase().replace(/^@/, "").replace(/^.*\/g\//, "");
    if (!HANDLE_RE.test(h)) { setRes(undefined); return; }
    let live = true;
    const t = setTimeout(() => { void cg.findByHandle(h).then((r) => { if (live) setRes(r); }).catch(() => { if (live) setRes(null); }); }, 300);
    return () => { live = false; clearTimeout(t); };
  }, [q]);
  return (
    <Dialog open onClose={onClose} title={tr("@havola bo‘yicha topish", "Найти по @ссылке", "Find by @handle")}>
      <div className="stack g12">
        <input className="input" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="@havola" />
        {res === null && <p className="t-small muted">{tr("Topilmadi", "Не найдено", "Not found")}</p>}
        {res && <RoomCard room={res} onDone={onClose} />}
      </div>
    </Dialog>
  );
}

/** A room as a card with the right button: open / join / ask to join. Used in search and on the /g/<handle> page. */
export function RoomCard({ room, onDone }: { room: Room; onDone?: () => void }) {
  const tr = useTr();
  const toast = useToast();
  const router = useRouter();
  const me = cloud.currentUid();
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState(false);
  const member = Boolean(me && room.members.includes(me));
  const run = async () => {
    setBusy(true);
    try {
      if (member) { router.push(`/app/chat/rm_${room.id}`); onDone?.(); return; }
      if (room.visibility === "public") { await cg.join(room); router.push(`/app/chat/rm_${room.id}`); onDone?.(); }
      else { await cg.requestJoin(room); setAsked(true); }
    } catch (e) { toast(errMsg(e, tr), "error"); } finally { setBusy(false); }
  };
  return (
    <div className="card pad row g12">
      <GroupMark name={room.name} color={room.color} size={48} />
      <span className="stack grow" style={{ minWidth: 0 }}>
        <span style={{ fontWeight: 600 }}>{room.name}</span>
        <span className="t-small secondary">@{room.handle} · {room.members.length} {tr("a’zo", "участников", "members")}{room.kind === "channel" ? ` · ${tr("kanal", "канал", "channel")}` : ""}</span>
        {room.description && <span className="t-small secondary">{room.description}</span>}
      </span>
      {asked ? <span className="t-small muted">{tr("So‘rov yuborildi", "Запрос отправлен", "Request sent")}</span>
        : <Button variant="primary" size="sm" loading={busy} onClick={run}>{member ? tr("Ochish", "Открыть", "Open") : room.visibility === "public" ? tr("Qo‘shilish", "Вступить", "Join") : tr("So‘rov yuborish", "Отправить запрос", "Ask to join")}</Button>}
    </div>
  );
}

type Mode = { kind: "reply" | "edit"; m: RoomMessage } | null;

function RoomThread({ id }: { id: string }) {
  const tr = useTr();
  const toast = useToast();
  const me = cloud.currentUid() ?? "";
  const { room } = useRoom(id);
  const msgs = useRoomMessages(id);
  const person = usePeople();
  const [text, setText] = useState("");
  const [mode, setMode] = useState<Mode>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [burst, setBurst] = useState<{ id: string; e: string; k: number } | null>(null);
  const [searching, setSearching] = useState(false);
  const [needle, setNeedle] = useState("");
  const [info, setInfo] = useState(false);
  const [poll, setPoll] = useState(false);
  const [fwd, setFwd] = useState<RoomMessage | null>(null);
  const [rep, setRep] = useState<string | null>(null);
  useMarks();
  const scroller = useRef<HTMLDivElement>(null);
  const lastTap = useRef<{ id: string; at: number } | null>(null);
  const typers = useTyping(`cg:${id}`, me);
  const voice = useVoiceRecorder(
    async (v) => { if (room) { try { await cg.sendVoice(room, v); } catch (e) { toast(errMsg(e, tr), "error"); } } },
    (k) => toast(k === "denied" ? tr("Mikrofonga ruxsat bering (sozlamalardan)", "Разрешите доступ к микрофону в настройках", "Allow microphone access in settings") : tr("Ovoz yozilmadi", "Не удалось записать", "Couldn’t record"), "error"),
  );
  const count = msgs?.length ?? 0;
  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight }); }, [count, id]);
  useEffect(() => { setMode(null); setText(""); setSelected(null); return () => sendTyping(null); }, [id]);
  useEffect(() => { if (msgs && msgs.length) { void cg.markRead(msgs); markSeen(id); } }, [msgs, id]);

  if (room === undefined || msgs === null) return <div style={{ padding: 20 }}><Skeleton rows={5} height={36} /></div>;
  if (room === null || !room.members.includes(me)) return <div style={{ margin: "auto" }}><Empty icon="users" title={tr("Guruh topilmadi yoki a’zo emassiz", "Группа не найдена или вы не участник", "Room not found, or you are not a member")} action={room ? <RoomCard room={room} /> : undefined} /></div>;

  const isAdmin = room.admins.includes(me);
  const canWrite = room.kind !== "channel" || isAdmin;
  const saved = room.kind === "saved";
  const nm = (u: string) => (u === me ? tr("Siz", "Вы", "You") : person(u).name.split(" ")[0]);
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); } catch (e) { toast(errMsg(e, tr), "error"); } };
  const send = async () => {
    const v = text.trim();
    if (!v) return;
    setText(""); sendTyping(null);
    const m = mode; setMode(null);
    await act(() => (m?.kind === "edit" ? cg.edit(m.m, v) : cg.send(room, v, m?.kind === "reply" ? m.m : null)));
  };
  const shown = needle.trim() ? msgs.filter((m) => !m.deletedAt && m.text.toLowerCase().includes(needle.trim().toLowerCase())) : msgs;
  const typingLabel = typers.length === 0 ? null : typers.length === 1 ? tr(`${nm(typers[0])} yozyapti…`, `${nm(typers[0])} печатает…`, `${nm(typers[0])} is typing…`)
    : typers.length === 2 ? tr(`${nm(typers[0])} va ${nm(typers[1])} yozyapti…`, `${nm(typers[0])} и ${nm(typers[1])} печатают…`, `${nm(typers[0])} and ${nm(typers[1])} are typing…`)
    : tr(`${nm(typers[0])} va yana ${typers.length - 1} kishi yozyapti…`, `${nm(typers[0])} и ещё ${typers.length - 1} печатают…`, `${nm(typers[0])} and ${typers.length - 1} others are typing…`);
  let lastDay = "";
  return (
    <>
      <div className="row g12" style={{ padding: "12px 16px", borderBottom: "1px solid var(--line)" }}>
        <Link href="/app/chat?tab=rooms" className="btn btn-ghost btn-sm btn-icon chat-back" aria-label={tr("Orqaga", "Назад", "Back")}><Icon name="arrowLeft" size={16} /></Link>
        <button type="button" className="row g12 grow" style={{ minWidth: 0, textAlign: "left", background: "none", border: 0, padding: 0, color: "inherit", cursor: "pointer" }} onClick={() => setInfo(true)}>
          <GroupMark name={room.name} color={room.color} size={36} />
          <span className="stack" style={{ minWidth: 0 }}>
            <span className="truncate" style={{ fontWeight: 500 }}>{room.name}</span>
            <span className="t-small muted truncate" aria-live="polite" style={typingLabel ? { color: "var(--accent)" } : undefined}>{typingLabel ?? `${room.members.length} ${tr("a’zo", "участников", "members")}${room.handle ? ` · @${room.handle}` : ""}`}</span>
          </span>
        </button>
        <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => { setSearching((s) => !s); setNeedle(""); }} aria-label={tr("Qidirish", "Поиск", "Search")}><Icon name="search" size={16} /></button>
        {!saved && <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => setMuted(id, !isMuted(id))} aria-label={isMuted(id) ? tr("Ovozni yoqish", "Включить уведомления", "Unmute") : tr("Ovozsiz qilish", "Без звука", "Mute")} title={isMuted(id) ? tr("Ovozsiz (yoqish)", "Без звука (включить)", "Muted (unmute)") : tr("Ovozsiz qilish", "Без звука", "Mute")}><Icon name="bell" size={16} />{isMuted(id) && <span aria-hidden style={{ marginLeft: 2 }}>🔕</span>}</button>}
        {!saved && <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => setInfo(true)} aria-label={tr("Ulashish va sozlamalar", "Поделиться и настройки", "Share and settings")}><Icon name="share" size={16} /></button>}
      </div>
      {searching && <div style={{ padding: "8px 16px", borderBottom: "1px solid var(--line)" }}><input className="input" autoFocus value={needle} onChange={(e) => setNeedle(e.target.value)} placeholder={tr("Xabarlardan qidirish", "Поиск по сообщениям", "Search messages")} /></div>}
      {room.pinned && (
        <button type="button" className="row g8" style={{ padding: "8px 16px", borderBottom: "1px solid var(--line)", background: "var(--raised)", border: 0, textAlign: "left", cursor: "pointer", color: "inherit" }}
          onClick={() => { const el = document.getElementById(`rm-${room.pinned!.id}`); el?.scrollIntoView({ block: "center", behavior: "smooth" }); }}>
          <Icon name="pin" size={14} /><span className="t-small truncate"><strong>{tr("Mahkamlangan", "Закреплено", "Pinned")}:</strong> {room.pinned.text}</span>
        </button>
      )}
      <div ref={scroller} className="chat-scroll">
        {shown.length === 0 && <p className="t-small muted" style={{ margin: "auto", textAlign: "center" }}>{needle ? tr("Hech narsa topilmadi", "Ничего не найдено", "Nothing found") : saved ? tr("Muhim xabar, havola yoki eslatmalarni shu yerga yozing.", "Пишите сюда важные заметки и ссылки.", "Keep notes and links here.") : tr("Birinchi xabarni yozing", "Напишите первое сообщение", "Write the first message")}</p>}
        {shown.map((m) => {
          const mine = m.from === me;
          const day = new Date(m.createdAt).toLocaleDateString();
          const sep = day !== lastDay; lastDay = day;
          const time = new Date(m.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
          return (
            <div key={m.id} id={`rm-${m.id}`} className="msg stack" style={{ alignItems: mine ? "flex-end" : "flex-start" }}>
              {burst?.id === m.id && <ReactionBurst key={burst.k} e={burst.e} />}
              {sep && <span className="t-meta" style={{ alignSelf: "center", margin: "12px 0 6px" }}>{day}</span>}
              {!mine && !saved && <span className="t-meta msg-name">{person(m.from).name}</span>}
              {m.deletedAt ? (
                <div className={`bubble bubble-deleted ${mine ? "bubble-me" : "bubble-them"}`}><span className="row g8"><Icon name="trash" size={14} />{tr("Xabar o‘chirildi", "Сообщение удалено", "Message deleted")}</span></div>
              ) : (
                <>
                  <button type="button" className={`bubble ${mine ? "bubble-me" : "bubble-them"}`} data-selected={selected === m.id || undefined} aria-haspopup="menu" aria-expanded={selected === m.id}
                    onClick={() => {
                      const now = Date.now();
                      if (lastTap.current?.id === m.id && now - lastTap.current.at < 320) { lastTap.current = null; setSelected(null); if (!(m.reactions?.["❤️"] ?? []).includes(me)) void act(() => cg.react(m, "❤️")); return; }
                      lastTap.current = { id: m.id, at: now };
                      window.setTimeout(() => { if (lastTap.current?.id === m.id && Date.now() - lastTap.current.at >= 300) setSelected((x) => (x === m.id ? null : m.id)); }, 330);
                    }}>
                    {m.replyTo && <span className="bubble-quote"><span className="bubble-quote-name">{nm(m.replyTo.from)}</span><span className="truncate">{m.replyTo.text}</span></span>}
                    {m.kind === "poll" && m.poll ? <PollView m={m} me={me} onVote={(i) => act(() => cg.vote(m, i))} /> : m.kind === "voice" && m.audio ? <VoiceBubble audio={m.audio} mine={mine} /> : <span className="bubble-text">{m.text}</span>}
                    <span className="bubble-time" style={{ textAlign: "right" }}>{m.editedAt ? `${tr("tahrirlangan", "изменено", "edited")} · ` : ""}{time}{mine && m.readBy.length > 1 ? ` · ${m.readBy.length - 1}✓` : ""}</span>
                  </button>
                  {Object.keys(m.reactions ?? {}).length > 0 && (
                    <span className="reactions">
                      {Object.entries(m.reactions).map(([e, ids]) => (
                        <button key={e} type="button" className="reaction" data-mine={ids.includes(me) || undefined} onClick={() => act(() => cg.react(m, e))} title={ids.map(nm).join(", ")}>
                          {e}{ids.length > 1 && <span className="num">{ids.length}</span>}
                        </button>
                      ))}
                    </span>
                  )}
                  {selected === m.id && (
                    <div className="msg-actions" role="menu" data-mine={mine || undefined}>
                      <ReactionPicker mine={(e) => (m.reactions?.[e] ?? []).includes(me)} onPick={(e) => {
                        setSelected(null);
                        if (!(m.reactions?.[e] ?? []).includes(me)) { const k = Date.now(); setBurst({ id: m.id, e, k }); window.setTimeout(() => setBurst((b) => (b?.k === k ? null : b)), 1100); }
                        void act(() => cg.react(m, e));
                      }} />
                      <div className="msg-cmds">
                        {canWrite && <button type="button" role="menuitem" onClick={() => { setMode({ kind: "reply", m }); setSelected(null); }}><Icon name="arrowLeft" size={16} />{tr("Javob", "Ответить", "Reply")}</button>}
                        <button type="button" role="menuitem" onClick={() => { void navigator.clipboard?.writeText(m.text); setSelected(null); toast(tr("Nusxalandi", "Скопировано", "Copied")); }}><Icon name="copy" size={16} />{tr("Nusxa", "Копировать", "Copy")}</button>
                        {m.kind !== "voice" && <button type="button" role="menuitem" onClick={() => { setFwd(m); setSelected(null); }}><Icon name="share" size={16} />{tr("Yuborish", "Переслать", "Forward")}</button>}
                        {!mine && !saved && <button type="button" role="menuitem" onClick={() => { setRep(m.from); setSelected(null); }}><Icon name="flag" size={16} />{tr("Shikoyat", "Пожаловаться", "Report")}</button>}
                        {isAdmin && !saved && <button type="button" role="menuitem" onClick={() => { setSelected(null); void act(() => cg.pin(room, room.pinned?.id === m.id ? null : m)); }}><Icon name="pin" size={16} />{room.pinned?.id === m.id ? tr("Mahkamni olish", "Открепить", "Unpin") : tr("Mahkamlash", "Закрепить", "Pin")}</button>}
                        {mine && m.kind === "text" && <button type="button" role="menuitem" onClick={() => { setMode({ kind: "edit", m }); setText(m.text); setSelected(null); }}><Icon name="edit" size={16} />{tr("Tahrirlash", "Изменить", "Edit")}</button>}
                        {(mine || isAdmin) && <button type="button" role="menuitem" className="danger" onClick={() => { setSelected(null); void act(() => cg.del(m)); }}><Icon name="trash" size={16} />{tr("O‘chirish", "Удалить", "Delete")}</button>}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
      {canWrite ? (
        <div className="composer-wrap">
          {mode && (
            <div className="composer-mode">
              <Icon name={mode.kind === "edit" ? "edit" : "arrowLeft"} size={16} />
              <span className="stack grow" style={{ minWidth: 0 }}><span className="t-small" style={{ fontWeight: 500 }}>{mode.kind === "edit" ? tr("Tahrirlash", "Изменение", "Editing") : tr(`${nm(mode.m.from)}ga javob`, `Ответ: ${nm(mode.m.from)}`, `Replying to ${nm(mode.m.from)}`)}</span><span className="t-small secondary truncate">{mode.m.text}</span></span>
              <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => { setMode(null); if (mode.kind === "edit") setText(""); }}><Icon name="x" size={16} /></button>
            </div>
          )}
          <form className="composer" onSubmit={(e) => { e.preventDefault(); void send(); }}>
            {voice.recording ? (
              <RecordingBar secs={voice.secs} onCancel={voice.cancel} onSend={voice.stop} labels={{ cancel: tr("Bekor", "Отмена", "Cancel"), send: tr("Yuborish", "Отправить", "Send"), recording: tr("Yozilmoqda…", "Запись…", "Recording…") }} />
            ) : (
              <>
                {!saved && <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => setPoll(true)} aria-label={tr("So‘rovnoma", "Опрос", "Poll")} title={tr("So‘rovnoma", "Опрос", "Poll")}><Icon name="plus" size={18} /></button>}
                <textarea className="input composer-input" rows={1} value={text} maxLength={1000} placeholder={tr("Xabar yozing", "Сообщение", "Message")}
                  onChange={(e) => { setText(e.target.value); sendTyping(e.target.value ? `cg:${id}` : null); }}
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) { e.preventDefault(); void send(); } }} />
                {!text.trim() && !mode && canRecordVoice() ? (
                  <Button type="button" variant="primary" iconOnly icon="mic" onClick={() => void voice.start()} aria-label={tr("Ovozli xabar", "Голосовое сообщение", "Voice message")} />
                ) : (
                  <Button type="submit" variant="primary" iconOnly icon={mode?.kind === "edit" ? "check" : "send"} disabled={!text.trim()} aria-label={tr("Yuborish", "Отправить", "Send")} />
                )}
              </>
            )}
          </form>
        </div>
      ) : <p className="t-small muted" style={{ padding: 16, borderTop: "1px solid var(--line)" }}>{tr("Bu kanalda faqat adminlar yozadi.", "В этом канале пишут только админы.", "Only admins post in this channel.")}</p>}
      {info && <RoomInfo room={room} msgs={msgs} onClose={() => setInfo(false)} />}
      {poll && <PollDialog room={room} onClose={() => setPoll(false)} />}
      <Dialog open={!!fwd} onClose={() => setFwd(null)} title={tr("Xabarni yuborish", "Переслать сообщение", "Forward message")}>
        {fwd && <ShareTargets text={fwd.text} exceptRoom="" onDone={() => setFwd(null)} />}
      </Dialog>
      {rep && <ReportDialog open onClose={() => setRep(null)} type="user" id={rep} />}
    </>
  );
}

function PollView({ m, me, onVote }: { m: RoomMessage; me: string; onVote: (i: number) => void }) {
  const tr = useTr();
  const total = m.poll!.options.reduce((a, o) => a + o.votes.length, 0);
  return (
    <span className="stack g8" style={{ minWidth: 220 }}>
      <strong>{m.poll!.question}</strong>
      {m.poll!.options.map((o, i) => {
        const pct = total ? Math.round((100 * o.votes.length) / total) : 0;
        return (
          <span key={i} role="button" tabIndex={0} className="stack" onClick={(e) => { e.stopPropagation(); onVote(i); }} onKeyDown={(e) => { if (e.key === "Enter") onVote(i); }} style={{ cursor: "pointer", gap: 2 }}>
            <span className="row between g8 t-small"><span>{o.votes.includes(me) ? "● " : "○ "}{o.t}</span><span className="num">{o.votes.length}</span></span>
            <span style={{ height: 4, borderRadius: 2, background: "var(--line)", overflow: "hidden" }}><span style={{ display: "block", height: "100%", width: `${pct}%`, background: "var(--accent)" }} /></span>
          </span>
        );
      })}
      <span className="t-small muted">{total} {tr("ovoz", "голосов", "votes")}{m.poll!.multi ? ` · ${tr("ko‘p tanlov", "несколько ответов", "multiple choice")}` : ""}</span>
    </span>
  );
}

function PollDialog({ room, onClose }: { room: Room; onClose: () => void }) {
  const tr = useTr();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [opts, setOpts] = useState(["", ""]);
  const [multi, setMulti] = useState(false);
  return (
    <Dialog open onClose={onClose} title={tr("So‘rovnoma", "Опрос", "Poll")} footer={<>
      <Button variant="ghost" onClick={onClose}>{tr("Bekor qilish", "Отмена", "Cancel")}</Button>
      <Button variant="primary" onClick={async () => { try { await cg.sendPoll(room, q, opts, multi); onClose(); } catch (e) { toast(errMsg(e, tr), "error"); } }}>{tr("Yuborish", "Отправить", "Send")}</Button>
    </>}>
      <div className="stack g8">
        <input className="input" autoFocus value={q} maxLength={200} placeholder={tr("Savol", "Вопрос", "Question")} onChange={(e) => setQ(e.target.value)} />
        {opts.map((o, i) => <input key={i} className="input" value={o} maxLength={80} placeholder={`${tr("Variant", "Вариант", "Option")} ${i + 1}`} onChange={(e) => setOpts((x) => x.map((y, j) => (j === i ? e.target.value : y)))} />)}
        {opts.length < 8 && <Button size="sm" icon="plus" onClick={() => setOpts((x) => [...x, ""])}>{tr("Variant qo‘shish", "Добавить вариант", "Add option")}</Button>}
        <label className="row g8 t-small"><input type="checkbox" checked={multi} onChange={(e) => setMulti(e.target.checked)} />{tr("Bir nechta javob mumkin", "Можно несколько ответов", "Allow several answers")}</label>
      </div>
    </Dialog>
  );
}

function RoomInfo({ room, msgs, onClose }: { room: Room; msgs: RoomMessage[]; onClose: () => void }) {
  const tr = useTr();
  const toast = useToast();
  const router = useRouter();
  const me = cloud.currentUid() ?? "";
  const person = usePeople();
  const isOwner = room.ownerId === me;
  const isAdmin = room.admins.includes(me);
  const [name, setName] = useState(room.name);
  const [desc, setDesc] = useState(room.description);
  const [qr, setQr] = useState("");
  const [sharing, setSharing] = useState(false);
  const reqs = useJoinRequests(room.id, isAdmin && room.visibility === "private");
  const link = roomLink(room.handle);
  useEffect(() => { if (room.handle) void QRCode.toDataURL(link, { margin: 1, width: 220, color: { dark: "#086B2E", light: "#ffffff" } }).then(setQr).catch(() => undefined); }, [link, room.handle]);
  const act = async (fn: () => Promise<unknown>, ok?: string) => { try { await fn(); if (ok) toast(ok); } catch (e) { toast(errMsg(e, tr), "error"); } };
  // group stats: only here, inside the room
  const week = Date.now() - 7 * 86400_000;
  const stats = useMemo(() => {
    const by = new Map<string, number>();
    for (const m of msgs) if (!m.deletedAt && m.createdAt > week && m.kind !== "system") by.set(m.from, (by.get(m.from) ?? 0) + 1);
    const top = [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
    return { active: by.size, top, total: [...by.values()].reduce((a, b) => a + b, 0) };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [msgs]);
  const text = `${room.name} — WORFIX\n${link}`;
  return (
    <Dialog open onClose={onClose} title={room.name} wide>
      <div className="stack g16">
        {room.handle && (
          <div className="stack g8">
            <div className="row g12">
              {qr && <img src={qr} alt="QR" width={110} height={110} style={{ borderRadius: 8 }} />}
              <span className="stack g8 grow" style={{ minWidth: 0 }}>
                <code className="truncate">{link}</code>
                <span className="row g8" style={{ flexWrap: "wrap" }}>
                  <Button size="sm" icon="copy" onClick={() => { void navigator.clipboard?.writeText(link); toast(tr("Havola nusxalandi", "Ссылка скопирована", "Link copied")); }}>{tr("Nusxa", "Копировать", "Copy")}</Button>
                  <Button size="sm" icon="share" onClick={() => { if (navigator.share) void navigator.share({ title: room.name, text, url: link }).catch(() => undefined); else { void navigator.clipboard?.writeText(text); toast(tr("Nusxalandi", "Скопировано", "Copied")); } }}>{tr("Ulashish", "Поделиться", "Share")}</Button>
                  <Button size="sm" icon="send" onClick={() => setSharing((s) => !s)}>{tr("Do‘st yoki guruhga", "Другу или в группу", "To a friend or room")}</Button>
                </span>
              </span>
            </div>
            {sharing && <ShareTargets text={text} exceptRoom={room.id} onDone={() => setSharing(false)} />}
          </div>
        )}
        {isAdmin && room.kind !== "saved" && (
          <div className="stack g8">
            <Field label={tr("Nomi", "Название", "Name")}><input className="input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim().length >= 2 && name !== room.name && void act(() => cg.update(room, { name }))} /></Field>
            <Field label={tr("Tavsif", "Описание", "Description")}><input className="input" value={desc} maxLength={300} onChange={(e) => setDesc(e.target.value)} onBlur={() => desc !== room.description && void act(() => cg.update(room, { description: desc }))} /></Field>
            <label className="row g8 t-small"><input type="checkbox" checked={room.visibility === "public"} onChange={(e) => void act(() => cg.update(room, { visibility: e.target.checked ? "public" : "private" }))} />{tr("Ochiq (havola bilan bir bosishda qo‘shiladi)", "Открытая (вступление по ссылке)", "Public (join in one tap with the link)")}</label>
          </div>
        )}
        {isAdmin && room.kind !== "saved" && <AddFriends room={room} />}
        {reqs.length > 0 && (
          <div className="stack g8">
            <strong>{tr("Qo‘shilish so‘rovlari", "Запросы на вступление", "Join requests")}</strong>
            {reqs.map((r) => (
              <div key={r.id} className="row between g8"><span className="row g8"><Avatar name={person(r.userId).name} src={person(r.userId).avatar} size={28} />{person(r.userId).name}</span>
                <span className="row g8"><Button size="sm" variant="primary" onClick={() => act(() => cg.decide(room, r, true))}>{tr("Qabul", "Принять", "Accept")}</Button><Button size="sm" onClick={() => act(() => cg.decide(room, r, false))}>{tr("Rad", "Отклонить", "Decline")}</Button></span></div>
            ))}
          </div>
        )}
        {room.kind !== "saved" && (
          <div className="stack g8">
            <strong>{tr("Haftalik faollik", "Активность за неделю", "This week")}</strong>
            <p className="t-small secondary">{tr(`${stats.active} / ${room.members.length} a’zo yozdi · ${stats.total} xabar`, `${stats.active} из ${room.members.length} писали · ${stats.total} сообщений`, `${stats.active} of ${room.members.length} members posted · ${stats.total} messages`)}</p>
            {stats.top.map(([u, n], i) => <span key={u} className="t-small">{["🥇", "🥈", "🥉"][i]} {person(u).name} · {n}</span>)}
          </div>
        )}
        <div className="stack g8">
          <strong>{tr("A’zolar", "Участники", "Members")} · {room.members.length}/{ROOM_MAX}</strong>
          {room.members.map((u) => (
            <div key={u} className="row between g8">
              <span className="row g8"><Avatar name={person(u).name} src={person(u).avatar} size={28} />{person(u).name}{u === room.ownerId ? <span className="t-small muted">· {tr("egasi", "владелец", "owner")}</span> : room.admins.includes(u) ? <span className="t-small muted">· admin</span> : null}</span>
              {isAdmin && u !== me && u !== room.ownerId && (
                <span className="row g8">
                  {isOwner && <Button size="sm" onClick={() => act(() => cg.setAdmin(room, u, !room.admins.includes(u)))}>{room.admins.includes(u) ? tr("Admindan olish", "Снять админа", "Remove admin") : tr("Admin qilish", "Сделать админом", "Make admin")}</Button>}
                  <Button size="sm" variant="danger" onClick={() => act(() => cg.remove(room, u))}>{tr("Chiqarish", "Исключить", "Remove")}</Button>
                </span>
              )}
            </div>
          ))}
        </div>
        {!isOwner && <Button variant="danger" onClick={() => act(async () => { await cg.leave(room); onClose(); router.push("/app/chat?tab=rooms"); })}>{tr("Guruhdan chiqish", "Выйти из группы", "Leave")}</Button>}
      </div>
    </Dialog>
  );
}

/** Pick friends (direct chat) or another of my rooms and drop the link there. */
function ShareTargets({ text, exceptRoom, onDone }: { text: string; exceptRoom: string; onDone: () => void }) {
  const tr = useTr();
  const toast = useToast();
  const chats = useApi(() => api.chats());
  const { rooms } = useMyRooms();
  const friends = (chats.data ?? []).filter((c) => c.isFriend);
  const send = async (fn: () => Promise<unknown>) => { try { await fn(); toast(tr("Yuborildi", "Отправлено", "Sent")); onDone(); } catch { toast(tr("Yuborilmadi", "Не отправлено", "Not sent"), "error"); } };
  return (
    <div className="card pad stack g8" style={{ maxHeight: 220, overflow: "auto" }}>
      {friends.map((c) => <button key={c.person.id} type="button" className="row g8 btn btn-ghost btn-sm" onClick={() => send(() => api.sendMessage(c.person.id, text, null))}><Avatar name={c.person.fullName} src={c.person.avatar} size={24} />{c.person.fullName}</button>)}
      {(rooms ?? []).filter((r) => r.id !== exceptRoom && r.kind !== "saved" && (r.kind === "group" || r.admins.includes(cloud.currentUid() ?? ""))).map((r) => <button key={r.id} type="button" className="row g8 btn btn-ghost btn-sm" onClick={() => send(() => cg.send(r, text))}><GroupMark name={r.name} color={r.color} size={24} />{r.name}</button>)}
      {friends.length === 0 && (rooms ?? []).length < 2 && <p className="t-small muted">{tr("Hali do‘st yoki boshqa guruh yo‘q", "Пока нет друзей или других групп", "No friends or other rooms yet")}</p>}
    </div>
  );
}


/** Admins pick friends and add them to the room in one go. */
function AddFriends({ room }: { room: Room }) {
  const tr = useTr();
  const toast = useToast();
  const f = useApi(() => api.friendsOverview());
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState<string[]>([]);
  const candidates = (f.data?.friends ?? []).filter((x) => !room.members.includes(x.id));
  if (!f.data || candidates.length === 0) return null;
  return (
    <div className="stack g8">
      <Button size="sm" icon="plus" onClick={() => setOpen((o) => !o)}>{tr("Do‘stlarni qo‘shish", "Добавить друзей", "Add friends")}</Button>
      {open && (
        <div className="card pad stack g8" style={{ maxHeight: 220, overflow: "auto" }}>
          {candidates.map((x) => (
            <label key={x.id} className="row g8"><input type="checkbox" checked={pick.includes(x.id)} onChange={(e) => setPick((p) => (e.target.checked ? [...p, x.id] : p.filter((y) => y !== x.id)))} /><Avatar name={x.fullName} src={x.avatar} size={24} />{x.fullName}</label>
          ))}
          <Button variant="primary" size="sm" disabled={pick.length === 0} onClick={async () => { try { await cg.addMembers(room, pick); setPick([]); setOpen(false); toast(tr("Qo‘shildi", "Добавлено", "Added")); } catch (e) { toast(errMsg(e, tr), "error"); } }}>{tr(`${pick.length} kishini qo‘shish`, `Добавить: ${pick.length}`, `Add ${pick.length}`)}</Button>
        </div>
      )}
    </div>
  );
}
