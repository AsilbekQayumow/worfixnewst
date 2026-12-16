import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { checkTelegramAuth, usernameFrom } from "./tg-login";

const TOKEN = "123456:ABC-secret";
function sign(d: Record<string, string | number>) {
  const s = Object.keys(d).sort().map((k) => `${k}=${d[k]}`).join("\n");
  return createHmac("sha256", createHash("sha256").update(TOKEN).digest()).update(s).digest("hex");
}

test("telegram login: a valid signature passes; tampering, a wrong token and old data fail", async () => {
  const now = Date.now();
  const d = { id: 777, first_name: "Asilbek", username: "asil_b", auth_date: Math.floor(now / 1000) - 10 };
  const hash = sign(d);
  assert.equal(await checkTelegramAuth({ ...d, hash }, TOKEN, now), true);
  assert.equal(await checkTelegramAuth({ ...d, first_name: "X", hash }, TOKEN, now), false);
  assert.equal(await checkTelegramAuth({ ...d, hash }, "999:other", now), false);
  const old = { ...d, auth_date: Math.floor(now / 1000) - 3 * 86400 };
  assert.equal(await checkTelegramAuth({ ...old, hash: sign(old) }, TOKEN, now), false);
  assert.equal(await checkTelegramAuth({ ...d, hash: "zz" }, TOKEN, now), false);
});

test("telegram login: usernames come from the Telegram name, else a fallback", () => {
  assert.equal(usernameFrom({ id: 5, username: "Asil_B" }), "asil_b");
  assert.equal(usernameFrom({ id: 5, username: "", first_name: "Олег" }), "user5");
  assert.equal(usernameFrom({ id: 123456789, first_name: "9ab" }), "user456789");
});
