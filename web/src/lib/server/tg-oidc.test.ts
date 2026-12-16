import { test } from "node:test";
import assert from "node:assert/strict";
import { b64url, checkIdToken, pkceChallenge, safeNext } from "./tg-oidc";

const enc = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));

async function signer() {
  const kp = (await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const jwk = { ...(await crypto.subtle.exportKey("jwk", kp.publicKey)), kid: "k1", alg: "RS256" };
  const sign = async (claims: Record<string, unknown>, kid = "k1") => {
    const unsigned = `${enc({ alg: "RS256", kid, typ: "JWT" })}.${enc(claims)}`;
    const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", kp.privateKey, new TextEncoder().encode(unsigned));
    return `${unsigned}.${b64url(sig)}`;
  };
  return { jwk, sign };
}

test("telegram oidc: a token signed by Telegram's key, for this bot, still fresh, passes", async () => {
  const { jwk, sign } = await signer();
  const now = Date.now();
  const good = { iss: "https://oauth.telegram.org", aud: "123456", sub: "abc", exp: Math.floor(now / 1000) + 600, id: 777, name: "Nargiza", phone_number: "+998901234567" };
  const c = await checkIdToken(await sign(good), "123456", [jwk], now);
  assert.equal(c?.id, 777);
  assert.equal(c?.phone_number, "+998901234567");
  // another bot, another issuer, expired, tampered
  assert.equal(await checkIdToken(await sign(good), "999", [jwk], now), null);
  assert.equal(await checkIdToken(await sign({ ...good, iss: "https://evil.example" }), "123456", [jwk], now), null);
  assert.equal(await checkIdToken(await sign({ ...good, exp: Math.floor(now / 1000) - 3600 }), "123456", [jwk], now), null);
  const t = await sign(good);
  const [h, , s] = t.split(".");
  assert.equal(await checkIdToken(`${h}.${enc({ ...good, id: 1 })}.${s}`, "123456", [jwk], now), null);
  // a key that is not Telegram's
  const other = await signer();
  assert.equal(await checkIdToken(await other.sign(good), "123456", [jwk], now), null);
});

test("telegram oidc: PKCE challenge and safe return paths", async () => {
  // RFC 7636 appendix B
  assert.equal(await pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  assert.equal(safeNext("/app/map"), "/app/map");
  assert.equal(safeNext("//evil.com"), "");
  assert.equal(safeNext("https://evil.com"), "");
  assert.equal(safeNext(null), "");
});
