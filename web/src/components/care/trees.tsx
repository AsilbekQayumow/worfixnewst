"use client";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { careApi, careCall, carePhoto } from "@/lib/care/client";
import { TREE_COINS, TREE_KINDS, TREE_NEAR_M, type TreeKind, type TreeState, type TreeView } from "@/lib/care/core";
import { distanceM } from "@/lib/domain/checks";
import type { GeoPoint } from "@/lib/domain/types";
import { useErrorText, useFmt, useI18n } from "@/lib/i18n";
import { useApi } from "@/lib/store/hooks";
import { getPosition } from "@/lib/store/media";
import { Hog } from "../hog";
import { Icon } from "../icons";
import { PageHead } from "../shell";
import { TileMap } from "../tile-map";
import { Button, Dialog, Empty, Field, Notice, Segmented, Skeleton, Status, TextInput, useToast } from "../ui";
import { PhotoField, type CarePic } from "./photo-field";
import { PlaceField, useNear } from "./place";

const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const TONE = { alive: "ok", weak: "warn", gone: "bad", new: "neutral" } as const;

export function TreesScreen() {
  const { t } = useI18n();
  const f = useFmt();
  const params = useSearchParams();
  const near = useNear();
  const q = useApi(() => careApi.trees());
  const [tab, setTab] = useState<"due" | "mine" | "all">("due");
  const [adding, setAdding] = useState(params.get("new") === "1");
  const [sel, setSel] = useState<string | null>(params.get("id"));
  const items = useMemo(() => (q.data?.items ?? []).map((x) => ({ ...x, far: near ? distanceM(near, x) : null })), [q.data, near]);
  const list = items.filter((x) => (tab === "due" ? x.due : tab === "mine" ? x.mine : true)).sort((a, b) => (tab === "mine" ? 0 : (a.far ?? 0) - (b.far ?? 0))).slice(0, 60);
  const around = items.filter((x) => x.far === null || x.far < 25_000);
  const s = q.data?.stats;
  const one = items.find((x) => x.id === sel) ?? null;
  return (
    <div className="stack g24 enter">
      <PageHead title={t("tr2.title")} sub={t("tr2.sub")} actions={<Button variant="primary" icon="plus" onClick={() => setAdding(true)}>{t("tr2.add")}</Button>} />
      <section className="cr-hero cr-lime">
        <div className="stack g8">
          {s && s.share !== null ? <><span className="cr-big num">{s.share}%</span><h2 className="t-h3">{t("tr2.living", { n: s.living, of: s.checked })}</h2><p className="t-small">{t("tr2.planted", { n: s.planted })}</p></>
            : <><h2 className="t-h2">{t("tr2.heroTitle")}</h2><p>{t("tr2.heroBody")}</p></>}
        </div>
        <Hog pose="inspect" />
      </section>
      {around.length > 0 && <TileMap height={280} animateRoute={false} label={t("tr2.mapLabel")} markers={[...(near ? [{ lat: near.lat, lng: near.lng, kind: "me" as const }] : []), ...around.slice(0, 120).map((x) => ({ lat: x.lat, lng: x.lng, kind: "spot" as const, tone: x.state === "gone" ? "gone" as const : x.due ? "due" as const : "tree" as const, label: x.name || t(`tr2.k.${x.kind}`), onTap: () => setSel(x.id) }))]} />}
      <Segmented value={tab} onChange={setTab} label={t("tr2.title")} items={[{ value: "due", label: t("tr2.tabDue") }, { value: "mine", label: t("tr2.tabMine") }, { value: "all", label: t("tr2.tabAll") }]} />
      {!q.data ? (q.error ? <Notice tone="warn">{t("cr.offline")}</Notice> : <Skeleton rows={3} height={96} />) : list.length === 0 ? (
        <div className="card"><Empty icon="tree" pose={tab === "due" ? "sleep" : "plant"} title={t(`tr2.none.${tab}`)} body={t(`tr2.noneBody.${tab}`)} action={tab !== "due" ? <Button variant="primary" icon="plus" onClick={() => setAdding(true)}>{t("tr2.add")}</Button> : undefined} /></div>
      ) : (
        <div className="cr-list">{list.map((x) => (
          <button key={x.id} type="button" className="cr-card cr-tree" onClick={() => setSel(x.id)}>
            <TreePic x={x} />
            <span className="stack g4" style={{ minWidth: 0 }}>
              <strong className="truncate">{x.name || t(`tr2.k.${x.kind}`)}</strong>
              <span className="t-small secondary truncate">{[x.mine ? t("a.you") : x.author, x.far !== null ? f.distance(x.far) : "", t("tr2.since", { d: f.date(x.plantedAt) })].filter(Boolean).join(" · ")}</span>
              <span className="row g8 wrap"><Status tone={TONE[x.state]}>{t(`tr2.s.${x.state}`)}</Status>{x.due && <span className="cr-due">{t("tr2.dueNow", { n: x.dueMonth ?? 1 })}</span>}</span>
            </span>
          </button>
        ))}</div>
      )}
      {adding && <AddTree onClose={() => setAdding(false)} onDone={() => { setAdding(false); setTab("mine"); q.reload(); }} />}
      {one && <TreeDialog x={one} onClose={() => setSel(null)} reload={q.reload} />}
    </div>
  );
}

function TreePic({ x, big = false }: { x: TreeView; big?: boolean }) {
  const src = carePhoto(x.photoId || null, !big);
  // eslint-disable-next-line @next/next/no-img-element
  return <span className="cr-pic cr-k-green" data-big={big || undefined}>{src ? <img src={src} alt="" loading="lazy" decoding="async" /> : <Hog pose={x.state === "gone" ? "sorry" : "plant"} />}</span>;
}

function TreeDialog({ x, onClose, reload }: { x: TreeView & { far: number | null }; onClose: () => void; reload: () => void }) {
  const { t } = useI18n();
  const f = useFmt();
  const toast = useToast();
  const errText = useErrorText();
  const [checking, setChecking] = useState(false);
  const [pic, setPic] = useState<CarePic | null>(null);
  const [state, setState] = useState<TreeState | null>(null);
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    setError(null);
    if (!state) { setError(t("cr.e.state")); return; }
    if (!pic) { setError(t("cr.e.photo")); return; }
    setBusy(true);
    try {
      const p = await getPosition();
      const r = await careCall<{ coins: number }>("trees.check", { id: x.id, state, lat: p.lat, lng: p.lng, accuracy: p.accuracy, photo: pic });
      if (state !== "gone") void import("@/lib/fx").then(({ celebrate }) => celebrate(null, 60));
      toast(r.coins ? t("tr2.checkedCoins", { n: r.coins }) : t("tr2.checked")); reload(); onClose();
    } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} title={x.name || t(`tr2.k.${x.kind}`)} wide footer={checking ? <><Button variant="ghost" onClick={() => setChecking(false)}>{t("a.cancel")}</Button><Button variant="primary" loading={busy} onClick={send}>{t("tr2.send")}</Button></> : undefined}>
      {checking ? (
        <div className="stack g16">
          <Field label={t("tr2.how")}><div className="cr-states">{(["alive", "weak", "gone"] as const).map((s) => <button key={s} type="button" aria-pressed={state === s} data-s={s} onClick={() => setState(s)}><Icon name={s === "alive" ? "leaf" : s === "weak" ? "droplet" : "x"} size={20} /><strong>{t(`tr2.s.${s}`)}</strong><small>{t(`tr2.sh.${s}`)}</small></button>)}</div></Field>
          <PhotoField value={pic} onChange={setPic} hint={t("tr2.checkPhoto")} />
          <p className="t-small muted">{t("tr2.nearRule", { m: TREE_NEAR_M })}</p>
          {error && <Notice tone="bad">{error}</Notice>}
        </div>
      ) : (
        <div className="stack g16">
          <TreePic x={x} big />
          <span className="row g8 wrap"><Status tone={TONE[x.state]}>{t(`tr2.s.${x.state}`)}</Status><span className="t-small secondary">{[x.mine ? t("a.you") : x.author, t("tr2.since", { d: f.date(x.plantedAt) })].filter(Boolean).join(" · ")}</span></span>
          <ol className="cr-line">{[1, 3, 12].map((m) => { const c = x.checks.find((k) => k.month === m); return <li key={m} data-s={c?.state ?? (x.due && x.dueMonth === m ? "due" : undefined)}><i aria-hidden>{c ? <Icon name={c.state === "gone" ? "x" : "check"} size={14} /> : m}</i><span className="stack"><strong>{t("tr2.month", { n: m })}</strong><span className="t-small secondary">{c ? `${t(`tr2.s.${c.state}`)}, ${c.byName}` : x.dueMonth === m && x.dueAt ? (x.due ? t("tr2.now") : f.date(x.dueAt)) : "—"}</span></span></li>; })}</ol>
          {x.due ? <Button block size="lg" variant="primary" icon="camera" onClick={() => setChecking(true)}>{t("tr2.check")}</Button> : null}
          {x.due && <p className="t-small muted">{t("tr2.reward", { n: TREE_COINS })}</p>}
          <a className="btn btn-secondary btn-block" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${x.lat},${x.lng}`}><Icon name="route" size={18} />{t("nx.route")}</a>
          {x.mine && (sure ? <Button size="sm" variant="danger" loading={busy} onClick={async () => { setBusy(true); try { await careCall("trees.remove", { id: x.id }); reload(); onClose(); } catch (e) { toast(errText(e), "error"); } finally { setBusy(false); } }}>{t("iss.removeSure")}</Button> : <Button size="sm" variant="ghost" icon="trash" onClick={() => setSure(true)}>{t("iss.remove")}</Button>)}
        </div>
      )}
    </Dialog>
  );
}

function AddTree({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errText = useErrorText();
  const [pic, setPic] = useState<CarePic | null>(null);
  const [at, setAt] = useState<GeoPoint | null>(null);
  const [v, setV] = useState({ name: "", kind: "fruit" as TreeKind, date: today() });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setError(null);
    if (!pic) { setError(t("cr.e.photo")); return; }
    if (!at) { setError(t("cr.e.place")); return; }
    setBusy(true);
    try { await careCall("trees.add", { name: v.name, kind: v.kind, plantedAt: new Date(`${v.date}T12:00:00`).toISOString(), ...at, photo: pic }); toast(t("tr2.added")); onDone(); } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} title={t("tr2.add")} wide footer={<><Button variant="ghost" onClick={onClose}>{t("a.cancel")}</Button><Button variant="primary" icon="tree" loading={busy} onClick={send}>{t("tr2.save")}</Button></>}>
      <div className="stack g16">
        <PhotoField value={pic} onChange={setPic} hint={t("tr2.photoHint")} />
        <Field label={t("tr2.kind")}><div className="row g8 wrap">{TREE_KINDS.map((k) => <button key={k} type="button" className="chip" aria-pressed={v.kind === k} onClick={() => setV((s) => ({ ...s, kind: k }))}>{t(`tr2.k.${k}`)}</button>)}</div></Field>
        <div className="grid cols-2"><TextInput label={t("tr2.name")} value={v.name} maxLength={40} placeholder={t("tr2.namePh")} onChange={(e) => setV((s) => ({ ...s, name: e.target.value }))} /><TextInput label={t("tr2.date")} type="date" value={v.date} max={today()} onChange={(e) => setV((s) => ({ ...s, date: e.target.value }))} /></div>
        <PlaceField value={at} onChange={setAt} />
        {error && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}
