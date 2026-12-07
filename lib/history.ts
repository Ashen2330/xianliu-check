import type { HistoryEntry } from "./history-types";

export type { HistoryEntry } from "./history-types";

export const HISTORY_KEY = "xianliu-check.history.v1";

const MAX_ENTRIES = 8;

function isHeadline(value: unknown): value is HistoryEntry["headline"] {
  return value === "clear" || value === "restricted" || value === "partial" || value === "unmeasurable";
}

function isMode(value: unknown): value is HistoryEntry["mode"] {
  return value === "demo" || value === "live";
}

function parseEntry(value: unknown): HistoryEntry | null {
  if (typeof value !== "object" || value === null) return null;
  const row = value as Record<string, unknown>;
  if (typeof row.handle !== "string" || !row.handle) return null;
  if (typeof row.checkedAt !== "string" || Number.isNaN(Date.parse(row.checkedAt))) return null;
  if (!isHeadline(row.headline)) return null;
  if (typeof row.score !== "number" || !Number.isFinite(row.score)) return null;
  if (!isMode(row.mode)) return null;
  return {
    handle: row.handle,
    checkedAt: row.checkedAt,
    headline: row.headline,
    score: Math.max(0, Math.min(100, Math.round(row.score))),
    mode: row.mode,
  };
}

export function parseHistory(raw: string | null): HistoryEntry[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((row) => {
      const entry = parseEntry(row);
      return entry ? [entry] : [];
    });
  } catch {
    return [];
  }
}

export function serializeHistory(entries: HistoryEntry[]): string {
  return JSON.stringify(entries.slice(0, MAX_ENTRIES));
}

/** Newest first. A repeated handle replaces the older row instead of stacking. */
export function remember(entries: HistoryEntry[], next: HistoryEntry): HistoryEntry[] {
  const rest = entries.filter((entry) => entry.handle.toLowerCase() !== next.handle.toLowerCase());
  return [next, ...rest].slice(0, MAX_ENTRIES);
}
