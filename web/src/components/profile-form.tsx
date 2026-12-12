"use client";
import { useEffect, useRef, useState } from "react";
import { CATEGORIES, type Category } from "@/lib/domain/types";
import { detectLocation, loadGeo, type GeoCountry } from "@/lib/geo";
import { useErrorText, useI18n } from "@/lib/i18n";
import { api, ValidationError, type SelfUser } from "@/lib/store/api";
import { avatarFromFile } from "@/lib/store/media";
import { MAP_COLORS, personColor } from "@/lib/map-colors";
import { AVATAR_PRESETS, PresetArt } from "./avatar-presets";
import { CATEGORY_ICON, Icon } from "./icons";
import { Avatar, Button, Checkbox, Field, Notice, Select, TextArea, TextInput, useToast } from "./ui";
import { UZ_DISTRICTS } from "@/lib/geo/uz-districts";
import { PlacePicker, type PlaceValue } from "./place-picker";
import { cityOfDistrict } from "@/lib/domain/validation";
import { matchDistrict, matchMahalla } from "@/lib/game/places";

/** Comma-separated tags input. */
function TagsInput({ label, value, onChange, placeholder, error }: { label: string; value: string[]; onChange: (v: string[]) => void; placeholder?: string; error?: string }) {
  const [text, setText] = useState(value.join(", "));
  useEffect(() => { setText(value.join(", ")); }, [value]);
  return (
    <TextInput label={label} value={text} placeholder={placeholder} error={error}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => onChange(text.split(",").map((s) => s.trim()).filter(Boolean))} />
  );
}

export function ProfileForm({ me, onboarding, onSaved }: { me: SelfUser; onboarding?: boolean; onSaved?: () => void }) {
  const { t } = useI18n();
  const errText = useErrorText();
  const toast = useToast();
  const [form, setForm] = useState({
    fullName: me.fullName, username: me.username.startsWith("user_") && onboarding ? "" : me.username, bio: me.bio, country: me.country || "Uzbekistan",
    province: me.province, city: me.city, feedVisible: me.feedVisible, languages: me.languages.length ? me.languages : ["O'zbek"], skills: me.skills, school: me.school ?? "",
    interests: me.interests as Category[], district: me.district ?? "", mahalla: me.mahalla ?? "",
    districtId: me.districtId ?? null as number | null, mahallaId: me.mahallaId ?? null as string | null,
  });
  // v7: older profiles typed their district and mahalla; match them to the list once
  useEffect(() => {
    if (me.districtId || !me.district || (me.country && me.country !== "Uzbekistan")) return;
    const d = matchDistrict(me.province, me.district);
    if (!d) return;
    void matchMahalla(d.id, me.mahalla ?? "").then((m) => setForm((f) => (f.districtId ? f : { ...f, districtId: d.id, district: d.uz, mahallaId: m?.[0] ?? null, mahalla: m?.[1] ?? f.mahalla })));
  }, [me]);
  const needAge = Boolean(onboarding && me.role === "volunteer" && !me.birthYear);
  const [birthYear, setBirthYear] = useState("");
  const [guardian, setGuardian] = useState(false);
  const age = birthYear ? new Date().getFullYear() - Number(birthYear) : null;
  const [avatar, setAvatar] = useState<string | null>(me.avatar);
  const [mapColor, setMapColor] = useState<string | null>(me.mapColor ?? null);
  const [geo, setGeo] = useState<GeoCountry[]>([]);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => { void loadGeo().then(setGeo); }, []);
  const provinces = geo.find((g) => g.n === form.country)?.s ?? [];
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  const uz = form.country === "Uzbekistan";
  const place: PlaceValue = { province: form.province, districtId: form.districtId, district: form.district, mahallaId: form.mahallaId, mahalla: form.mahalla, missing: Boolean(form.districtId && !form.mahallaId && form.mahalla) };
  const setPlace = (p: PlaceValue) => setForm((f) => ({ ...f, province: p.province, districtId: p.districtId, district: p.district, mahallaId: p.mahallaId, mahalla: p.mahalla, city: p.district ? cityOfDistrict(p.district) : f.city }));
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null); setFields({});
    if (uz && me.role === "volunteer" && (!form.districtId || !form.mahalla.trim())) {
      setFields({ ...(form.districtId ? {} : { district: "v.pickDistrict" }), ...(form.mahalla.trim() ? {} : { mahalla: "v.pickMahalla" }) }); setError(t("v.check")); setBusy(false); return;
    }
    try {
      const ref = onboarding ? (() => { try { return localStorage.getItem("worfix.ref"); } catch { return null; } })() : null;
      const src = onboarding ? (() => { try { return localStorage.getItem("worfix.utm"); } catch { return null; } })() : null;
      await api.updateProfile(form, { avatar, mapColor, onboarded: onboarding, referredBy: ref, source: src, ...(needAge ? { birthYear: Number(birthYear) || 0, guardianConsent: guardian } : {}) });
      if (ref) try { localStorage.removeItem("worfix.ref"); } catch { /* private */ }
      if (src) try { localStorage.removeItem("worfix.utm"); } catch { /* private */ }
      toast(t("pf.saved"));
      onSaved?.();
    } catch (err) {
      if (err instanceof ValidationError) { setFields(err.fields); setError(t("v.check")); } else setError(errText(err));
    } finally { setBusy(false); }
  };

  return (
    <form className="stack g20" onSubmit={save} noValidate>
      {error && <Notice tone="bad">{error}</Notice>}
      <div className="row g16">
        <Avatar name={form.fullName || "?"} src={avatar} size={72} />
        <div className="stack g8">
          <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try { setAvatar(await avatarFromFile(f)); } catch (err) { toast(errText(err), "error"); }
          }} />
          <div className="row g8">
            <Button size="sm" icon="upload" onClick={() => file.current?.click()}>{t("pf.photo")}</Button>
            {avatar && <Button size="sm" variant="ghost" onClick={() => setAvatar(null)}>{t("pf.removePhoto")}</Button>}
          </div>
          <span className="t-small muted">{t("pf.photoHint")}</span>
        </div>
      </div>

      <fieldset className="stack g8">
        <legend className="label">{t("pf.presets")}</legend>
        <div className="avatar-picks" role="radiogroup" aria-label={t("pf.presets")}>
          {AVATAR_PRESETS.map((id) => (
            <button key={id} type="button" role="radio" aria-checked={avatar === `preset:${id}`} aria-label={id} className="avatar-pick"
              data-on={avatar === `preset:${id}` || undefined} onClick={() => setAvatar(`preset:${id}`)}>
              <PresetArt id={id} />
            </button>
          ))}
        </div>
      </fieldset>

      {me.role === "volunteer" && (
        <fieldset className="stack g8">
          <legend className="label">{t("pf.mapColor")}</legend>
          <div className="row g8 wrap" role="radiogroup" aria-label={t("pf.mapColor")}>
            <button type="button" role="radio" aria-checked={!mapColor} className="color-pick auto" data-on={!mapColor || undefined}
              style={{ ["--c" as string]: personColor(me.id) }} onClick={() => setMapColor(null)}>{t("pf.autoColor")}</button>
            {MAP_COLORS.map((c) => (
              <button key={c} type="button" role="radio" aria-checked={mapColor === c} aria-label={c} className="color-pick"
                data-on={mapColor === c || undefined} style={{ ["--c" as string]: c }} onClick={() => setMapColor(c)} />
            ))}
          </div>
          <span className="t-small muted">{t("pf.mapColorHint")}</span>
        </fieldset>
      )}

      <div className="grid cols-2">
        <TextInput label={t("auth.fullName")} value={form.fullName} onChange={(e) => set("fullName", e.target.value)} error={fields.fullName} autoComplete="name" />
        <TextInput label={t("pf.username")} value={form.username} onChange={(e) => set("username", e.target.value.toLowerCase())} error={fields.username} hint={t("pf.usernameHint")} autoComplete="username" spellCheck={false} />
      </div>
      <TextArea label={t("pf.bio")} value={form.bio} onChange={(e) => set("bio", e.target.value)} error={fields.bio} maxLength={280} rows={2} hint={`${form.bio.length} / 280`} />

      <div className="stack g12">
        <div className="row between wrap g8">
          <span className="label">{t("pf.location")}</span>
          <Button size="sm" variant="ghost" icon="crosshair" loading={locating} onClick={async () => {
            setLocating(true);
            try { const d = await detectLocation(); setForm((f) => ({ ...f, ...d, ...(d.province !== f.province ? { districtId: null, district: "", mahallaId: null, mahalla: "" } : {}) })); } catch (err) { toast(errText(err), "error"); } finally { setLocating(false); }
          }}>{t("pf.detect")}</Button>
        </div>
        <div className={uz ? "grid cols-2" : "grid cols-3"}>
          <Select label={t("org.country")} value={form.country} onChange={(e) => setForm((f) => ({ ...f, country: e.target.value, province: "", districtId: null, mahallaId: null }))} error={fields.country}>
            {!geo.length && <option>{form.country}</option>}
            {geo.map((g) => <option key={g.c} value={g.n}>{g.n === "Uzbekistan" ? t("sc.uzbekistan") : g.n}</option>)}
          </Select>
          {!uz && (
            <Select label={t("pf.province")} value={form.province} onChange={(e) => set("province", e.target.value)} disabled={!provinces.length}>
              <option value="">—</option>
              {provinces.map((p) => <option key={p} value={p}>{p}</option>)}
            </Select>
          )}
          <TextInput label={t("org.city")} value={form.city} onChange={(e) => set("city", e.target.value)} error={fields.city} />
        </div>
        {uz ? <PlacePicker value={place} onChange={setPlace} errors={fields} /> : (
          <div className="grid cols-2">
            <TextInput label={t("pf.district")} value={form.district} list="uz-districts" onChange={(e) => set("district", e.target.value)} error={fields.district} hint={t("pf.districtHint")} />
            <TextInput label={t("pf.mahalla")} value={form.mahalla} onChange={(e) => set("mahalla", e.target.value)} error={fields.mahalla} placeholder={t("pf.mahallaPh")} />
            <datalist id="uz-districts">{(UZ_DISTRICTS[form.province] ?? []).map((d) => <option key={d} value={d} />)}</datalist>
          </div>
        )}
        <p className="t-small muted">{t("pf.areaWhy")}</p>
      </div>
      {needAge && (
        <div className="grid cols-2">
          <TextInput label={t("auth.birthYear")} type="number" inputMode="numeric" min={1900} max={new Date().getFullYear()} value={birthYear} onChange={(e) => setBirthYear(e.target.value)} error={fields.birthYear} />
          {age !== null && age >= 15 && age < 18 && <Checkbox checked={guardian} onChange={setGuardian} error={fields.guardianConsent}>{t("auth.guardian")}</Checkbox>}
        </div>
      )}

      <Field label={t("pf.interests")} hint={t("pf.interestsHint")} error={fields.interests}>
        <div className="row g8 wrap">
          {CATEGORIES.map((c) => {
            const on = form.interests.includes(c);
            return (
              <button key={c} type="button" className="chip" aria-pressed={on} onClick={() => set("interests", on ? form.interests.filter((x) => x !== c) : [...form.interests, c])}>
                <Icon name={CATEGORY_ICON[c]} size={16} />{t(`cat.${c}`)}
              </button>
            );
          })}
        </div>
      </Field>

      <div className="grid cols-2">
        <TagsInput label={t("pf.skills")} value={form.skills} onChange={(v) => set("skills", v)} placeholder={t("pf.skillsPh")} />
        <TextInput label={t("sl.school")} hint={t("sl.schoolHint")} value={form.school ?? ""} onChange={(e) => set("school", e.target.value)} maxLength={80} />
        <TagsInput label={t("pf.languages")} value={form.languages} onChange={(v) => set("languages", v)} error={fields.languages} />
      </div>

      <div className="row g12">
        <Button type="submit" variant="primary" loading={busy}>{onboarding ? t("pf.finish") : t("a.save")}</Button>
      </div>
    </form>
  );
}
