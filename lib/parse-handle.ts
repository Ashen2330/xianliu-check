const HANDLE = /^[A-Za-z0-9_]{1,15}$/;

/** Paths on x.com that are not usernames. */
const RESERVED = new Set([
  "home",
  "explore",
  "search",
  "settings",
  "i",
  "intent",
  "share",
  "messages",
  "notifications",
  "compose",
  "login",
  "signup",
  "tos",
  "privacy",
  "hashtag",
]);

export type ParsedHandle =
  | { ok: true; handle: string }
  | { ok: false; reason: "empty" | "invalid" };

/**
 * Accept a bare handle, @handle, or a profile / status URL.
 * The returned handle keeps the casing the person typed. X treats it as case-insensitive.
 */
export function parseHandle(input: string): ParsedHandle {
  const trimmed = input.trim();
  if (!trimmed) return { ok: false, reason: "empty" };

  let text = trimmed;
  const asUrl = toUrl(trimmed);
  if (asUrl) {
    const host = asUrl.hostname.toLowerCase().replace(/^www\./, "");
    const isX = host === "x.com" || host === "twitter.com" || host === "mobile.twitter.com";
    if (!isX) return { ok: false, reason: "invalid" };
    const segment = asUrl.pathname.split("/").filter(Boolean)[0] ?? "";
    if (!segment) return { ok: false, reason: "invalid" };
    text = decodeURIComponent(segment);
  }

  text = text.replace(/^@+/, "");
  if (RESERVED.has(text.toLowerCase())) return { ok: false, reason: "invalid" };
  if (!HANDLE.test(text)) return { ok: false, reason: "invalid" };
  return { ok: true, handle: text };
}

function toUrl(value: string): URL | null {
  const looksLikeUrl =
    value.startsWith("http://") ||
    value.startsWith("https://") ||
    /(^|\.)x\.com\//i.test(value) ||
    /(^|\.)twitter\.com\//i.test(value);
  if (!looksLikeUrl) return null;
  const withScheme = value.startsWith("http") ? value : `https://${value.replace(/^\/\//, "")}`;
  try {
    return new URL(withScheme);
  } catch {
    return null;
  }
}
