"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { currentUid } from "./cloud";
import { getVersion, subscribe } from "./db";

export function useStoreVersion() {
  return useSyncExternalStore(subscribe, getVersion, () => 0);
}

export interface Query<T> {
  data: T | undefined;
  error: Error | null;
  loading: boolean;
  reload: () => void;
}

/* Design rec. 1: one place that knows which screens failed to load, so the shell can offer a single "Try again". */
const failed = new Map<symbol, () => void>();
const failListeners = new Set<() => void>();
let failCount = 0;
const emitFail = () => { failCount = failed.size; failListeners.forEach((l) => l()); };
export function useFailedQueries() {
  return useSyncExternalStore((l) => { failListeners.add(l); return () => failListeners.delete(l); }, () => failCount, () => 0);
}
export function retryFailed() { for (const r of [...failed.values()]) r(); }

/*
 * Speed: results are remembered per call (same call, same inputs, same person), so going back to a screen shows the last
 * answer at once while the fresh one loads behind it. Identical calls made at the same moment share one request.
 */
const CACHE_MAX = 160;
const cache = new Map<string, unknown>();
const inflight = new Map<string, Promise<unknown>>();
let cacheOwner = "";
const TIMEOUT_MS = 12_000;
function keyOf(fn: () => unknown, deps: unknown[]) {
  let d = "";
  try { d = JSON.stringify(deps); } catch { d = String(deps.length); }
  return `${fn.toString()}|${d}`;
}
function owned() {
  const me = currentUid() ?? "";
  if (me !== cacheOwner) { cache.clear(); inflight.clear(); cacheOwner = me; }
}
function remember(key: string, data: unknown) {
  cache.delete(key);
  cache.set(key, data);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
}
function withTimeout<T>(p: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

/** The store version, but a burst of changes (a snapshot landing for ten collections) counts as one. */
function useCalmVersion() {
  const live = useStoreVersion();
  const [v, setV] = useState(live);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const t = setTimeout(() => setV(live), 60);
    return () => clearTimeout(t);
  }, [live]);
  return v;
}

/** Runs an async API call; re-runs when the store or deps change. Ignores stale responses. */
export function useApi<T>(fn: () => Promise<T>, deps: unknown[] = []): Query<T> {
  const version = useCalmVersion();
  owned();
  const key = keyOf(fn, deps);
  const [state, setState] = useState<{ data: T | undefined; error: Error | null; loading: boolean }>(() => {
    const hit = cache.get(key) as T | undefined;
    return { data: hit, error: null, loading: hit === undefined };
  });
  const [nonce, setNonce] = useState(0);
  const seq = useRef(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  const id = useRef(Symbol("query"));
  useEffect(() => () => { if (failed.delete(id.current)) emitFail(); }, []);
  // the inputs changed (another person, another chat): start from what is remembered for them, not from the previous screen's data
  const lastKey = useRef(key);
  useEffect(() => {
    if (lastKey.current === key) return;
    lastKey.current = key;
    const hit = cache.get(key) as T | undefined;
    setState({ data: hit, error: null, loading: hit === undefined });
  }, [key]);
  useEffect(() => {
    const mine = ++seq.current;
    owned();
    let p = inflight.get(key) as Promise<T> | undefined;
    if (!p) {
      p = withTimeout(fnRef.current());
      inflight.set(key, p);
      const drop = () => { if (inflight.get(key) === p) inflight.delete(key); };
      p.then(drop, drop);
    }
    p.then((data) => { remember(key, data); if (mine === seq.current) { setState({ data, error: null, loading: false }); if (failed.delete(id.current)) emitFail(); } })
      .catch((error: Error) => {
        if (mine !== seq.current) return;
        setState((s) => {
          // a screen with nothing to show registers for the shell's "Try again" bar; sign-in errors are handled by the guards
          if (s.data === undefined && !/e\.signIn|forbidden/.test(error.message)) { failed.set(id.current, () => setNonce((n) => n + 1)); emitFail(); }
          return { data: s.data, error, loading: false };
        });
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, nonce, key]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { ...state, reload };
}

/** Wraps an async action with a pending flag. */
export function useAction<A extends unknown[], R>(fn: (...args: A) => Promise<R>) {
  const [pending, setPending] = useState(false);
  const run = useCallback(async (...args: A) => {
    setPending(true);
    try { return await fn(...args); } finally { setPending(false); }
  }, [fn]);
  return [run, pending] as const;
}
