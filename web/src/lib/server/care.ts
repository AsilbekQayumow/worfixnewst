/** v20 · server side of "care" (lib/care/core.ts): POST care {op, args}, GET care-photo?id=…&s=1, and the 30-minute job. */
import { randomUUID } from "node:crypto";
import { care, careTick, type CarePhoto, type Store, type Tx } from "../care/core";
import { DomainError } from "../domain/permissions";
import type { Notification } from "../domain/types";
import { adminDb, adminReady, caller, notConfigured, tooMany } from "./admin";
import type { CollectionRef, Firestore, Query } from "./firestore-rest";
import { pushNotification } from "./push";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

export function fireStore(db: Firestore, sent: Notification[]): Store {
  const build = (col: string, where: Parameters<Tx["list"]>[1], max?: number): Query => {
    let q: Query = db.collection(col) as CollectionRef;
    for (const [f, op, v] of where) q = q.where(f, op, v);
    return max ? q.limit(max) : q;
  };
  return {
    get: async <T,>(col: string, id: string) => (await db.doc(`${col}/${id}`).get()).data() as T | undefined,
    list: async <T,>(col: string, where: Parameters<Tx["list"]>[1], max?: number) => (await build(col, where, max).get()).docs.map((d) => d.data() as T),
    run: async (fn) => {
      let notes: Notification[] = [];
      const out = await db.runTransaction((t) => {
        notes = [];
        return fn({
          get: async <T,>(col: string, id: string) => (await t.get(db.doc(`${col}/${id}`))).data() as T | undefined,
          list: async <T,>(col: string, where: Parameters<Tx["list"]>[1], max?: number) => (await t.get(build(col, where, max))).docs.map((d) => d.data() as T),
          set: (col, id, data) => { t.set(db.doc(`${col}/${id}`), data); },
          patch: (col, id, data) => { t.update(db.doc(`${col}/${id}`), data); },
          remove: (col, id) => { t.delete(db.doc(`${col}/${id}`)); },
          notify: (userId, type, key, values, link) => {
            const n: Notification = { id: randomUUID(), userId, type, title: key, message: JSON.stringify(values), link, read: false, createdAt: new Date().toISOString() };
            t.set(db.doc(`notifications/${n.id}`), n);
            notes.push(n);
          },
        });
      });
      sent.push(...notes);
      return out;
    },
  };
}
async function deliver(db: Firestore, sent: Notification[]) {
  for (let i = 0; i < Math.min(sent.length, 60); i += 10) await Promise.all(sent.slice(i, i + 10).map((n) => pushNotification(db, n)));
}

const STATUS: Record<string, number> = { forbidden: 403, not_found: 404, validation: 400, conflict: 409, invalid_state: 409, suspended: 403, unverified_email: 403 };

export async function handleCare(req: Request): Promise<Response> {
  if (!adminReady()) return notConfigured();
  const uid = await caller(req);
  if (!uid) return json({ error: "e.signIn" }, 401);
  if (tooMany(`care:${uid}`, 60)) return json({ error: "ai.tooMany" }, 429);
  if (Number(req.headers.get("content-length") ?? 0) > 600_000) return json({ error: "cr.e.photo" }, 413);
  const b = ((await req.json().catch(() => null)) ?? {}) as { op?: unknown; args?: unknown };
  const sent: Notification[] = [];
  const db = adminDb();
  try {
    const out = await care(fireStore(db, sent), uid, String(b.op ?? ""), b.args && typeof b.args === "object" ? (b.args as Record<string, unknown>) : {});
    if (sent.length) await deliver(db, sent);
    return json({ data: out ?? null });
  } catch (e) {
    if (e instanceof DomainError) return json({ error: e.message }, STATUS[e.code] ?? 400);
    console.error("[care]", b.op, e);
    return json({ error: "e.generic" }, 500);
  }
}

/** Photos have unguessable ids and never change, so phones keep them for a day. */
export async function handleCarePhoto(req: Request): Promise<Response> {
  if (!adminReady()) return notConfigured();
  const q = new URL(req.url).searchParams;
  const id = q.get("id") ?? "";
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("Not found", { status: 404 });
  const p = (await adminDb().doc(`carePhotos/${id}`).get()).data() as CarePhoto | undefined;
  const b64 = (q.get("s") === "1" ? p?.thumb : p?.full)?.split(",")[1];
  if (!b64) return new Response("Not found", { status: 404 });
  const bin = atob(b64), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Response(bytes, { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=86400", "x-content-type-options": "nosniff" } });
}

export async function runCareTick(now = Date.now()) {
  if (!adminReady()) return { skipped: "not configured" };
  const db = adminDb(), sent: Notification[] = [];
  const out = await careTick(fireStore(db, sent), now);
  await deliver(db, sent);
  return out;
}
