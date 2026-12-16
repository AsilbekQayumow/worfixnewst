"use client";
import { useState } from "react";
import { CATEGORIES, type Category } from "@/lib/domain/types";
import { cityOfDistrict } from "@/lib/domain/validation";
import { useErrorText, useI18n } from "@/lib/i18n";
import { api, ValidationError, type SelfUser } from "@/lib/store/api";
import { CATEGORY_ICON, Icon } from "./icons";
import { PlacePicker, type PlaceValue } from "./place-picker";
import { Button, Checkbox, Notice, TextInput } from "./ui";

/**
 * v16: the whole start in one short screen: name, birth year, mahalla, what you like.
 * Photo, bio, skills, languages and map colour wait in Profile → Edit.
 */
export function QuickStart({ me, onDone }: { me: SelfUser; onDone: () => void }) {
  const { t } = useI18n();
  const errText = useErrorText();
  const [name, setName] = useState(me.fullName);
  const [birthYear, setBirthYear] = useState(me.birthYear ? String(me.birthYear) : "");
  const [guardian, setGuardian] = useState(false);
  const [place, setPlace] = useState<PlaceValue>({
    province: me.province, districtId: me.districtId ?? null, district: me.district ?? "", mahallaId: me.mahallaId ?? null, mahalla: me.mahalla ?? "", missing: false,
  });
  const [likes, setLikes] = useState<Category[]>(me.interests as Category[]);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const age = birthYear.length === 4 ? new Date().getFullYear() - Number(birthYear) : null;
  const needAge = !me.birthYear;

  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null); setFields({});
    const miss: Record<string, string> = {};
    if (!place.districtId) miss.district = "v.pickDistrict";
    if (!place.mahalla.trim()) miss.mahalla = "v.pickMahalla";
    if (!likes.length) miss.interests = "v.interests";
    if (Object.keys(miss).length) { setFields(miss); setError(t("v.check")); setBusy(false); return; }
    try {
      const ref = (() => { try { return localStorage.getItem("worfix.ref"); } catch { return null; } })();
      const src = (() => { try { return localStorage.getItem("worfix.utm"); } catch { return null; } })();
      await api.updateProfile({
        fullName: name, username: me.username, bio: me.bio, country: "Uzbekistan", province: place.province,
        city: place.district ? cityOfDistrict(place.district) : me.city || place.province, feedVisible: me.feedVisible,
        languages: me.languages.length ? me.languages : ["O'zbek"], skills: me.skills, interests: likes, school: me.school ?? "",
        district: place.district, mahalla: place.mahalla, districtId: place.districtId, mahallaId: place.mahallaId,
      }, { onboarded: true, referredBy: ref, source: src, ...(needAge ? { birthYear: Number(birthYear) || 0, guardianConsent: guardian } : {}) });
      if (ref) try { localStorage.removeItem("worfix.ref"); } catch { /* private */ }
      if (src) try { localStorage.removeItem("worfix.utm"); } catch { /* private */ }
      onDone();
    } catch (err) {
      if (err instanceof ValidationError) { setFields(err.fields); setError(t("v.check")); } else setError(errText(err));
    } finally { setBusy(false); }
  };

  const fe = (k: string) => (fields[k] ? t(fields[k]) : undefined);
  return (
    <form className="qs stack g20" onSubmit={go} noValidate>
      <div className="stack g8">
        <h1 className="signin-title" style={{ textAlign: "left" }}>{t("qs.title")}</h1>
        <p className="signin-sub">{t("qs.sub")}</p>
      </div>
      {error && <Notice tone="bad">{error}</Notice>}
      <div className="grid cols-2 qs-row">
        <TextInput label={t("qs.name")} value={name} onChange={(e) => setName(e.target.value)} error={fe("fullName")} autoComplete="name" />
        {needAge && (
          <TextInput label={t("auth.birthYear")} inputMode="numeric" placeholder="2006" value={birthYear}
            onChange={(e) => setBirthYear(e.target.value.replace(/\D/g, "").slice(0, 4))} error={fe("birthYear")} />
        )}
      </div>
      {needAge && age !== null && age >= 15 && age < 18 && (
        <Checkbox checked={guardian} onChange={setGuardian} error={fields.guardianConsent}>{t("auth.guardian")}</Checkbox>
      )}
      <fieldset className="stack g8" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="label" style={{ marginBottom: 4 }}>{t("qs.where")}</legend>
        <PlacePicker value={place} onChange={setPlace} errors={fields} />
      </fieldset>
      <fieldset className="stack g8" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="label" style={{ marginBottom: 4 }}>{t("qs.likes")}</legend>
        <div className="row g8 wrap">
          {CATEGORIES.map((c) => {
            const on = likes.includes(c);
            return (
              <button key={c} type="button" className="chip" aria-pressed={on} onClick={() => setLikes(on ? likes.filter((x) => x !== c) : [...likes, c])}>
                <Icon name={CATEGORY_ICON[c]} size={16} />{t(`cat.${c}`)}
              </button>
            );
          })}
        </div>
        <span className={fields.interests ? "t-small bad-text" : "t-small muted"}>{fields.interests ? t(fields.interests) : t("qs.likesHint")}</span>
      </fieldset>
      <Button type="submit" variant="primary" size="lg" loading={busy} block>{t("qs.go")}</Button>
    </form>
  );
}
