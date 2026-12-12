"use client";
/** v15: voice messages. Record up to 60 s (small Opus/AAC file, kept with the message), play with a progress bar. */
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "./icons";

export type Voice = { data: string; dur: number };
const MAX_S = 60;

const pickMime = () => {
  if (typeof MediaRecorder === "undefined") return "";
  for (const m of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"]) if (MediaRecorder.isTypeSupported(m)) return m;
  return "";
};
export const canRecordVoice = () => typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== "undefined";
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function useVoiceRecorder(onDone: (v: Voice) => void | Promise<void>, onError: (kind: "denied" | "failed") => void) {
  const [recording, setRecording] = useState(false);
  const [secs, setSecs] = useState(0);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const stream = useRef<MediaStream | null>(null);
  const started = useRef(0);
  const timer = useRef<number | null>(null);
  const send = useRef(true);
  const cb = useRef(onDone);
  cb.current = onDone;

  const cleanup = useCallback(() => {
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setRecording(false);
    setSecs(0);
  }, []);

  const finish = useCallback((doSend: boolean) => {
    send.current = doSend;
    const r = rec.current;
    if (r && r.state !== "inactive") r.stop(); else cleanup();
  }, [cleanup]);

  const start = useCallback(async () => {
    if (rec.current && rec.current.state !== "inactive") return;
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      stream.current = s;
      const mime = pickMime();
      const r = new MediaRecorder(s, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 24_000 });
      chunks.current = [];
      r.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data); };
      r.onstop = () => {
        const dur = Math.max(1, Math.round((Date.now() - started.current) / 1000));
        const blob = new Blob(chunks.current, { type: r.mimeType || mime || "audio/webm" });
        const wanted = send.current;
        cleanup();
        if (!wanted || dur < 1 || blob.size < 800) return;
        const fr = new FileReader();
        fr.onload = () => { const data = String(fr.result); if (data.length > 420_000) onError("failed"); else void cb.current({ data, dur: Math.min(dur, MAX_S + 2) }); };
        fr.onerror = () => onError("failed");
        fr.readAsDataURL(blob);
      };
      rec.current = r;
      started.current = Date.now();
      r.start(250);
      setRecording(true);
      setSecs(0);
      timer.current = window.setInterval(() => {
        const sec = (Date.now() - started.current) / 1000;
        setSecs(sec);
        if (sec >= MAX_S) finish(true);
      }, 250);
    } catch (e) {
      cleanup();
      onError((e as DOMException)?.name === "NotAllowedError" ? "denied" : "failed");
    }
  }, [cleanup, finish, onError]);

  useEffect(() => () => { if (rec.current && rec.current.state !== "inactive") { send.current = false; rec.current.stop(); } cleanup(); }, [cleanup]);
  return { recording, secs, start, stop: () => finish(true), cancel: () => finish(false) };
}

/** The bar that replaces the text box while recording. */
export function RecordingBar({ secs, onCancel, onSend, labels }: { secs: number; onCancel: () => void; onSend: () => void; labels: { cancel: string; send: string; recording: string } }) {
  return (
    <div className="row g12 grow" role="status" aria-live="polite" style={{ minHeight: 44, padding: "0 4px" }}>
      <span className="rec-dot" aria-hidden />
      <span style={{ fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>{mmss(secs)}</span>
      <span className="t-small muted grow">{labels.recording}</span>
      <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>{labels.cancel}</button>
      <button type="button" className="btn btn-primary btn-sm btn-icon" onClick={onSend} aria-label={labels.send}><Icon name="send" size={16} /></button>
    </div>
  );
}

/** A voice bubble: play / pause and a progress bar. */
export function VoiceBubble({ audio, mine }: { audio: Voice; mine?: boolean }) {
  const el = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  useEffect(() => () => { el.current?.pause(); }, []);
  const toggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!el.current) {
      const a = new Audio(audio.data);
      a.ontimeupdate = () => setPos(a.currentTime);
      a.onended = () => { setPlaying(false); setPos(0); };
      a.onpause = () => setPlaying(false);
      a.onplay = () => setPlaying(true);
      el.current = a;
    }
    if (el.current.paused) void el.current.play().catch(() => setPlaying(false)); else el.current.pause();
  };
  const pct = Math.min(100, (100 * pos) / Math.max(1, audio.dur));
  return (
    <span className="row g8 voice-bubble" style={{ minWidth: 190 }}>
      <span role="button" tabIndex={0} className="voice-play" onClick={toggle} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") toggle(e as unknown as React.MouseEvent); }} aria-label={playing ? "Pause" : "Play"} data-mine={mine || undefined}>
        <Icon name={playing ? "pause" : "play"} size={16} />
      </span>
      <span className="grow" style={{ height: 4, borderRadius: 2, background: "color-mix(in oklab, currentColor 22%, transparent)", overflow: "hidden" }}>
        <span style={{ display: "block", height: "100%", width: `${pct}%`, background: "currentColor", transition: "width .25s linear" }} />
      </span>
      <span className="t-small" style={{ fontVariantNumeric: "tabular-nums" }}>{mmss(playing || pos ? pos : audio.dur)}</span>
    </span>
  );
}
