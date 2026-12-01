/**
 * v9 server work: email (Resend, see mail.ts).
 *  • handleContact    (POST /.netlify/functions/contact {name,email,message,lang,page,website}) — the contact form: one email to the
 *    team (reply goes to the sender) and one confirmation to the sender. `website` is a honeypot field humans never fill.
 *  • handleMailVerify (POST /.netlify/functions/mail-verify, Bearer ID token) — the signed-in user's verification email, in WORFIX's
 *    look and language instead of Firebase's default one.
 *  • handleMailReset  (POST /.netlify/functions/mail-reset {email,lang}) — the password-reset email. Always answers the same, so it
 *    cannot be used to find out who has an account.
 * All three answer 501 when email is not set up (no RESEND_API_KEY) and 502 when the link or the send failed: the browser then falls
 * back to Firebase's own email (verify / reset) or to a mailto link (contact), so nothing breaks while Resend is being set up.
 */
import type { Lang, UserProfile } from "../domain/types";
import { adminDb, adminReady, caller, tooMany } from "./admin";
import { EMAIL, contactAck, contactToTeam, mailReady, mailTo, oneLine, resetEmail, sendMail, siteUrl, verifyEmail } from "./mail";
import { langOf, sha256 } from "./push";

const json = (body: unknown, status = 200) => Response.json(body, { status });
const ipOf = (req: Request) => req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "?";
const asLang = (v: unknown): Lang => (v === "ru" || v === "en" ? v : "uz");
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const noMail = () => json({ error: "mail.notConfigured" }, 501);

/**
 * A limit that survives Worker restarts and works across instances: each allowed request creates one Firestore document
 * (mailLog/<key>_<day>_<n>), and the (perDay+1)-th create finds them all taken. Falls back to "allowed" when Firestore is not set up.
 */
async function underDailyLimit(key: string, perDay: number): Promise<boolean> {
  if (!adminReady()) return true;
  const db = adminDb();
  const day = new Date().toISOString().slice(0, 10);
  const id = (await sha256(key)).slice(0, 24);
  for (let i = 0; i < perDay; i++) {
    try {
      await db.batch().create(db.doc(`mailLog/${id}_${day}_${i}`), { at: new Date().toISOString() }).commit();
      return true;
    } catch { /* this slot is taken: try the next */ }
  }
  return false;
}

/* ───────────── contact form ───────────── */

export async function handleContact(req: Request): Promise<Response> {
  if (!mailReady()) return noMail();
  let b: Record<string, unknown>;
  try { b = (await req.json()) as Record<string, unknown>; } catch { return json({ error: "e.invalid" }, 400); }
  if (str(b.website, 200)) return json({ ok: true }); // the honeypot: a bot filled it, pretend it worked
  const name = oneLine(str(b.name, 200), 80);
  const email = str(b.email, 320).trim();
  const message = str(b.message, 6000).trim();
  const lang = asLang(b.lang);
  if (!name || !EMAIL.test(email) || message.length < 10 || message.length > 4000) return json({ error: "e.invalid" }, 400);
  const ip = ipOf(req);
  if (tooMany(`contact:ip:${ip}`, 3) || tooMany(`contact:e:${email.toLowerCase()}`, 3)) return json({ error: "e.tooMany" }, 429);
  if (!(await underDailyLimit(`contact:ip:${ip}`, 8)) || !(await underDailyLimit(`contact:e:${email.toLowerCase()}`, 5))) return json({ error: "e.tooMany" }, 429);

  const team = contactToTeam({ name, email, message, lang, page: str(b.page, 200) });
  const sent = await sendMail({ to: mailTo(), replyTo: email, ...team });
  if (!sent.ok) return json({ error: "mail.failed" }, 502);
  // the confirmation is a courtesy: the message is already delivered if it fails
  const ack = contactAck(lang, name, message);
  await sendMail({ to: email, replyTo: mailTo(), ...ack });
  return json({ ok: true });
}

/* ───────────── verification and reset emails ───────────── */

/** A Firebase action link (the same kind Firebase would email itself), made server-side so we can send it ourselves. */
async function actionLink(requestType: "VERIFY_EMAIL" | "PASSWORD_RESET", email: string): Promise<string | null> {
  if (!adminReady()) return null;
  const db = adminDb();
  if (db.emulator) return null;
  const url = `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(db.projectId)}/accounts:sendOobCode`;
  const headers = { authorization: `Bearer ${await db.token()}`, "content-type": "application/json" };
  for (const continueUrl of [`${siteUrl()}/login`, undefined]) {
    const res = await fetch(url, { method: "POST", headers, body: JSON.stringify({ requestType, email, returnOobLink: true, ...(continueUrl ? { continueUrl } : {}) }) }).catch(() => null);
    if (res?.ok) {
      const j = (await res.json().catch(() => ({}))) as { oobLink?: string };
      if (j.oobLink) return j.oobLink;
    }
    if (res && res.status === 400 && /EMAIL_NOT_FOUND/.test(await res.clone().text().catch(() => ""))) return null; // no such account
  }
  return null;
}

export async function handleMailVerify(req: Request): Promise<Response> {
  if (!mailReady() || !adminReady()) return noMail();
  const uid = await caller(req);
  if (!uid) return json({ error: "e.signIn" }, 401);
  if (tooMany(`mailv:${uid}`, 3) || !(await underDailyLimit(`mailv:${uid}`, 10))) return json({ error: "e.tooMany" }, 429);

  // who is this, and are they already verified: ask Firebase Auth with the caller's own ID token
  const key = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  const idToken = (req.headers.get("authorization") ?? "").slice(7);
  if (!key) return noMail();
  const look = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(key)}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ idToken }),
  }).catch(() => null);
  const acct = look?.ok ? ((await look.json().catch(() => ({}))) as { users?: { email?: string; emailVerified?: boolean }[] }).users?.[0] : undefined;
  if (!acct?.email) return json({ error: "mail.failed" }, 502);
  if (acct.emailVerified) return json({ ok: true, already: true });

  const link = await actionLink("VERIFY_EMAIL", acct.email);
  if (!link) return json({ error: "mail.failed" }, 502);
  const profile = (await adminDb().doc(`users/${uid}`).get()).data() as Partial<UserProfile> | undefined;
  const mail = verifyEmail(langOf(profile), link);
  const sent = await sendMail({ to: acct.email, ...mail });
  return sent.ok ? json({ ok: true }) : json({ error: "mail.failed" }, 502);
}

export async function handleMailReset(req: Request): Promise<Response> {
  if (!mailReady() || !adminReady()) return noMail();
  let b: Record<string, unknown>;
  try { b = (await req.json()) as Record<string, unknown>; } catch { return json({ error: "e.invalid" }, 400); }
  const email = str(b.email, 320).trim().toLowerCase();
  if (!EMAIL.test(email)) return json({ error: "e.invalid" }, 400);
  if (tooMany(`mailr:ip:${ipOf(req)}`, 5) || tooMany(`mailr:e:${email}`, 2) || !(await underDailyLimit(`mailr:e:${email}`, 5)) || !(await underDailyLimit(`mailr:ip:${ipOf(req)}`, 20))) {
    return json({ error: "e.tooMany" }, 429);
  }
  const link = await actionLink("PASSWORD_RESET", email);
  if (link) {
    const owner = (await adminDb().collection("users").where("email", "==", email).limit(1).get()).docs[0]?.data() as Partial<UserProfile> | undefined;
    await sendMail({ to: email, ...resetEmail(owner ? langOf(owner) : asLang(b.lang), link) });
  }
  // the same answer whether or not the account exists or the send worked
  return json({ ok: true });
}
