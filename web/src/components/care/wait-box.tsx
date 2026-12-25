"use client";
import { useState } from "react";
import { careApi, careCall } from "@/lib/care/client";
import { useErrorText, useI18n } from "@/lib/i18n";
import { useApi } from "@/lib/store/hooks";
import { Hog } from "../hog";
import { Button, useToast } from "../ui";

/** Shown when a mission is full: get in line, and the place comes to you when somebody drops out. */
export function WaitBox({ missionId }: { missionId: string }) {
  const { t } = useI18n();
  const toast = useToast();
  const errText = useErrorText();
  const q = useApi(() => careApi.wait(missionId), [missionId]);
  const [busy, setBusy] = useState(false);
  const pos = q.data?.position ?? null;
  const act = async (op: "wait.join" | "wait.leave", ok: string) => { setBusy(true); try { await careCall(op, { missionId }); toast(t(ok)); q.reload(); } catch (e) { toast(errText(e), "error"); } finally { setBusy(false); } };
  return (
    <div className="cr-wait">
      <Hog pose="wait" />
      <div className="stack g4"><strong>{pos ? t("wl.pos", { n: pos }) : t("wl.full")}</strong><span className="t-small">{pos ? t("wl.posBody") : q.data?.count ? t("wl.count", { n: q.data.count }) : t("wl.body")}</span></div>
      <Button block size="lg" variant={pos ? "secondary" : "primary"} loading={busy} onClick={() => act(pos ? "wait.leave" : "wait.join", pos ? "wl.leftToast" : "wl.joinedToast")}>{pos ? t("wl.leave") : t("wl.join")}</Button>
    </div>
  );
}
