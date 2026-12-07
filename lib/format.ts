export type AgeUnit = "day" | "month" | "year";

export function ageParts(days: number | null): { unit: AgeUnit; value: number } | null {
  if (days === null || !Number.isFinite(days)) return null;
  const whole = Math.max(0, Math.floor(days));
  if (whole < 30) return { unit: "day", value: whole };
  if (whole < 365) return { unit: "month", value: Math.floor(whole / 30) };
  return { unit: "year", value: Math.floor(whole / 365) };
}

export function formatRatio(value: number | null): string | null {
  if (value === null || !Number.isFinite(value)) return null;
  return `${value.toFixed(1)}×`;
}

export function formatPercent(value: number | null): string | null {
  if (value === null || !Number.isFinite(value)) return null;
  return `${Math.round(value * 100)}%`;
}

export function formatCount(value: number): string {
  return new Intl.NumberFormat("en-US").format(Math.round(value));
}

/** Fixed UTC clock so the server render and the browser render match. */
export function formatUtc(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  const hh = String(date.getUTCHours()).padStart(2, "0");
  const mm = String(date.getUTCMinutes()).padStart(2, "0");
  return `${y}-${m}-${d} ${hh}:${mm} UTC`;
}

export function formatRate(value: number | null): string | null {
  if (value === null || !Number.isFinite(value)) return null;
  return `${(value * 100).toFixed(1)}%`;
}
