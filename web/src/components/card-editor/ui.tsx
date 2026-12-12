"use client";
import { BRAND } from "@/lib/cards/types";

export function Field({ label, children, row }: { label?: string; children: React.ReactNode; row?: boolean }) {
  return <div className={`ce-field${row ? " ce-row" : ""}`}>{label && <span className="ce-label">{label}</span>}{children}</div>;
}
export function Slider({ label, value, min, max, step = 1, onChange, unit = "" }: { label: string; value: number; min: number; max: number; step?: number; onChange(v: number): void; unit?: string }) {
  return (
    <div className="ce-field">
      <div className="ce-between"><span className="ce-label">{label}</span><span className="ce-val">{Math.round(value * 100) / 100}{unit}</span></div>
      <input type="range" min={min} max={max} step={step} value={Math.min(max, Math.max(min, value))} onChange={(e) => onChange(Number(e.target.value))} className="ce-range" aria-label={label} />
    </div>
  );
}
export function NumInput({ label, value, onChange, step = 1 }: { label: string; value: number; onChange(v: number): void; step?: number }) {
  return (
    <label className="ce-num"><span>{label}</span>
      <input type="number" inputMode="decimal" step={step} value={Math.round(value * 100) / 100} onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) onChange(v); }} />
    </label>
  );
}
export function ColorField({ label, value, onChange, swatches = BRAND }: { label: string; value: string; onChange(v: string): void; swatches?: string[] }) {
  const hex = /^#[0-9a-f]{6}$/i.test(value) ? value : "#ffffff";
  return (
    <div className="ce-field">
      <span className="ce-label">{label}</span>
      <div className="ce-colors">
        {swatches.map((c) => <button key={c} type="button" className={`ce-sw${c.toLowerCase() === value.toLowerCase() ? " on" : ""}`} style={{ background: c }} onClick={() => onChange(c)} aria-label={`${label}: ${c}`} />)}
        <label className="ce-sw ce-pick" aria-label={`${label}: boshqa rang`}><input type="color" value={hex} onChange={(e) => onChange(e.target.value)} /><span>+</span></label>
      </div>
    </div>
  );
}
export function Seg<T extends string | number>({ options, value, onChange, label }: { options: { v: T; t: React.ReactNode; title?: string }[]; value: T; onChange(v: T): void; label?: string }) {
  return (
    <div className="ce-field">
      {label && <span className="ce-label">{label}</span>}
      <div className="ce-seg" role="group" aria-label={label}>{options.map((o) => <button key={String(o.v)} type="button" title={o.title} className={o.v === value ? "on" : ""} onClick={() => onChange(o.v)}>{o.t}</button>)}</div>
    </div>
  );
}
export function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange(v: boolean): void }) {
  return <button type="button" role="switch" aria-checked={on} className={`ce-toggle${on ? " on" : ""}`} onClick={() => onChange(!on)}><span>{label}</span><i /></button>;
}
export function Btn({ children, onClick, kind, disabled, title, wide }: { children: React.ReactNode; onClick?(): void; kind?: "primary" | "danger" | "ghost"; disabled?: boolean; title?: string; wide?: boolean }) {
  return <button type="button" title={title} disabled={disabled} onClick={onClick} className={`ce-btn${kind ? ` ${kind}` : ""}${wide ? " wide" : ""}`}>{children}</button>;
}
export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="ce-sec"><h3>{title}</h3>{children}</section>;
}
