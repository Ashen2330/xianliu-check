import { describe, expect, it } from "vitest";
import { worstCaseCheckUsd } from "../lib/constants";
import { demoSnapshot } from "../lib/demo";
import { evaluateSnapshot } from "../lib/checks";
import {
  agePoints,
  engagementPoints,
  profileBreakdown,
  ratioPoints,
  reachPoints,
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
  it("gives a complete account 100 points", () => {
    const report = scoreAccount(input());
    expect(report.total).toBe(100);
    expect(report.band).toBe("strong");
    expect(report.tips).toEqual([]);
    expect(report.recoverable).toBe(0);
  });

  it("scores profile pieces and ignores the default avatar", () => {
    expect(profileBreakdown(input()).points).toBe(15);
    const sparse = profileBreakdown(
      input({
        name: "ada",
        description: "hi",
        location: "",
        url: "",
        avatarUrl: "https://abs.twimg.com/sticky/default_profile_images/default_profile.png",
      }),
    );
    expect(sparse.points).toBe(3);
    expect(sparse.missing).toEqual(["name", "bio", "location", "url", "avatar"]);
  });

  it("caps the follower ratio when the account is tiny", () => {
    expect(ratioPoints(100, 50)).toBe(15);
    expect(ratioPoints(50, 50)).toBe(12);
    expect(ratioPoints(30, 50)).toBe(9);
    expect(ratioPoints(20, 50)).toBe(6);
    expect(ratioPoints(5, 50)).toBe(3);
    expect(ratioPoints(1, 50)).toBe(1);
    expect(ratioPoints(0, 100)).toBe(1);
    expect(ratioPoints(20, 0)).toBe(15);
    expect(ratioPoints(9, 1)).toBe(6);
    expect(ratioPoints(3, 0)).toBe(6);
    expect(ratioPoints(0, 0)).toBe(4);
  });

  it("scores age on the published day boundaries", () => {
    expect(agePoints(null)).toBe(0);
    expect(agePoints(-1)).toBe(0);
    expect(agePoints(0)).toBe(2);
    expect(agePoints(6.9)).toBe(2);
    expect(agePoints(7)).toBe(5);
    expect(agePoints(29.9)).toBe(5);
    expect(agePoints(30)).toBe(8);
    expect(agePoints(90)).toBe(12);
    expect(agePoints(364)).toBe(12);
    expect(agePoints(365)).toBe(15);
  });

  it("scores regularity, engagement, and reach on their cutoffs", () => {
    expect(regularityPoints(0)).toBe(0);
    expect(regularityPoints(1)).toBe(5);
    expect(regularityPoints(3)).toBe(9);
    expect(regularityPoints(4)).toBe(12);
    expect(regularityPoints(6)).toBe(12);
    expect(regularityPoints(7)).toBe(15);

    expect(engagementPoints([])).toBe(0);
    expect(engagementPoints([post({ createdAt: NOW.toISOString(), impressions: 100, likes: 5 })])).toBe(15);
    expect(engagementPoints([post({ createdAt: NOW.toISOString(), impressions: 100, likes: 2 })])).toBe(12);
    expect(engagementPoints([post({ createdAt: NOW.toISOString(), impressions: 100, likes: 1 })])).toBe(9);
    expect(engagementPoints([post({ createdAt: NOW.toISOString(), impressions: 1000, likes: 5 })])).toBe(6);
    expect(engagementPoints([post({ createdAt: NOW.toISOString(), impressions: 1000, likes: 1 })])).toBe(3);
    expect(engagementPoints([post({ createdAt: NOW.toISOString(), impressions: 100, likes: 0 })])).toBe(0);
    expect(engagementPoints([post({ createdAt: NOW.toISOString(), impressions: null, likes: 2 })])).toBe(6);
    expect(engagementPoints([post({ createdAt: NOW.toISOString(), impressions: null, likes: 0, replies: 1 })])).toBe(3);
    expect(engagementPoints([post({ createdAt: NOW.toISOString(), impressions: null, likes: 0 })])).toBe(2);

    expect(reachPoints(null)).toBe(0);
    expect(reachPoints(0)).toBe(0);
    expect(reachPoints(0.01)).toBe(2);
    expect(reachPoints(0.03)).toBe(5);
    expect(reachPoints(0.1)).toBe(8);
    expect(reachPoints(0.2)).toBe(12);
    expect(reachPoints(0.5)).toBe(15);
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
    expect(report.total).toBe(15 + 15 + 15 + 10);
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

describe("demo fixtures through the real score", () => {
  it("scores the healthy sample at 76, steady, with avatar and ratio gaps", () => {
    const result = evaluateSnapshot(demoSnapshot("Ashen6tooatt", NOW), NOW, "demo");
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    expect(result.score.total).toBe(76);
    expect(result.score.band).toBe("steady");
    expect(result.score.tips.map((tip) => tip.id)).toEqual(["ratio", "regularity", "engagement", "profile"]);
    expect(result.score.recoverable).toBe(24);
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
    expect(result.score.total).toBe(26);
    expect(result.score.band).toBe("weak");
  });
});

describe("cost ceiling", () => {
  it("stays at the full-page estimate documented in the README", () => {
    expect(worstCaseCheckUsd()).toBe(0.31);
  });
});
