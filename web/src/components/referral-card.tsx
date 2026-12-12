"use client";
import { useState } from "react";
import { useI18n } from "@/lib/i18n";
import { REFERRAL_BONUS } from "@/lib/store/api";
import { Icon } from "./icons";
import { useMe } from "./providers";
import { Button } from "./ui";

/** v14 · proposal 27: an invitation link; the bonus waits for the friend's first approved mission. */
export function ReferralCard() {
  const { t } = useI18n();
  const { me } = useMe();
  const [copied, setCopied] = useState(false);
  if (!me || me.role !== "volunteer" || !me.username) return null;
  const link = `https://worfix.site/register?ref=${encodeURIComponent(me.username)}`;
  const text = `${t("rf.text")} ${link}`;
  return (
    <section className="card pad stack g12 ref14">
      <strong className="row g8"><Icon name="userPlus" size={18} />{t("rf.title")}</strong>
      <span className="t-small secondary">{t("rf.body", { n: REFERRAL_BONUS })}</span>
      <div className="row g8 wrap">
        <Button size="sm" icon="copy" onClick={() => { void navigator.clipboard?.writeText(link).then(() => setCopied(true)); }}>{copied ? t("rf.copied") : t("rf.copy")}</Button>
        <a className="btn btn-secondary btn-sm" href={`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(t("rf.text"))}`} target="_blank" rel="noreferrer"><Icon name="send" size={16} />Telegram</a>
        {typeof navigator !== "undefined" && "share" in navigator && <Button size="sm" variant="ghost" icon="share" onClick={() => void navigator.share({ text }).catch(() => undefined)}>{t("rf.share")}</Button>}
      </div>
    </section>
  );
}
