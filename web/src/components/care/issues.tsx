"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { careApi, careCall, carePhoto } from "@/lib/care/client";
import { ISSUE_KINDS, ISSUE_READY, type IssueKind, type IssueView } from "@/lib/care/core";
import { distanceM } from "@/lib/domain/checks";
import type { GeoPoint } from "@/lib/domain/types";
import { useErrorText, useFmt, useI18n } from "@/lib/i18n";
import { useApi } from "@/lib/store/hooks";
import { Hog, type HogPose } from "../hog";
import { Icon, type IconName } from "../icons";
import { PageHead } from "../shell";
import { TileMap } from "../tile-map";
import { Button, ButtonLink, Dialog, Empty, Field, Notice, Segmented, Skeleton, Status, TextArea, TextInput, useToast } from "../ui";
import { PhotoField, type CarePic } from "./photo-field";
import { PlaceField, useNear } from "./place";

export const ISSUE_ICON: Record<IssueKind, IconName> = { trash: "trash", water: "droplet", green: "leaf", play: "users", animals: "paw", other: "alert" };
const POSE: Record<IssueKind, HogPose> = { trash: "litter", water: "river", green: "waterer", play: "team", animals: "dog", other: "point" };

export function IssuePic({ x, big = false }: { x: Pick<IssueView, "photoId" | "kind">; big?: boolean }) {
  const src = carePhoto(x.photoId, !big);
  // eslint-disable-next-line @next/next/no-img-element
  return <span className={`cr-pic cr-k-${x.kind}`} data-big={big || undefined}>{src ? <img src={src} alt="" loading="lazy" decoding="async" /> : <Hog pose={POSE[x.kind]} />}</span>;
}

export function IssuesScreen({ org = false }: { org?: boolean }) {
  const { t } = useI18n();
  const params = useSearchParams();
  const near = useNear();
  const q = useApi(() => careApi.issues());
  const [tab, setTab] = useState<"open" | "mine" | "fixed">("open");
  const [adding, setAdding] = useState(params.get("new") === "1");
  const [sel, setSel] = useState<string | null>(params.get("id"));
  const list = useMemo(() => {
    const d = (x: GeoPoint) => (near ? distanceM(near, x) : 0);
    return (q.data ?? []).map((x) => ({ ...x, far: near ? d(x) : null }))
      .filter((x) => (tab === "fixed" ? x.status === "fixed" : tab === "mine" ? x.mine || x.voted : x.status !== "fixed"))
      .sort((a, b) => (tab === "open" ? (org ? b.votes - a.votes : near ? Math.round((a.far ?? 0) / 3000) - Math.round((b.far ?? 0) / 3000) || b.votes - a.votes : b.votes - a.votes) : 0));
  }, [q.data, near, tab, org]);
  const around = list.filter((x) => x.far === null || x.far < 25_000);
  const pins = (around.length ? around : list).slice(0, 80);
  const one = q.data?.find((x) => x.id === sel) ?? null;
  return (
    <div className="stack g24 enter">
      <PageHead title={t("iss.title")} sub={org ? t("iss.subOrg") : t("iss.sub")} actions={!org && <Button variant="primary" icon="camera" onClick={() => setAdding(true)}>{t("iss.add")}</Button>} />
      {!org && (
        <section className="cr-hero cr-coral">
          <div className="stack g8"><h2 className="t-h2">{t("iss.heroTitle")}</h2><ol className="cr-steps"><li>{t("iss.s1")}</li><li>{t("iss.s2", { n: ISSUE_READY })}</li><li>{t("iss.s3")}</li></ol></div>
          <Hog pose="loud" />
        </section>
      )}
      {pins.length > 0 && <TileMap height={280} animateRoute={false} label={t("iss.mapLabel")} markers={[...(near && around.length ? [{ lat: near.lat, lng: near.lng, kind: "me" as const }] : []), ...pins.map((x) => ({ lat: x.lat, lng: x.lng, kind: "spot" as const, tone: x.status === "fixed" ? "ok" as const : "issue" as const, label: x.title, onTap: () => setSel(x.id) }))]} />}
      <Segmented value={tab} onChange={setTab} label={t("iss.title")} items={[{ value: "open", label: t("iss.tabOpen") }, ...(org ? [] : [{ value: "mine" as const, label: t("iss.tabMine") }]), { value: "fixed", label: t("iss.tabFixed") }]} />
      {!q.data ? (q.error ? <Notice tone="warn">{t("cr.offline")}</Notice> : <Skeleton rows={3} height={120} />) : list.length === 0 ? (
        <div className="card"><Empty icon="alert" pose={tab === "fixed" ? "think" : "map"} title={t(`iss.none.${tab}`)} body={tab === "open" && !org ? t("iss.noneBody") : undefined} action={!org && tab !== "fixed" ? <Button variant="primary" icon="camera" onClick={() => setAdding(true)}>{t("iss.add")}</Button> : undefined} /></div>
      ) : (
        <div className="cr-list">{list.map((x) => <IssueCard key={x.id} x={x} org={org} onOpen={() => setSel(x.id)} reload={q.reload} />)}</div>
      )}
      {adding && <AddIssue onClose={() => setAdding(false)} onDone={(id) => { setAdding(false); q.reload(); setSel(id); }} />}
      {one && <IssueDialog x={one} org={org} onClose={() => setSel(null)} reload={q.reload} />}
    </div>
  );
}

function Votes({ x }: { x: IssueView }) {
  const { t } = useI18n();
  const n = Math.min(ISSUE_READY, x.votes);
  return (
    <span className="cr-votes" title={t("iss.votes", { n: x.votes })}>
      <span className="cr-pips" aria-hidden>{Array.from({ length: ISSUE_READY }, (_, i) => <i key={i} data-on={i < n || undefined} />)}</span>
      <span className="t-small secondary">{x.votes >= ISSUE_READY ? t("iss.enough", { n: x.votes }) : t("iss.need", { n: x.votes, of: ISSUE_READY })}</span>
    </span>
  );
}
function VoteButton({ x, reload, block }: { x: IssueView; reload: () => void; block?: boolean }) {
  const { t } = useI18n();
  const toast = useToast();
  const errText = useErrorText();
  const [busy, setBusy] = useState(false);
  if (x.status !== "open") return null;
  if (x.mine) return <span className="t-small muted">{t("iss.yours")}</span>;
  return <Button size={block ? "lg" : "sm"} block={block} variant={x.voted ? "secondary" : "primary"} icon={x.voted ? "check" : "hands"} loading={busy} aria-pressed={x.voted} onClick={async (e) => {
    e.stopPropagation(); setBusy(true);
    try { await careCall("issues.vote", { id: x.id, on: !x.voted }); reload(); } catch (err) { toast(errText(err), "error"); } finally { setBusy(false); }
  }}>{x.voted ? t("iss.voted") : t("iss.vote")}</Button>;
}
function IssueStatus({ x }: { x: IssueView }) {
  const { t } = useI18n();
  return x.status === "planned" ? <Status tone="info">{t("iss.planned")}</Status> : x.status === "fixed" ? <Status tone="ok">{t("iss.fixed")}</Status> : null;
}
function IssueCard({ x, org, onOpen, reload }: { x: IssueView & { far: number | null }; org: boolean; onOpen: () => void; reload: () => void }) {
  const { t } = useI18n();
  const f = useFmt();
  return (
    <article className="cr-card">
      <button type="button" className="cr-open" onClick={onOpen} aria-label={x.title}><IssuePic x={x} /></button>
      <div className="stack g8" style={{ minWidth: 0 }}>
        <span className="row g8 wrap t-small secondary"><span className="row g4"><Icon name={ISSUE_ICON[x.kind]} size={14} />{t(`iss.k.${x.kind}`)}</span><IssueStatus x={x} /></span>
        <button type="button" className="cr-title" onClick={onOpen}>{x.title}</button>
        <span className="t-small secondary truncate">{[x.place, x.far !== null ? f.distance(x.far) : "", f.relative(x.createdAt)].filter(Boolean).join(" · ")}</span>
        {x.status === "open" && <div className="row between g8 wrap"><Votes x={x} />{org ? <ButtonLink size="sm" variant="primary" icon="plus" href={`/org/missions/new?issue=${x.id}`}>{t("iss.toMission")}</ButtonLink> : <VoteButton x={x} reload={reload} />}</div>}
        {x.status === "planned" && x.missionId && <Link className="link t-small" href={org ? `/missions/${x.missionId}` : `/app/missions/${x.missionId}`}>{t("iss.seeMission")}</Link>}
      </div>
    </article>
  );
}

function IssueDialog({ x, org, onClose, reload }: { x: IssueView; org: boolean; onClose: () => void; reload: () => void }) {
  const { t } = useI18n();
  const f = useFmt();
  const toast = useToast();
  const errText = useErrorText();
  const [busy, setBusy] = useState("");
  const [sure, setSure] = useState(false);
  const act = async (op: "issues.fixed" | "issues.remove" | "issues.flag", ok: string) => {
    setBusy(op);
    try { await careCall(op, { id: x.id }); toast(t(ok)); reload(); onClose(); } catch (e) { toast(errText(e), "error"); } finally { setBusy(""); }
  };
  return (
    <Dialog open onClose={onClose} title={t(`iss.k.${x.kind}`)} wide>
      <div className="stack g16">
        <IssuePic x={x} big />
        <div className="stack g8">
          <span className="row g8 wrap"><IssueStatus x={x} /><span className="t-small secondary">{[x.author, x.place, f.relative(x.createdAt)].filter(Boolean).join(" · ")}</span></span>
          <h3 className="t-h2">{x.title}</h3>
          {x.note && <p className="secondary">{x.note}</p>}
        </div>
        {x.status === "open" && <Votes x={x} />}
        {x.status === "open" && (org ? <ButtonLink block size="lg" variant="primary" icon="plus" href={`/org/missions/new?issue=${x.id}`}>{t("iss.toMission")}</ButtonLink> : <VoteButton x={x} reload={reload} block />)}
        {x.status === "planned" && x.missionId && <ButtonLink block size="lg" variant="primary" icon="flag" href={org ? `/missions/${x.missionId}` : `/app/missions/${x.missionId}`}>{t("iss.seeMission")}</ButtonLink>}
        <a className="btn btn-secondary btn-block" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${x.lat},${x.lng}`}><Icon name="route" size={18} />{t("nx.route")}</a>
        <div className="row g8 wrap">
          {x.canRemove && x.status !== "fixed" && <Button size="sm" icon="checkCircle" loading={busy === "issues.fixed"} onClick={() => act("issues.fixed", "iss.fixedToast")}>{t("iss.markFixed")}</Button>}
          {x.canRemove && (sure ? <Button size="sm" variant="danger" loading={busy === "issues.remove"} onClick={() => act("issues.remove", "iss.removed")}>{t("iss.removeSure")}</Button> : <Button size="sm" variant="ghost" icon="trash" onClick={() => setSure(true)}>{t("iss.remove")}</Button>)}
          {!x.mine && <Button size="sm" variant="ghost" icon="flag" loading={busy === "issues.flag"} onClick={() => act("issues.flag", "iss.flagged")}>{t("iss.flag")}</Button>}
        </div>
      </div>
    </Dialog>
  );
}

function AddIssue({ onClose, onDone }: { onClose: () => void; onDone: (id: string) => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const errText = useErrorText();
  const [pic, setPic] = useState<CarePic | null>(null);
  const [at, setAt] = useState<GeoPoint | null>(null);
  const [v, setV] = useState({ title: "", note: "", place: "", kind: "trash" as IssueKind });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const all = useApi(() => careApi.issues());
  // somebody may have shown the same thing already: a vote there helps more than a second report
  const twin = at ? all.data?.find((x) => x.status === "open" && x.kind === v.kind && distanceM(x, at) < 60) : undefined;
  const send = async () => {
    setError(null);
    if (!pic) { setError(t("cr.e.photo")); return; }
    if (v.title.trim().length < 5) { setError(t("cr.e.title")); return; }
    if (!at) { setError(t("cr.e.place")); return; }
    setBusy(true);
    try { const r = await careCall<{ id: string }>("issues.add", { ...v, ...at, photo: pic }); toast(t("iss.added")); onDone(r.id); } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} title={t("iss.add")} wide footer={<><Button variant="ghost" onClick={onClose}>{t("a.cancel")}</Button><Button variant="primary" icon="send" loading={busy} onClick={send}>{t("iss.send")}</Button></>}>
      <div className="stack g16">
        <PhotoField value={pic} onChange={setPic} hint={t("iss.photoHint")} />
        <Field label={t("iss.kind")}><div className="row g8 wrap">{ISSUE_KINDS.map((k) => <button key={k} type="button" className="chip" aria-pressed={v.kind === k} onClick={() => setV((s) => ({ ...s, kind: k }))}><Icon name={ISSUE_ICON[k]} size={16} />{t(`iss.k.${k}`)}</button>)}</div></Field>
        <TextInput label={t("iss.what")} value={v.title} maxLength={80} placeholder={t("iss.whatPh")} onChange={(e) => setV((s) => ({ ...s, title: e.target.value }))} />
        <PlaceField value={at} onChange={setAt} />
        {twin && <Notice tone="info">{t("iss.twin")} <strong>{twin.title}</strong></Notice>}
        <TextInput label={t("sg.place")} value={v.place} maxLength={120} placeholder={t("iss.placePh")} onChange={(e) => setV((s) => ({ ...s, place: e.target.value }))} />
        <TextArea label={t("sg.note")} rows={2} maxLength={300} value={v.note} onChange={(e) => setV((s) => ({ ...s, note: e.target.value }))} />
        <p className="t-small muted">{t("iss.public")}</p>
        {error && <Notice tone="bad">{error}</Notice>}
      </div>
    </Dialog>
  );
}

/** Admin: problems hidden after several complaints. */
export function HiddenIssues() {
  const { t } = useI18n();
  const toast = useToast();
  const errText = useErrorText();
  const q = useApi(() => careApi.hidden());
  const act = async (op: "issues.restore" | "issues.remove", id: string) => { try { await careCall(op, { id }); q.reload(); } catch (e) { toast(errText(e), "error"); } };
  if (!q.data) return q.error ? <Notice tone="warn">{t("cr.offline")}</Notice> : <Skeleton rows={2} />;
  if (!q.data.length) return <div className="card"><Empty icon="checkCircle" pose="sleep" title={t("iss.noHidden")} /></div>;
  return <div className="cr-list">{q.data.map((x) => (
    <article key={x.id} className="cr-card"><IssuePic x={x} /><div className="stack g8" style={{ minWidth: 0 }}><strong>{x.title}</strong><span className="t-small secondary">{x.note || x.place}</span>
      <div className="row g8 wrap"><Button size="sm" icon="eye" onClick={() => act("issues.restore", x.id)}>{t("iss.restore")}</Button><Button size="sm" variant="danger" icon="trash" onClick={() => act("issues.remove", x.id)}>{t("iss.remove")}</Button></div></div></article>
  ))}</div>;
}
