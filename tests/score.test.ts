import { describe, expect, it } from "vitest";
import { worstCaseCheckUsd } from "../lib/constants";
import { demoSnapshot } from "../lib/demo";
import { evaluateSnapshot } from "../lib/checks";
import { tipCopy } from "../lib/i18n";
import type { ScoreTip } from "../lib/types";
import {
  FACTOR_MAX,
  agePoints,
  engagementPoints,
  profileBreakdown,
  ratioPoints,
  reachPoints,
  reachShare,
  regularityPoints,
  scoreAccount,
  scoreBand,
  type ScoreInput,
  type ScorePost,
} from "../lib/score";

const NOW = new Date("2026-12-07T00:00:00.000Z");

function post(partial: Partial<ScorePost> & { createdAt: string }): ScorePost {
  return {
    isRetweet: false,
    impressions: 100,
    likes: 10,
    replies: 0,
    reposts: 0,
    quotes: 0,
    ...partial,
  };
}

function input(overrides: Partial<ScoreInput> = {}): ScoreInput {
  return {
    name: "Ada Lovelace",
    username: "ada",
    description: "A bio that is definitely long enough.",
    location: "London",
    url: "https://example.com",
    avatarUrl: "https://cdn.example/a.png",
    followers: 200,
    following: 50,
    premium: true,
    createdAt: "2020-01-01T00:00:00.000Z",
    posts: Array.from({ length: 7 }, (_, index) =>
      post({ createdAt: new Date(NOW.getTime() - (index + 1) * 24 * 60 * 60 * 1000).toISOString() }),
    ),
    postsReadable: true,
    now: NOW,
    ...overrides,
  };
}

describe("score parts", () => {
  it("keeps the seven parts at 100", () => {
    const sum = Object.values(FACTOR_MAX).reduce((total, max) => total + max, 0);
    expect(sum).toBe(100);
    expect(FACTOR_MAX).toEqual({
      profile: 10,
      ratio: 24,
      age: 6,
      premium: 4,
      regularity: 14,
      engagement: 21,
      reach: 21,
    });
  });

  it("keeps a filled-in small account out of the strong band", () => {
    const report = scoreAccount(input());
    expect(report.total).toBe(61);
    expect(report.total).toBeLessThan(70);
    expect(report.band).toBe("steady");
    expect(report.band).not.toBe("strong");
  });

  it("scores profile pieces and ignores the default avatar", () => {
    expect(profileBreakdown(input()).points).toBe(10);
    const sparse = profileBreakdown(
      input({
        name: "ada",
        description: "hi",
        location: "",
        url: "",
        avatarUrl: "https://abs.twimg.com/sticky/default_profile_images/default_profile.png",
      }),
    );
    expect(sparse.points).toBe(2);
    expect(sparse.missing).toEqual(["name", "bio", "location", "url", "avatar"]);
  });

  it("scores followers on a log scale and caps a tiny account", () => {
    expect(ratioPoints(100, 50)).toBe(7);
    expect(ratioPoints(50, 50)).toBe(5);
    expect(ratioPoints(30, 50)).toBe(4);
    expect(ratioPoints(20, 50)).toBe(3);
    expect(ratioPoints(5, 50)).toBe(1);
    expect(ratioPoints(1, 50)).toBe(0);
    expect(ratioPoints(0, 100)).toBe(0);
    expect(ratioPoints(20, 0)).toBe(4);
    expect(ratioPoints(9, 1)).toBe(3);
    expect(ratioPoints(3, 0)).toBe(2);
    expect(ratioPoints(0, 0)).toBe(0);
    expect(ratioPoints(50_000, 20_000)).toBeGreaterThan(ratioPoints(200, 50));
  });

  it("scores age on a log scale that levels off around eight years", () => {
    expect(agePoints(null)).toBe(0);
    expect(agePoints(-1)).toBe(0);
    expect(agePoints(0)).toBe(0);
    expect(agePoints(1)).toBe(1);
    expect(agePoints(7)).toBe(2);
    expect(agePoints(30)).toBe(3);
    expect(agePoints(365)).toBe(4);
    expect(agePoints(3 * 365)).toBe(5);
    expect(agePoints(6 * 365)).toBe(6);
    expect(agePoints(8 * 365)).toBe(6);
    expect(agePoints(8 * 365)).toBe(FACTOR_MAX.age);
  });

  it("scores regularity, engagement, and reach on curves", () => {
    expect(regularityPoints(0)).toBe(0);
    expect(regularityPoints(1)).toBe(5);
    expect(regularityPoints(3)).toBe(9);
    expect(regularityPoints(4)).toBe(11);
    expect(regularityPoints(7)).toBe(14);
    expect(regularityPoints(8)).toBe(14);

    expect(engagementPoints([])).toBe(0);
    expect(engagementPoints([post({ createdAt: NOW.toISOString(), impressions: 100, likes: 5 })])).toBe(5);
    expect(engagementPoints([post({ createdAt: NOW.toISOString(), impressions: 100, likes: 2 })])).toBe(4);
    expect(engagementPoints([post({ createdAt: NOW.toISOString(), impressions: 100, likes: 1 })])).toBe(3);
    expect(engagementPoints([post({ createdAt: NOW.toISOString(), impressions: 1000, likes: 5 })])).toBe(3);
    expect(engagementPoints([post({ createdAt: NOW.toISOString(), impressions: 1000, likes: 1 })])).toBe(0);
    expect(engagementPoints([post({ createdAt: NOW.toISOString(), impressions: 100, likes: 0 })])).toBe(0);
    expect(engagementPoints([post({ createdAt: NOW.toISOString(), impressions: null, likes: 2 })])).toBe(3);
    expect(engagementPoints([post({ createdAt: NOW.toISOString(), impressions: null, likes: 0, replies: 1 })])).toBe(3);
    expect(engagementPoints([post({ createdAt: NOW.toISOString(), impressions: null, likes: 0 })])).toBe(0);

    expect(reachPoints(null)).toBe(0);
    expect(reachPoints(0)).toBe(0);
    expect(reachPoints(0.01)).toBe(0);
    expect(reachPoints(0.03)).toBe(0);
    expect(reachPoints(0.1)).toBe(2);
    expect(reachPoints(0.2)).toBe(3);
    expect(reachPoints(0.5)).toBe(5);
    expect(reachPoints(0.5, 100)).toBe(9);
    expect(reachPoints(0.24, 12_000)).toBe(15);
  });

  it("names the score bands on their edges", () => {
    expect(scoreBand(39)).toBe("weak");
    expect(scoreBand(40)).toBe("fair");
    expect(scoreBand(59)).toBe("fair");
    expect(scoreBand(60)).toBe("steady");
    expect(scoreBand(79)).toBe("steady");
    expect(scoreBand(80)).toBe("strong");
  });

  it("keeps unread posts out of the posting tips", () => {
    const report = scoreAccount(input({ postsReadable: false, posts: [] }));
    expect(report.factors.find((factor) => factor.id === "regularity")).toMatchObject({
      points: 0,
      unreadable: true,
    });
    expect(report.tips.map((tip) => tip.id)).toContain("posts_unreadable");
    expect(report.tips.map((tip) => tip.id)).not.toContain("regularity");
    expect(report.total).toBe(28);
  });

  it("sorts tips by the largest gap and caps the list at four", () => {
    const report = scoreAccount(
      input({
        name: "ada",
        description: "",
        location: "",
        url: "",
        avatarUrl: "",
        followers: 1,
        following: 100,
        premium: false,
        createdAt: NOW.toISOString(),
        posts: [],
      }),
    );
    expect(report.tips).toHaveLength(4);
    expect(report.tips.map((tip) => tip.gap)).toEqual([...report.tips.map((tip) => tip.gap)].sort((a, b) => b - a));
    expect(report.recoverable).toBe(report.tips.reduce((sum, tip) => sum + tip.gap, 0));
  });
});

describe("calibration", () => {
  it("scores Ku's small Premium account between 30 and 45", () => {
    // @Ashen6tooatt: 44 followers, 219 following, 3 years old, Premium, bio filled.
    // Recent page: best post 63 views, typical post 16 views (16/44 is about 36%, the stated ~38%).
    // One post in the last week. 39 lifetime posts over 3 years is under 0.1 per day.
    // 619 likes given are outgoing and are not part of this score.
    const views = [63, 28, 16, 9, 4];
    const posts = views.map((impressions, index) =>
      post({
        createdAt: new Date(NOW.getTime() - (index === 0 ? 4 : 18 + index * 22) * 24 * 60 * 60 * 1000).toISOString(),
        impressions,
        likes: index === 0 ? 1 : 0,
      }),
    );
    const report = scoreAccount(
      input({
        name: "Ku",
        username: "Ashen6tooatt",
        description: "A filled bio that is long enough to count.",
        location: "",
        url: "",
        avatarUrl: "https://pbs.twimg.com/profile_images/ku.jpg",
        followers: 44,
        following: 219,
        premium: true,
        createdAt: new Date(NOW.getTime() - 3 * 365 * 24 * 60 * 60 * 1000).toISOString(),
        posts,
      }),
    );
    expect(reachShare(posts, 44)).toBeCloseTo(16 / 44, 5);
    expect(report.total).toBeGreaterThanOrEqual(30);
    expect(report.total).toBeLessThanOrEqual(45);
    expect(report.total).toBe(34);
    const points = Object.fromEntries(report.factors.map((factor) => [factor.id, factor.points]));
    expect(points.age + points.premium).toBeLessThanOrEqual(10);
    expect(points.ratio).toBeLessThanOrEqual(6);
  });

  it("scores a large daily account with high reach between 75 and 90", () => {
    const posts = Array.from({ length: 7 }, (_, index) =>
      post({
        createdAt: new Date(NOW.getTime() - (index + 1) * 24 * 60 * 60 * 1000).toISOString(),
        impressions: 15_000,
        likes: 500,
        replies: 80,
        reposts: 60,
        quotes: 20,
      }),
    );
    const report = scoreAccount(
      input({
        name: "North Line",
        username: "northline",
        followers: 50_000,
        following: 18_000,
        premium: true,
        createdAt: new Date(NOW.getTime() - 5 * 365 * 24 * 60 * 60 * 1000).toISOString(),
        posts,
      }),
    );
    expect(report.total).toBeGreaterThanOrEqual(75);
    expect(report.total).toBeLessThanOrEqual(90);
    expect(report.total).toBe(85);
    expect(report.band).toBe("strong");
    expect(report.factors.find((factor) => factor.id === "regularity")?.points).toBe(FACTOR_MAX.regularity);
  });
});

describe("tips follow the new weights", () => {
  it("quotes the log-scale ceilings instead of the old one-year and 15-point lines", () => {
    const base: Omit<ScoreTip, "id" | "gap"> = {
      missingProfile: [],
      followers: 44,
      following: 219,
      postsIn7d: 1,
      engagementRate: 0.016,
      reachShare: 16 / 44,
      ageDays: 3 * 365,
    };
    const age: ScoreTip = { ...base, id: "age", gap: FACTOR_MAX.age - 5 };
    const premium: ScoreTip = { ...base, id: "premium", gap: FACTOR_MAX.premium };
    const ratio: ScoreTip = { ...base, id: "ratio", gap: FACTOR_MAX.ratio - 3 };
    expect(tipCopy("en", age)).toContain(`/${FACTOR_MAX.age}`);
    expect(tipCopy("en", age)).toContain("eight years");
    expect(tipCopy("en", age)).not.toContain("one year");
    expect(tipCopy("zh", age)).toContain(`/${FACTOR_MAX.age}`);
    expect(tipCopy("zh", age)).toContain("八年");
    expect(tipCopy("en", premium)).toContain(`${FACTOR_MAX.premium} points`);
    expect(tipCopy("en", premium)).not.toContain("10 points");
    expect(tipCopy("en", ratio)).toContain(`/${FACTOR_MAX.ratio}`);
    expect(tipCopy("en", ratio)).toContain("log scale");
    expect(tipCopy("zh", ratio)).toContain(`/${FACTOR_MAX.ratio}`);
    expect(tipCopy("zh", ratio)).toContain("对数");
  });
});

describe("demo fixtures through the real score", () => {
  it("scores the healthy sample as a small fair account", () => {
    const result = evaluateSnapshot(demoSnapshot("Ashen6tooatt", NOW), NOW, "demo");
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    expect(result.score.total).toBeGreaterThanOrEqual(35);
    expect(result.score.total).toBeLessThanOrEqual(50);
    expect(result.score.total).toBe(41);
    expect(result.score.band).toBe("fair");
    expect(result.score.tips.map((tip) => tip.id)).toEqual(["ratio", "engagement", "reach", "regularity"]);
    expect(result.stats).toMatchObject({
      bestViews: 180,
      typicalViews: 40,
      bestToTypical: 4.5,
      followerReach: 0.5,
    });
  });

  it("scores the restricted sample in the weak band", () => {
    const result = evaluateSnapshot(demoSnapshot("demo_limited", NOW), NOW, "demo");
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    expect(result.score.total).toBe(17);
    expect(result.score.band).toBe("weak");
  });
});

describe("cost ceiling", () => {
  it("stays at the full-page estimate documented in the README", () => {
    expect(worstCaseCheckUsd()).toBe(0.31);
  });
});
