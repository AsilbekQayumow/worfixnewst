"use client";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { Button, Segmented, useToast } from "@/components/ui";
import { Icon } from "@/components/icons";
import { useAct } from "@/components/game";
import { useI18n } from "@/lib/i18n";
import { useApi } from "@/lib/store/hooks";
import { api } from "@/lib/store/api";
import {
  FLAG_H, FLAG_PALETTE, FLAG_PRESETS, FLAG_W, blankFlag, fillFlag, flagClash, pixelFlagSvg, readFlag, stamp,
} from "@/lib/game/pixel-flag";
import { buzz } from "@/lib/fx";

/** A small picture of a pixel flag (for the preset strip, the gallery and previews). */
export function PixelFlagArt({ data, cell = 3, className }: { data: string; cell?: number; className?: string }) {
  const svg = useMemo(() => pixelFlagSvg(data, cell), [data, cell]);
  return <span className={className ?? "pf-art"} aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />;
}

/**
 * v10: draw your own flag (32 × 20). Drag to paint with a 1–3 pixel brush, optionally mirrored; the fill tool floods
 * one colour. A live meter shows whether the flag is its own: nearly the same as another flag is refused.
 * A group's leader draws the group flag here too.
 */
export function PixelFlagEditor({ mine, group, hasArea, onDone }: {
  mine: string | null;
  group: { id: string; name: string; flag: string | null; leader: boolean } | null;
  hasArea: boolean;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const { run, busy } = useAct();
  const [scope, setScope] = useState<"me" | "group">("me");
  const current = scope === "me" ? readFlag(mine) : readFlag(group?.flag);
  const canEdit = scope === "me" || Boolean(group?.leader);
  const [data, setData] = useState(readFlag(mine) ?? blankFlag("0"));
  const [color, setColor] = useState("3");
  const [tool, setTool] = useState<"pen" | "bucket">("pen");
  const [size, setSize] = useState(1);
  const [mirror, setMirror] = useState(false);
  const history = useRef<string[]>([]);
  const painting = useRef(false);
  const grid = useRef<HTMLDivElement>(null);
  const gallery = useApi(() => api.flagGallery());

  const switchScope = (s: "me" | "group") => {
    setScope(s);
    history.current = [];
    setData((s === "me" ? readFlag(mine) : readFlag(group?.flag)) ?? blankFlag("0"));
  };

  // one colour is an empty field: nothing to compare or save yet
  const blank = /^(.)\1*$/.test(data);
  // v10.1: is it its own? (the server checks the same way)
  const clash = useMemo(() => {
    if (blank) return null;
    const selfId = scope === "me" ? null : `g_${group?.id}`;
    const others = (gallery.data ?? []).filter((f) => !(scope === "me" ? f.mine && f.kind === "user" : f.id === selfId)).map((f) => ({ id: f.id, name: f.name, data: f.data }));
    return flagClash(data, others);
  }, [data, blank, gallery.data, scope, group?.id]);

  const push = (next: string) => {
    if (next === data) return;
    history.current = [...history.current.slice(-60), data];
    setData(next);
  };
  const cellAt = (e: React.PointerEvent) => {
    const r = grid.current!.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * FLAG_W);
    const y = Math.floor(((e.clientY - r.top) / r.height) * FLAG_H);
    return x >= 0 && y >= 0 && x < FLAG_W && y < FLAG_H ? { x, y } : null;
  };
  const paint = (x: number, y: number, first: boolean) => {
    if (tool === "bucket") {
      if (first) { let next = fillFlag(data, x, y, color); if (mirror) next = fillFlag(next, FLAG_W - 1 - x, y, color); push(next); buzz(10); }
      return;
    }
    setData((d) => {
      const next = stamp(d, x, y, color, size, mirror);
      if (next === d) return d;
      if (first) history.current = [...history.current.slice(-60), d];
      return next;
    });
  };
  const onDown = (e: React.PointerEvent) => {
    if (!canEdit) return;
    const c = cellAt(e);
    if (!c) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    painting.current = true;
    paint(c.x, c.y, true);
  };
  const onMove = (e: React.PointerEvent) => {
    if (!painting.current || tool !== "pen") return;
    const c = cellAt(e);
    if (c) paint(c.x, c.y, false);
  };
  const onUp = () => { painting.current = false; };
  const undo = () => { const prev = history.current.pop(); if (prev) setData(prev); };

  const save = () => run("pf", { t: "pixelFlag", data, scope }, () => { toast(t("pf.saved")); onDone(); });
  const remove = () => run("pfx", { t: "pixelFlag", data: null, scope }, () => { toast(t("pf.removed")); onDone(); });
  const presetName = (id: string) => t(`pf.preset.${id.replace("preset:", "")}`);

  return (
    <div className="pf stack g16">
      {group && (
        <Segmented value={scope} onChange={switchScope} label={t("pf.title")} items={[
          { value: "me", label: t("pf.mine") },
          { value: "group", label: t("pf.group") },
        ]} />
      )}
      <p className="t-small secondary">{scope === "me" ? t("pf.lead") : group?.leader ? t("pf.groupLead") : t("pf.groupOnly")}</p>

      {canEdit ? (
        <>
          <div className="pf-stage">
            <div
              ref={grid} className="pf-grid" data-tool={tool} role="img" aria-label={t("pf.title")}
              style={{ ["--w" as string]: FLAG_W, ["--h" as string]: FLAG_H }}
              onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
            >
              {data.split("").map((c, i) => <span key={i} style={{ background: FLAG_PALETTE[parseInt(c, 16)] }} />)}
              {mirror && <i className="pf-axis" aria-hidden="true" />}
            </div>
          </div>

          <div className={`pf-unique${clash ? " is-clash" : ""}`} role="status">
            <Icon name={blank ? "edit" : clash ? "alert" : "checkCircle"} size={16} />
            <span>{blank ? t("pf.start") : clash
              ? t(clash.id.startsWith("preset:") ? "pf.clashPreset" : "pf.clash", { name: clash.id.startsWith("preset:") ? presetName(clash.id) : clash.name, p: Math.round(clash.same * 100), n: clash.need })
              : t("pf.unique")}</span>
          </div>

          <div className="pf-tools">
            <Segmented value={tool} onChange={setTool} label={t("pf.title")} items={[
              { value: "pen", label: <span className="row g8"><Icon name="edit" size={16} />{t("pf.pen")}</span> },
              { value: "bucket", label: <span className="row g8"><Icon name="droplet" size={16} />{t("pf.bucket")}</span> },
            ]} />
            <div className="pf-sizes" role="radiogroup" aria-label={t("pf.brush")}>
              {[1, 2, 3].map((n) => (
                <button key={n} type="button" role="radio" aria-checked={size === n} aria-label={`${t("pf.brush")} ${n}`} className="pf-size" onClick={() => setSize(n)}>
                  <i style={{ width: 3 + n * 4, height: 3 + n * 4 }} />
                </button>
              ))}
            </div>
            <button type="button" className="pf-toggle" aria-pressed={mirror} onClick={() => setMirror((x) => !x)}><Icon name="layers" size={16} />{t("pf.mirror")}</button>
            <Button size="sm" variant="ghost" icon="arrowLeft" onClick={undo} disabled={!history.current.length}>{t("pf.undo")}</Button>
            <Button size="sm" variant="ghost" onClick={() => push(blankFlag("0"))}>{t("pf.clear")}</Button>
          </div>

          <div className="pf-palette" role="radiogroup" aria-label={t("pf.color")}>
            {FLAG_PALETTE.map((hex, i) => {
              const k = i.toString(16);
              return <button key={k} type="button" role="radio" aria-checked={color === k} aria-label={hex} className="pf-swatch" style={{ background: hex }} onClick={() => { setColor(k); buzz(6); }} />;
            })}
          </div>

          <section className="stack g8">
            <h3 className="t-small secondary">{t("pf.presets")}</h3>
            <div className="pf-presets">
              {FLAG_PRESETS.map((p) => (
                <button key={p.id} type="button" className="pf-preset" onClick={() => push(p.data)} aria-label={t(`pf.preset.${p.id}`)}>
                  <PixelFlagArt data={p.data} cell={2} />
                  <span className="t-meta">{t(`pf.preset.${p.id}`)}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="pf-preview">
            <span className="pf-pole" aria-hidden="true"><PixelFlagArt data={data} cell={2} className="pf-cloth" /></span>
            <span className="t-small secondary">{hasArea ? t("pf.preview") : t("pf.noArea")}</span>
          </section>

          <div className="row g8 pf-actions wrap">
            <Link href="/app/flags" className="btn btn-ghost"><Icon name="image" size={18} />{t("pf.gallery")}</Link>
            {current && <Button variant="ghost" loading={busy === "pfx"} onClick={remove}>{t("pf.remove")}</Button>}
            <Button variant="primary" icon="flag" className="grow" loading={busy === "pf"} disabled={blank || Boolean(clash)} onClick={save}>{t("pf.save")}</Button>
          </div>
        </>
      ) : (
        <div className="pf-preview">
          {current ? <span className="pf-pole" aria-hidden="true"><PixelFlagArt data={current} cell={2} className="pf-cloth" /></span> : null}
          <span className="t-small secondary">{current ? group?.name : t("pf.none")}</span>
        </div>
      )}
    </div>
  );
}
