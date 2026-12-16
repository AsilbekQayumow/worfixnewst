"use client";
/**
 * v20: a reaction picker like Telegram's: the quick row, and "+" opens a big panel with recent emoji and
 * seven groups (faces, hands, hearts, nature, food, fun, things). Picking one makes it burst over the message.
 */
import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { REACTIONS, REACTION_GROUPS, recentReactions, rememberReaction } from "@/lib/store/reactions";

export function ReactionPicker({ mine, onPick }: { mine: (e: string) => boolean; onPick: (e: string) => void }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const [tab, setTab] = useState("recent");
  useEffect(() => { const r = recentReactions(); setRecent(r); if (!r.length) setTab(REACTION_GROUPS[0].id); }, []);
  const pick = (e: string) => { rememberReaction(e); onPick(e); };
  const groups = [...(recent.length ? [{ id: "recent", icon: "🕘", list: recent }] : []), ...REACTION_GROUPS];
  const cur = groups.find((g) => g.id === tab) ?? groups[0];
  return (
    <>
      <div className="msg-reacts">
        {REACTIONS.map((e, i) => (
          <button key={e} type="button" role="menuitem" style={{ ["--i" as string]: i }} data-on={mine(e) || undefined} onClick={() => pick(e)} aria-label={t("chat.react", { e })}>{e}</button>
        ))}
        <button type="button" role="menuitem" className="msg-reacts-plus" onClick={() => setOpen((x) => !x)} aria-label={t("chat.moreReacts")} aria-expanded={open}>{open ? "×" : "+"}</button>
      </div>
      {open && (
        <div className="rx-panel" role="group" aria-label={t("chat.moreReacts")}>
          <div className="rx-tabs" role="tablist">
            {groups.map((g) => (
              <button key={g.id} type="button" role="tab" aria-selected={g.id === cur.id} aria-label={t(`rx.${g.id}`)} title={t(`rx.${g.id}`)} onClick={() => setTab(g.id)}>{g.icon}</button>
            ))}
          </div>
          <p className="rx-head">{t(`rx.${cur.id}`)}</p>
          <div className="rx-grid" role="tabpanel">
            {cur.list.map((e) => (
              <button key={e} type="button" role="menuitem" data-on={mine(e) || undefined} onClick={() => pick(e)} aria-label={t("chat.react", { e })}>{e}</button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

/** The chosen emoji grows, flies up and bursts into small copies over the message. */
export function ReactionBurst({ e }: { e: string }) {
  return (
    <span className="rx-burst" aria-hidden="true">
      <span className="rx-burst-main">{e}</span>
      {Array.from({ length: 8 }, (_, i) => <span key={i} className="rx-burst-bit" style={{ ["--i" as string]: i }}>{e}</span>)}
    </span>
  );
}
