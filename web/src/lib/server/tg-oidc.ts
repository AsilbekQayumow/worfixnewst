/**
 * Log In With Telegram, the new way (OpenID Connect, like Mutolaa): the person taps "Telegram orqali kirish",
 * Telegram asks them to confirm in the Telegram app ("Tasdiqlash"), and the site gets their name, username,
 * photo and the phone number they agree to share.
 *
 *  GET /.netlify/functions/telegram-start?next=/app   → 302 to oauth.telegram.org/auth (code flow with PKCE)
 *  GET /.netlify/functions/telegram-callback?code&state → checks the ID token, opens the account,
 *       302 to /auth/telegram#wfxToken=<Firebase custom token>
 *
 * Needs TELEGRAM_CLIENT_ID and TELEGRAM_CLIENT_SECRET (BotFather → the bot → Login Widget), with
 * https://worfix.uz and https://worfix.uz/.netlify/functions/telegram-callback in its Allowed URLs.
 */
import { adminAccount, adminReady, tooMany } from "./admin";
import { createCustomToken } from "./firestore-rest";
import { openTelegramAccount } from "./tg-login";

const ISSUER = "https://oauth.telegram.org";
const AUTH_URL = `${ISSUER}/auth`;
const TOKEN_URL = `${ISSUER}/token`;
const JWKS_URL = `${ISSUER}/.well-known/jwks.json`;
const COOKIE = "wfx_tg";

export const oidcClientId = () => (process.env.TELEGRAM_CLIENT_ID ?? "").trim();
const clientSecret = () => (process.env.TELEGRAM_CLIENT_SECRET ?? "").trim();
export const oidcReady = () => Boolean(oidcClientId() && clientSecret());

const site = (req: Request) => (process.env.SITE_URL ?? new URL(req.url).origin).replace(/\/+$/, "");
const callbackUrl = (req: Request) => `${site(req)}/.netlify/functions/telegram-callback`;
const ipOf = (req: Request) => req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for") ?? "?";

/* ── base64url helpers ── */
export function b64url(bytes: Uint8Array | ArrayBuffer) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (const b of u) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function fromB64url(s: string) {
  const b = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b + "===".slice((b.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
const rand = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));
export async function pkceChallenge(verifier: string) {
  return b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
}
/** Only a path on this site may be the place to go back to. */
export const safeNext = (n: string | null | undefined) => (n && n.startsWith("/") && !n.startsWith("//") && !n.includes("\\") ? n.slice(0, 200) : "");

function readCookie(req: Request, name: string) {
  const m = new RegExp(`(?:^|;\\s*)${name}=([^;]+)`).exec(req.headers.get("cookie") ?? "");
  return m ? decodeURIComponent(m[1]) : null;
}
const cookieLine = (value: string, maxAge: number) =>
  `${COOKIE}=${encodeURIComponent(value)}; Path=/.netlify/functions/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;

function back(req: Request, hash: string, next = "") {
  const to = new URL("/auth/telegram", site(req));
  if (next) to.searchParams.set("next", next);
  return new Response(null, { status: 302, headers: { location: `${to}#${hash}`, "set-cookie": cookieLine("", 0), "cache-control": "no-store" } });
}

/* ── ID token check ── */
export interface TelegramClaims {
  iss: string; aud: string | number | (string | number)[]; sub: string; exp: number; iat?: number; nonce?: string;
  id?: number | string; name?: string; given_name?: string; family_name?: string; preferred_username?: string; picture?: string; phone_number?: string;
}
type Jwk = JsonWebKey & { kid?: string; alg?: string };
let keys: { list: Jwk[]; until: number } | null = null;
async function jwks(force = false): Promise<Jwk[]> {
  if (!force && keys && keys.until > Date.now()) return keys.list;
  const r = await fetch(JWKS_URL, { headers: { accept: "application/json" } });
  if (!r.ok) throw new Error(`tg jwks ${r.status}`);
  keys = { list: ((await r.json()) as { keys: Jwk[] }).keys ?? [], until: Date.now() + 3_600_000 };
  return keys.list;
}
const ALGS: Record<string, { imp: RsaHashedImportParams | EcKeyImportParams; ver: AlgorithmIdentifier | RsaPssParams | EcdsaParams }> = {
  RS256: { imp: { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, ver: { name: "RSASSA-PKCS1-v1_5" } },
  ES256: { imp: { name: "ECDSA", namedCurve: "P-256" }, ver: { name: "ECDSA", hash: "SHA-256" } as EcdsaParams },
};

/** Checks the signature (with the given keys), issuer, audience and expiry; returns the claims or null. */
export async function checkIdToken(token: string, clientId: string, list: Jwk[], now = Date.now()): Promise<TelegramClaims | null> {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  let head: { alg?: string; kid?: string }, claims: TelegramClaims;
  try {
    head = JSON.parse(new TextDecoder().decode(fromB64url(parts[0])));
    claims = JSON.parse(new TextDecoder().decode(fromB64url(parts[1])));
  } catch { return null; }
  const alg = ALGS[head.alg ?? ""];
  if (!alg) return null;
  const cands = list.filter((k) => (!head.kid || k.kid === head.kid) && (!k.alg || k.alg === head.alg));
  const data = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  const sig = fromB64url(parts[2]);
  let ok = false;
  for (const k of cands) {
    try {
      const { kid: _k, alg: _a, ...jwk } = k; void _k; void _a;
      const key = await crypto.subtle.importKey("jwk", jwk, alg.imp, false, ["verify"]);
      if (await crypto.subtle.verify(alg.ver, key, sig, data)) { ok = true; break; }
    } catch { /* try the next key */ }
  }
  if (!ok) return null;
  const aud = Array.isArray(claims.aud) ? claims.aud.map(String) : [String(claims.aud)];
  if (claims.iss !== ISSUER || !aud.includes(String(clientId))) return null;
  if (!Number.isFinite(claims.exp) || claims.exp * 1000 < now - 60_000) return null;
  return claims;
}

/* ── the two steps ── */
export async function handleTelegramStart(req: Request): Promise<Response> {
  const next = safeNext(new URL(req.url).searchParams.get("next"));
  if (!oidcReady()) return back(req, "wfxError=e.tgOff", next);
  const state = rand(24), verifier = rand(48), nonce = rand(16);
  const q = new URLSearchParams({
    client_id: oidcClientId(), redirect_uri: callbackUrl(req), response_type: "code", scope: "openid profile phone",
    state, nonce, code_challenge: await pkceChallenge(verifier), code_challenge_method: "S256",
  });
  const lang = new URL(req.url).searchParams.get("lang");
  if (lang && /^(uz|ru|en)$/.test(lang)) q.set("lang", lang);
  return new Response(null, {
    status: 302,
    headers: { location: `${AUTH_URL}?${q}`, "set-cookie": cookieLine(JSON.stringify({ state, verifier, nonce, next, lang }), 900), "cache-control": "no-store" },
  });
}

export async function handleTelegramCallback(req: Request): Promise<Response> {
  const url = new URL(req.url);
  let saved: { state?: string; verifier?: string; nonce?: string; next?: string; lang?: string } = {};
  try { saved = JSON.parse(readCookie(req, COOKIE) ?? "{}"); } catch { saved = {}; }
  const next = safeNext(saved.next);
  if (url.searchParams.get("error")) return back(req, "wfxError=e.tgCancel", next);
  const code = url.searchParams.get("code");
  if (!code || !saved.state || url.searchParams.get("state") !== saved.state || !saved.verifier) return back(req, "wfxError=e.tgFailed", next);
  if (!oidcReady() || !adminReady() || !adminAccount()) return back(req, "wfxError=e.tgOff", next);
  if (tooMany(`tgoidc:${ipOf(req)}`, 12)) return back(req, "wfxError=e.tooMany", next);

  const tr = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", authorization: `Basic ${btoa(`${oidcClientId()}:${clientSecret()}`)}` },
    body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: callbackUrl(req), client_id: oidcClientId(), code_verifier: saved.verifier }),
  }).catch(() => null);
  const tj = tr && tr.ok ? ((await tr.json().catch(() => ({}))) as { id_token?: string }) : {};
  if (!tj.id_token) return back(req, "wfxError=e.tgFailed", next);
  let claims = await checkIdToken(tj.id_token, oidcClientId(), await jwks());
  if (!claims) claims = await checkIdToken(tj.id_token, oidcClientId(), await jwks(true)); // the keys may have rotated
  if (!claims || (claims.nonce && saved.nonce && claims.nonce !== saved.nonce)) return back(req, "wfxError=e.tgBad", next);

  const r = await openTelegramAccount({
    id: claims.id ?? claims.sub, firstName: claims.given_name ?? claims.name, lastName: claims.given_name ? claims.family_name : undefined,
    username: claims.preferred_username, photo: claims.picture ?? null, phone: claims.phone_number ?? null, lang: saved.lang,
  });
  if ("error" in r) return back(req, `wfxError=${r.error}`, next);
  const token = await createCustomToken(adminAccount()!, r.uid);
  return back(req, `wfxToken=${encodeURIComponent(token)}${r.created ? "&new=1" : ""}`, next);
}
