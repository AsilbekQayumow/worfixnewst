/**
 * Server-only: email through Resend (https://resend.com), over its plain HTTP API — no SDK, it runs on Workers.
 *
 * Configure with the Worker secret RESEND_API_KEY (never in code or chat). Optional vars:
 *   MAIL_FROM  the sender, default "WORFIX <noreply@worfix.site>" (the domain must be verified in Resend)
 *   MAIL_TO    where contact-form messages go, default asilbekqayumov28@gmail.com
 * Without RESEND_API_KEY nothing is sent: mailReady() is false, the callers fall back (Firebase's own
 * verification / reset emails, a plain mailto link for the contact form).
 */
import type { Lang } from "../domain/types";

export const mailReady = () => !!process.env.RESEND_API_KEY?.trim();
export const mailFrom = () => process.env.MAIL_FROM?.trim() || "WORFIX <noreply@worfix.site>";
export const mailTo = () => process.env.MAIL_TO?.trim() || "asilbekqayumov28@gmail.com";
export const siteUrl = () => (process.env.SITE_URL ?? process.env.URL ?? "https://worfix.site").replace(/\/+$/, "");

export const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Header and subject values must stay on one line (no header injection through a name or an address). */
export const oneLine = (s: string, max = 200) => s.replace(/[\r\n\t]+/g, " ").trim().slice(0, max);

export const EMAIL = /^[^\s@<>"',;]{1,64}@[^\s@<>"',;]{1,255}\.[^\s@<>"',;]{2,63}$/;

export interface MailInput {
  to: string | string[];
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  /** Resend de-duplicates a retried request with the same key (valid 24 hours) */
  idempotencyKey?: string;
}

/** Sends one email. Never throws: returns { ok:false } and logs why. */
export async function sendMail(m: MailInput): Promise<{ ok: boolean; id?: string; status?: number }> {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) return { ok: false };
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
        ...(m.idempotencyKey ? { "idempotency-key": m.idempotencyKey.slice(0, 256) } : {}),
      },
      body: JSON.stringify({
        from: mailFrom(),
        to: Array.isArray(m.to) ? m.to : [m.to],
        subject: oneLine(m.subject, 200),
        html: m.html,
        text: m.text,
        ...(m.replyTo ? { reply_to: m.replyTo } : {}),
      }),
    });
    if (!res.ok) {
      console.warn("[mail] Resend", res.status, (await res.text().catch(() => "")).slice(0, 300));
      return { ok: false, status: res.status };
    }
    const j = (await res.json().catch(() => ({}))) as { id?: string };
    return { ok: true, id: j.id, status: res.status };
  } catch (e) {
    console.warn("[mail] Resend request failed:", (e as Error).message);
    return { ok: false };
  }
}

/* ───────────── the look: one table layout every email shares ───────────── */

const BRAND = { accent: "#1fa84a", bg: "#f4f8f1", card: "#ffffff", text: "#17261b", muted: "#5d6d62", line: "#dbe6d9" };

const FOOT: Record<Lang, { sent: string; why: string; site: string }> = {
  uz: { sent: "Bu xat WORFIX ko‘ngillilar platformasidan yuborildi.", why: "Agar bu xatni siz kutmagan bo‘lsangiz, uni e’tiborsiz qoldiring.", site: "worfix.site" },
  ru: { sent: "Это письмо отправлено платформой волонтёров WORFIX.", why: "Если вы не ждали это письмо, просто проигнорируйте его.", site: "worfix.site" },
  en: { sent: "This email was sent by the WORFIX volunteer platform.", why: "If you did not expect it, you can ignore it.", site: "worfix.site" },
};

interface Layout { lang: Lang; title: string; preheader: string; paragraphs: string[]; cta?: { label: string; url: string }; note?: string }

/** One finished email: { html, text } from a title, paragraphs (plain text, escaped here) and an optional button. */
export function layout(o: Layout): { html: string; text: string } {
  const f = FOOT[o.lang];
  const p = o.paragraphs.map((x) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.55;color:${BRAND.text}">${escapeHtml(x).replace(/\n/g, "<br>")}</p>`).join("");
  const btn = o.cta
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0 8px"><tr><td style="background:${BRAND.accent};border-radius:10px"><a href="${escapeHtml(o.cta.url)}" style="display:inline-block;padding:13px 22px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none">${escapeHtml(o.cta.label)}</a></td></tr></table>` +
      `<p style="margin:10px 0 0;font-size:12px;line-height:1.5;color:${BRAND.muted};word-break:break-all">${escapeHtml(o.cta.url)}</p>`
    : "";
  const note = o.note ? `<p style="margin:18px 0 0;font-size:13px;line-height:1.5;color:${BRAND.muted}">${escapeHtml(o.note)}</p>` : "";
  const html = `<!doctype html><html lang="${o.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(o.title)}</title></head>
<body style="margin:0;padding:0;background:${BRAND.bg};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(o.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.bg}"><tr><td align="center" style="padding:28px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px">
<tr><td style="padding:0 4px 14px;font-size:20px;font-weight:800;letter-spacing:.02em;color:${BRAND.accent}">WORFIX</td></tr>
<tr><td style="background:${BRAND.card};border:1px solid ${BRAND.line};border-radius:16px;padding:28px 26px">
<h1 style="margin:0 0 16px;font-size:21px;line-height:1.3;color:${BRAND.text}">${escapeHtml(o.title)}</h1>${p}${btn}${note}
</td></tr>
<tr><td style="padding:16px 8px 0;font-size:12px;line-height:1.5;color:${BRAND.muted}">${escapeHtml(f.sent)} ${escapeHtml(f.why)}<br><a href="${siteUrl()}" style="color:${BRAND.muted}">${f.site}</a></td></tr>
</table></td></tr></table></body></html>`;
  const text = [o.title, "", ...o.paragraphs, ...(o.cta ? ["", `${o.cta.label}: ${o.cta.url}`] : []), ...(o.note ? ["", o.note] : []), "", "—", `${f.sent} ${f.why}`, siteUrl()].join("\n");
  return { html, text };
}

/* ───────────── the emails ───────────── */

export function verifyEmail(lang: Lang, url: string) {
  const t = {
    uz: { subject: "WORFIX: emailingizni tasdiqlang", title: "Emailingizni tasdiqlang", pre: "Hisobingizni faollashtirish uchun bir marta bosing", body: ["WORFIX’ga xush kelibsiz. Hisobingizni faollashtirish uchun email manzilingizni tasdiqlang."], cta: "Emailni tasdiqlash", note: "Havola cheklangan vaqt amal qiladi." },
    ru: { subject: "WORFIX: подтвердите email", title: "Подтвердите email", pre: "Одно нажатие, чтобы активировать аккаунт", body: ["Добро пожаловать в WORFIX. Подтвердите адрес почты, чтобы активировать аккаунт."], cta: "Подтвердить email", note: "Ссылка действует ограниченное время." },
    en: { subject: "WORFIX: confirm your email", title: "Confirm your email", pre: "One click to activate your account", body: ["Welcome to WORFIX. Confirm your email address to activate your account."], cta: "Confirm email", note: "The link works for a limited time." },
  }[lang];
  return { subject: t.subject, ...layout({ lang, title: t.title, preheader: t.pre, paragraphs: t.body, cta: { label: t.cta, url }, note: t.note }) };
}

export function resetEmail(lang: Lang, url: string) {
  const t = {
    uz: { subject: "WORFIX: parolni tiklash", title: "Parolni tiklash", pre: "Yangi parol o‘rnatish havolasi", body: ["Hisobingiz uchun parolni tiklash so‘rovi keldi. Yangi parol o‘rnatish uchun tugmani bosing."], cta: "Yangi parol o‘rnatish", note: "So‘rovni siz yubormagan bo‘lsangiz, hech narsa qilmang: parolingiz o‘zgarmaydi." },
    ru: { subject: "WORFIX: восстановление пароля", title: "Восстановление пароля", pre: "Ссылка для нового пароля", body: ["Для вашего аккаунта запрошено восстановление пароля. Нажмите кнопку, чтобы задать новый."], cta: "Задать новый пароль", note: "Если запрос отправляли не вы, ничего не делайте: пароль не изменится." },
    en: { subject: "WORFIX: reset your password", title: "Reset your password", pre: "Your link to set a new password", body: ["A password reset was requested for your account. Press the button to set a new one."], cta: "Set a new password", note: "If you did not ask for this, do nothing: your password stays as it is." },
  }[lang];
  return { subject: t.subject, ...layout({ lang, title: t.title, preheader: t.pre, paragraphs: t.body, cta: { label: t.cta, url }, note: t.note }) };
}

/** What the team gets when someone uses the contact form. */
export function contactToTeam(f: { name: string; email: string; message: string; lang: Lang; page?: string }) {
  const { html, text } = layout({
    lang: "en",
    title: `Contact form: ${oneLine(f.name, 80)}`,
    preheader: oneLine(f.message, 90),
    paragraphs: [f.message, `From: ${oneLine(f.name, 80)} <${f.email}>\nLanguage: ${f.lang}${f.page ? `\nPage: ${oneLine(f.page, 200)}` : ""}`],
    note: "Press Reply: the answer goes to the sender.",
  });
  return { subject: `WORFIX contact: ${oneLine(f.name, 60)}`, html, text };
}

/** The sender's own confirmation, in their language. */
export function contactAck(lang: Lang, name: string, message: string) {
  const t = {
    uz: { subject: "WORFIX: xabaringiz qabul qilindi", title: "Xabaringizni oldik", pre: "Tez orada javob beramiz", body: [`Salom, ${name}. Xabaringiz bizga yetib keldi, tez orada javob beramiz.`, "Siz yozgan matn:"], note: "Bu avtomatik xat. Javob uchun shu xatga javob yozishingiz ham mumkin." },
    ru: { subject: "WORFIX: ваше сообщение получено", title: "Мы получили ваше сообщение", pre: "Скоро ответим", body: [`Здравствуйте, ${name}. Ваше сообщение дошло, мы скоро ответим.`, "Ваш текст:"], note: "Это автоматическое письмо. Вы можете ответить на него." },
    en: { subject: "WORFIX: we got your message", title: "We got your message", pre: "We will reply soon", body: [`Hello, ${name}. Your message reached us and we will reply soon.`, "What you wrote:"], note: "This is an automatic email. You can reply to it." },
  }[lang];
  return { subject: t.subject, ...layout({ lang, title: t.title, preheader: t.pre, paragraphs: [t.body[0], t.body[1], message], note: t.note }) };
}

/** An in-app notification as an email (certificate, organization decision, promo code). */
export function notificationEmail(lang: Lang, n: { title: string; body: string; url: string | null }) {
  const cta = { uz: "WORFIX’da ochish", ru: "Открыть в WORFIX", en: "Open in WORFIX" }[lang];
  return { subject: `WORFIX: ${oneLine(n.title, 120)}`, ...layout({ lang, title: n.title, preheader: n.body, paragraphs: [n.body], cta: n.url ? { label: cta, url: n.url } : undefined }) };
}

/** Notification keys worth an email (everything else stays in the app and the push). */
export const EMAIL_NOTIFICATIONS = new Set(["n.certificate", "n.orgApproved", "n.orgRejected", "n.promoIssued"]);
