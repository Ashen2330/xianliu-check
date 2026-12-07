import { getSharedCache } from "./cache";
import { evaluateSnapshot, unavailableResult } from "./checks";
import { demoSnapshot } from "./demo";
import type { CheckResult } from "./types";
import { fetchSnapshot } from "./x-client";

export function bearerToken(): string {
  return process.env.X_BEARER_TOKEN?.trim() ?? "";
}

export function isDemoMode(): boolean {
  return bearerToken().length === 0;
}

/**
 * Demo mode (no token) runs the real judges on sample data.
 * Live mode reads the official API and reuses a result for the cache window.
 */
export async function runCheck(handle: string, now = new Date()): Promise<CheckResult> {
  if (isDemoMode()) {
    return evaluateSnapshot(demoSnapshot(handle, now), now, "demo");
  }

  const cache = getSharedCache();
  const cached = cache.get(handle);
  if (cached) return cached;

  try {
    const snapshot = await fetchSnapshot(handle, now);
    const result = evaluateSnapshot(snapshot, now, "live");
    cache.set(handle, result);
    return result;
  } catch {
    // Do not log the error object: fetch failures can carry the request, including the bearer token.
    console.error("xianliu-check: live check failed");
    return unavailableResult(handle, "server", "live", now);
  }
}
