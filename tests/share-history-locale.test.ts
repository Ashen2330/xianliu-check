import { describe, expect, it } from "vitest";
import { formatPercent, formatRatio, formatUtc } from "../lib/format";
import { createCache } from "../lib/cache";
import { parseHistory, remember, type HistoryEntry } from "../lib/history";
import { dictionary, evidenceCopy, tipCopy } from "../lib/i18n";
import { parseLang, resolveLang, resultPath, resultUrl } from "../lib/locale";
import { parseHandle } from "../lib/parse-handle";
import { mapHttpStatus } from "../lib/x-client";
import { buildShareText, shareIntentUrl, weightedLength, type ShareSummary } from "../lib/share";
import { unavailableResult } from "../lib/checks";
import type { ReasonCode } from "../lib/types";
import { median, scoreAccount, type ScoreInput } from "../lib/score";

const summary: ShareSummary = {
  handle: "Ashen6tooatt",
  headline: "partial",
  failCount: 0,
  statuses: { suggestion: "pass", search: "pass", ghost: "unknown", deboost: "unknown" },
};

describe("handles", () => {
  it("accepts a handle, @handle, and profile or status URLs", () => {
    expect(parseHandle("  @Ashen6tooatt ")).toEqual({ ok: true, handle: "Ashen6tooatt" });
    expect(parseHandle("https://x.com/Ashen6tooatt")).toEqual({ ok: true, handle: "Ashen6tooatt" });
    expect(parseHandle("https://twitter.com/Ashen6tooatt/status/123?s=20")).toEqual({
      ok: true,
      handle: "Ashen6tooatt",
    });
    expect(parseHandle("https://mobile.twitter.com/Ashen6tooatt/")).toEqual({
      ok: true,
      handle: "Ashen6tooatt",
    });
    expect(parseHandle("x.com/Ashen6tooatt")).toEqual({ ok: true, handle: "Ashen6tooatt" });
  });

  it("rejects empty, reserved, and illegal handles", () => {
    expect(parseHandle("   ")).toEqual({ ok: false, reason: "empty" });
    expect(parseHandle("https://x.com/home")).toEqual({ ok: false, reason: "invalid" });
    expect(parseHandle("https://example.com/Ashen6tooatt")).toEqual({ ok: false, reason: "invalid" });
    expect(parseHandle("has spaces")).toEqual({ ok: false, reason: "invalid" });
    expect(parseHandle("this_handle_is_too_long")).toEqual({ ok: false, reason: "invalid" });
  });
});

describe("language", () => {
  it("prefers the URL, then the saved choice, then English", () => {
    expect(resolveLang("zh", "en")).toBe("zh");
    expect(resolveLang(null, "zh")).toBe("zh");
    expect(resolveLang("nope", "nope")).toBe("en");
    expect(parseLang("EN")).toBe("en");
    expect(resultPath("Ashen6tooatt", "zh")).toBe("/r/Ashen6tooatt?lang=zh");
    expect(resultUrl("https://example.com/", "Ashen6tooatt", "en")).toBe(
      "https://example.com/r/Ashen6tooatt?lang=en",
    );
  });
});

describe("share text", () => {
  const page = "https://xianliu.example/r/Ashen6tooatt?lang=en";

  it("uses #shadowban in English and #限流 in Chinese", () => {
    const english = buildShareText("en", summary, page);
    const chinese = buildShareText("zh", summary, `${page.replace("lang=en", "lang=zh")}`);
    expect(english).toContain("#shadowban");
    expect(english).not.toContain("#限流");
    expect(english).toContain("@Ashen6tooatt");
    expect(chinese).toContain("#限流");
    expect(chinese).not.toContain("#shadowban");
    expect(weightedLength(english)).toBeLessThanOrEqual(280);
    expect(weightedLength(chinese)).toBeLessThanOrEqual(280);
    expect(shareIntentUrl(english)).toContain("https://x.com/intent/post?text=");
  });
});

describe("history parsing", () => {
  const entry: HistoryEntry = {
    handle: "Ada",
    checkedAt: "2026-12-07T00:00:00.000Z",
    headline: "partial",
    score: 76,
    mode: "demo",
  };

  it("drops garbage and keeps a valid row", () => {
    expect(parseHistory(null)).toEqual([]);
    expect(parseHistory("not json")).toEqual([]);
    expect(parseHistory(JSON.stringify([{ handle: "x" }, entry]))).toEqual([entry]);
  });

  it("replaces the same handle and keeps eight rows", () => {
    const rows = Array.from({ length: 8 }, (_, index) => ({ ...entry, handle: `user${index}` }));
    const next = remember(rows, { ...entry, handle: "user3", score: 10 });
    expect(next).toHaveLength(8);
    expect(next[0]).toMatchObject({ handle: "user3", score: 10 });
    expect(next.filter((row) => row.handle === "user3")).toHaveLength(1);
    const clamped = parseHistory(JSON.stringify([{ ...entry, score: 140 }]));
    expect(clamped[0]?.score).toBe(100);
  });
});

describe("copy coverage", () => {
  it("has an English and a Chinese sentence for every reason", () => {
    const reasons = Object.keys(dictionary("en").reasons) as ReasonCode[];
    for (const reason of reasons) {
      const english = evidenceCopy("en", { reason });
      const chinese = evidenceCopy("zh", { reason });
      expect(english.length).toBeGreaterThan(10);
      expect(chinese.length).toBeGreaterThan(5);
      expect(/\p{Script=Han}/u.test(chinese)).toBe(true);
      expect(/\p{Script=Han}/u.test(english)).toBe(false);
    }
  });

  it("writes profile tips in the active language", () => {
    const now = new Date("2026-12-07T00:00:00.000Z");
    const blank: ScoreInput = {
      name: "ada",
      username: "ada",
      description: "",
      location: "",
      url: "",
      avatarUrl: "",
      followers: 1_000_000,
      following: 100_000,
      premium: true,
      createdAt: "2010-01-01T00:00:00.000Z",
      posts: Array.from({ length: 7 }, () => ({
        createdAt: new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString(),
        isRetweet: false,
        impressions: 400_000,
        likes: 20_000,
        replies: 2_000,
        reposts: 1_000,
        quotes: 500,
      })),
      postsReadable: true,
      now,
    };
    const tip = scoreAccount(blank).tips.find((item) => item.id === "profile");
    expect(tip).toBeTruthy();
    if (!tip) return;
    expect(/\p{Script=Han}/u.test(tipCopy("en", tip))).toBe(false);
    expect(/\p{Script=Han}/u.test(tipCopy("zh", tip))).toBe(true);
  });
});

describe("small formatters and HTTP status map", () => {
  it("formats ratios, percents, and UTC stamps", () => {
    expect(median([8, 10, 12, 16, 16, 20, 63])).toBe(16);
    expect(median([1, 2])).toBe(1.5);
    expect(median([])).toBeNull();
    expect(formatRatio(3.75)).toBe("3.8×");
    expect(formatPercent(0.381)).toBe("38%");
    expect(formatUtc("2026-12-07T06:01:00.000Z")).toBe("2026-12-07 06:01 UTC");
  });

  it("maps X status codes without turning them into bans", () => {
    expect(mapHttpStatus(200)).toBe("ok");
    expect(mapHttpStatus(401)).toBe("unauthorized");
    expect(mapHttpStatus(402)).toBe("credits");
    expect(mapHttpStatus(403)).toBe("forbidden");
    expect(mapHttpStatus(404)).toBe("not_found");
    expect(mapHttpStatus(429)).toBe("rate_limited");
    expect(mapHttpStatus(500)).toBe("server");
    expect(mapHttpStatus(418)).toBe("bad_response");
  });

  it("expires cache entries on the injected clock", () => {
    let time = 0;
    const cache = createCache({ ttlMs: 1000, now: () => time });
    cache.set("Ada", unavailableResult("Ada", "network", "live", new Date(0)));
    expect(cache.get("ada")?.cached).toBe(true);
    time = 1000;
    expect(cache.get("ada")).toBeNull();
  });
});
