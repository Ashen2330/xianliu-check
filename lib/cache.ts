import { DEFAULT_CACHE_TTL_SECONDS } from "./constants";
import type { CheckResult } from "./types";

type Entry = { expiresAt: number; result: CheckResult };

export type ResultCache = {
  get: (handle: string) => CheckResult | null;
  set: (handle: string, result: CheckResult) => void;
};

export function createCache(options?: {
  ttlMs?: number;
  now?: () => number;
}): ResultCache {
  const ttlMs = options?.ttlMs ?? readTtlMs();
  const now = options?.now ?? Date.now;
  const store = new Map<string, Entry>();

  return {
    get(handle) {
      const key = handle.toLowerCase();
      const entry = store.get(key);
      if (!entry) return null;
      if (entry.expiresAt <= now()) {
        store.delete(key);
        return null;
      }
      return { ...entry.result, cached: true };
    },
    set(handle, result) {
      const key = handle.toLowerCase();
      const short = result.kind === "unavailable";
      store.set(key, {
        expiresAt: now() + (short ? Math.min(ttlMs, 30_000) : ttlMs),
        result,
      });
    },
  };
}

export function readTtlMs(): number {
  const raw = process.env.CHECK_CACHE_TTL_SECONDS;
  const parsed = raw ? Number(raw) : DEFAULT_CACHE_TTL_SECONDS;
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_CACHE_TTL_SECONDS * 1000;
  return parsed * 1000;
}

/** One cache per server process. A new Vercel instance starts empty, which is fine. */
let shared: ResultCache | null = null;

export function getSharedCache(): ResultCache {
  if (!shared) shared = createCache();
  return shared;
}
