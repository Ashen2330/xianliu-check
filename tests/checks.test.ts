import { describe, expect, it } from "vitest";
import { INDEX_LAG_MS, RECENT_WINDOW_MS } from "../lib/constants";
import {
  classifyAges,
  classifyConversation,
  classifyReplies,
  classifyTimeline,
  evaluateSnapshot,
  judgeDeboost,
  judgeGhost,
  judgeRankSamples,
  judgeSearch,
  judgeSuggestion,
  pickReplies,
  visibilityHeadline,
} from "../lib/checks";
import { demoSnapshot } from "../lib/demo";
import { parseTweetIds, parseTweetList, parseUserPayload } from "../lib/parse-x";
import type { CheckVerdict, Snapshot, XPost, XUser } from "../lib/types";

const NOW = new Date("2026-12-07T00:00:00.000Z");

function user(partial: Partial<XUser> = {}): XUser {
  return {
    id: "1",
    username: "ada",
    name: "Ada",
    description: "A bio that is definitely long enough.",
    location: "London",
    url: "https://example.com",
    avatarUrl: "https://cdn.example/a.png",
    protected: false,
    verifiedType: null,
    createdAt: "2020-01-01T00:00:00.000Z",
    followers: 80,
    following: 40,
    tweetCount: 3,
    ...partial,
  };
}

function xpost(partial: Partial<XPost> & { id: string; createdAt: string }): XPost {
  return {
    conversationId: partial.id,
    isRetweet: false,
    isReply: false,
    impressions: 10,
    likes: 0,
    replies: 0,
    reposts: 0,
    quotes: 0,
    ...partial,
  };
}

function snapshot(partial: Partial<Snapshot> = {}): Snapshot {
  return {
    handle: "ada",
    fetchedAt: NOW.toISOString(),
    user: user(),
    userError: null,
    timeline: [],
    timelineError: null,
    suggestion: { state: "ok", usernames: [] },
    postSearch: { state: "ok", ids: [] },
    replyPool: "empty",
    conversations: [],
    rank: { available: false, samples: [] },
    ...partial,
  };
}

describe("age windows", () => {
  it("treats the 15-minute and 7-day edges as inside the window", () => {
    expect(classifyAges([INDEX_LAG_MS])).toBe("ready");
    expect(classifyAges([RECENT_WINDOW_MS])).toBe("ready");
    expect(classifyAges([INDEX_LAG_MS - 1])).toBe("too_fresh");
    expect(classifyAges([RECENT_WINDOW_MS + 1])).toBe("too_old");
    expect(classifyAges([INDEX_LAG_MS - 1, RECENT_WINDOW_MS + 1])).toBe("window_gap");
    expect(classifyAges([])).toBe("empty");
  });

  it("ignores reposts when deciding whether search has something to compare", () => {
    const posts = [xpost({ id: "1", createdAt: NOW.toISOString(), isRetweet: true })];
    expect(classifyTimeline(posts, NOW)).toBe("only_reposts");
    expect(classifyTimeline([], NOW)).toBe("empty");
  });
});

describe("the four checks", () => {
  const eligible = xpost({
    id: "100",
    createdAt: new Date(NOW.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString(),
  });
  const reply = xpost({
    id: "200",
    createdAt: new Date(NOW.getTime() - 3 * 24 * 60 * 60 * 1000).toISOString(),
    conversationId: "root",
    isReply: true,
  });

  it("passes suggestion only on an exact handle match", () => {
    expect(judgeSuggestion(user(), { state: "ok", usernames: ["ada"] }).status).toBe("pass");
    expect(judgeSuggestion(user(), { state: "ok", usernames: ["ADA"] }).status).toBe("pass");
    expect(judgeSuggestion(user(), { state: "ok", usernames: ["other"] })).toMatchObject({
      status: "fail",
      reason: "suggestion_missing",
    });
    expect(judgeSuggestion(user(), { state: "unavailable", usernames: [] })).toMatchObject({
      status: "unknown",
      reason: "suggestion_endpoint_unavailable",
    });
  });

  it("fails search only when eligible posts exist and search returns an empty page", () => {
    const ready = snapshot({ timeline: [eligible], postSearch: { state: "ok", ids: [] } });
    expect(judgeSearch(ready.user!, ready, NOW)).toMatchObject({
      status: "fail",
      confidence: "high",
      reason: "search_posts_missing",
    });
    const indexed = snapshot({ timeline: [eligible], postSearch: { state: "ok", ids: ["999"] } });
    expect(judgeSearch(indexed.user!, indexed, NOW).status).toBe("pass");
  });

  it("turns API errors and repost-only timelines into unknown, never a ban", () => {
    const broken = snapshot({ timeline: [eligible], postSearch: { state: "error", ids: [] } });
    expect(judgeSearch(broken.user!, broken, NOW)).toMatchObject({ status: "unknown", reason: "search_error" });
    const reposts = snapshot({
      timeline: [xpost({ id: "9", createdAt: eligible.createdAt, isRetweet: true })],
      postSearch: { state: "ok", ids: [] },
    });
    expect(judgeSearch(reposts.user!, reposts, NOW)).toMatchObject({
      status: "unknown",
      reason: "search_only_reposts",
    });
    const locked = snapshot({ user: user({ protected: true }), timeline: null, postSearch: { state: "skipped", ids: [] } });
    expect(judgeSearch(locked.user!, locked, NOW)).toMatchObject({ status: "unknown", reason: "search_protected" });
  });

  it("calls a reply hidden only when the conversation page contains something else", () => {
    expect(classifyConversation({ replyId: "200", state: "ok", ids: ["200"] })).toBe("visible");
    expect(classifyConversation({ replyId: "200", state: "ok", ids: ["201"] })).toBe("hidden");
    expect(classifyConversation({ replyId: "200", state: "ok", ids: [] })).toBe("inconclusive");
    expect(classifyConversation({ replyId: "200", state: "error", ids: [] })).toBe("error");

    const visible = snapshot({
      timeline: [eligible, reply],
      postSearch: { state: "ok", ids: ["100"] },
      replyPool: "ready",
      conversations: [{ replyId: "200", state: "ok", ids: ["200"] }],
    });
    const search = judgeSearch(visible.user!, visible, NOW);
    expect(judgeGhost(visible.user!, visible, search)).toMatchObject({
      status: "pass",
      confidence: "low",
      reason: "ghost_reply_indexed",
    });

    const hidden = snapshot({
      ...visible,
      conversations: [{ replyId: "200", state: "ok", ids: ["201"] }],
    });
    expect(judgeGhost(hidden.user!, hidden, search)).toMatchObject({ status: "fail", reason: "ghost_reply_missing" });

    const empty = snapshot({
      ...visible,
      conversations: [{ replyId: "200", state: "ok", ids: [] }],
    });
    expect(judgeGhost(empty.user!, empty, search)).toMatchObject({
      status: "unknown",
      reason: "ghost_inconclusive",
    });
  });

  it("does not grade ghost replies after a search ban", () => {
    const banned = snapshot({
      timeline: [eligible, reply],
      postSearch: { state: "ok", ids: [] },
      replyPool: "ready",
    });
    const search = judgeSearch(banned.user!, banned, NOW);
    expect(search.status).toBe("fail");
    expect(judgeGhost(banned.user!, banned, search)).toMatchObject({
      status: "unknown",
      reason: "ghost_skipped_search_ban",
    });
  });

  it("keeps reply deboost unknown unless both orderings were supplied", () => {
    const ready = snapshot({ timeline: [reply], replyPool: classifyReplies([reply], NOW) });
    expect(judgeDeboost(ready.user!, ready)).toMatchObject({
      status: "unknown",
      reason: "deboost_api_has_no_rank",
    });
    expect(
      judgeRankSamples([{ replyId: "200", inChronological: true, inDefaultRanked: false, threadComplete: true }]),
    ).toMatchObject({ status: "fail", reason: "deboost_ranked_hidden" });
    expect(
      judgeRankSamples([{ replyId: "200", inChronological: true, inDefaultRanked: true, threadComplete: true }]),
    ).toMatchObject({ status: "pass", reason: "deboost_ranked_visible" });
    expect(
      judgeRankSamples([{ replyId: "200", inChronological: true, inDefaultRanked: false, threadComplete: false }]),
    ).toMatchObject({ status: "unknown", reason: "deboost_inconclusive" });
  });

  it("picks the newest eligible replies", () => {
    const older = xpost({ id: "1", createdAt: new Date(NOW.getTime() - 5 * 86400000).toISOString(), isReply: true });
    const newer = xpost({ id: "2", createdAt: new Date(NOW.getTime() - 2 * 86400000).toISOString(), isReply: true });
    const fresh = xpost({ id: "3", createdAt: NOW.toISOString(), isReply: true });
    expect(pickReplies([older, fresh, newer], NOW, 1).map((item) => item.id)).toEqual(["2"]);
  });
});

describe("visibility headline", () => {
  function check(status: CheckVerdict["status"]): CheckVerdict {
    return { id: "search", status, confidence: "none", reason: "search_error" };
  }

  it("leaves unknown out of the ban call", () => {
    expect(visibilityHeadline([check("pass"), check("pass"), check("pass"), check("pass")])).toBe("clear");
    expect(visibilityHeadline([check("pass"), check("unknown")])).toBe("partial");
    expect(visibilityHeadline([check("unknown"), check("unknown")])).toBe("unmeasurable");
    expect(visibilityHeadline([check("fail"), check("unknown")])).toBe("restricted");
  });
});

describe("demo verdicts", () => {
  it("shows passes plus an honest unknown for reply deboost", () => {
    const result = evaluateSnapshot(demoSnapshot("Ashen6tooatt", NOW), NOW, "demo");
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    expect(result.mode).toBe("demo");
    expect(result.profile.name).toBe("Ashen");
    expect(result.checks.suggestion.status).toBe("pass");
    expect(result.checks.search.status).toBe("pass");
    expect(result.checks.ghost.status).toBe("pass");
    expect(result.checks.deboost).toMatchObject({ status: "unknown", reason: "deboost_api_has_no_rank" });
    expect(result.headline).toBe("partial");
  });

  it("shows failed search and suggestion on the restricted sample", () => {
    const result = evaluateSnapshot(demoSnapshot("demo_limited", NOW), NOW, "demo");
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    expect(result.checks.suggestion).toMatchObject({ status: "fail", reason: "suggestion_missing" });
    expect(result.checks.search).toMatchObject({ status: "fail", reason: "search_posts_missing" });
    expect(result.checks.ghost).toMatchObject({ status: "unknown", reason: "ghost_skipped_search_ban" });
    expect(result.checks.deboost.status).toBe("unknown");
    expect(result.headline).toBe("restricted");
  });
});

describe("API payload parsing", () => {
  it("turns user and post JSON into a search-ban fail", () => {
    const userBody = {
      data: {
        id: "42",
        username: "ada",
        name: "Ada Lovelace",
        description: "Writes tests that stay readable for a long time.",
        location: "London",
        protected: false,
        verified_type: "blue",
        created_at: "2020-01-01T00:00:00.000Z",
        profile_image_url: "https://pbs.twimg.com/profile_images/ada.jpg",
        public_metrics: { followers_count: 100, following_count: 40, tweet_count: 8 },
        entities: { url: { urls: [{ expanded_url: "https://example.com" }] } },
      },
    };
    const tweetsBody = {
      data: [
        {
          id: "900",
          created_at: "2026-12-05T00:00:00.000Z",
          conversation_id: "900",
          public_metrics: { impression_count: 20, like_count: 1, reply_count: 0, retweet_count: 0, quote_count: 0 },
        },
        {
          id: "901",
          created_at: "2026-12-04T00:00:00.000Z",
          conversation_id: "700",
          referenced_tweets: [{ type: "replied_to", id: "700" }],
          public_metrics: { impression_count: 4, like_count: 0, reply_count: 0, retweet_count: 0, quote_count: 0 },
        },
        {
          id: "902",
          created_at: "2026-12-03T00:00:00.000Z",
          conversation_id: "902",
          referenced_tweets: [{ type: "retweeted", id: "1" }],
          public_metrics: { impression_count: 99, like_count: 9, reply_count: 0, retweet_count: 0, quote_count: 0 },
        },
      ],
    };
    const parsedUser = parseUserPayload(userBody);
    const posts = parseTweetList(tweetsBody);
    expect(parsedUser?.url).toBe("https://example.com");
    expect(parsedUser?.verifiedType).toBe("blue");
    expect(posts.map((item) => [item.id, item.isReply, item.isRetweet])).toEqual([
      ["900", false, false],
      ["901", true, false],
      ["902", false, true],
    ]);
    expect(parseTweetIds({ meta: { result_count: 0 } })).toEqual([]);
    expect(parseUserPayload({ data: { id: "1" } })).toBeNull();
    expect(parseTweetList(null)).toEqual([]);

    const result = evaluateSnapshot(
      snapshot({
        user: parsedUser,
        timeline: posts,
        postSearch: { state: "ok", ids: [] },
        suggestion: { state: "unavailable", usernames: [] },
        replyPool: classifyReplies(posts, NOW),
      }),
      NOW,
      "live",
    );
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    expect(result.checks.search).toMatchObject({ status: "fail", reason: "search_posts_missing" });
    expect(result.checks.suggestion).toMatchObject({ status: "unknown", reason: "suggestion_endpoint_unavailable" });
    expect(result.profile.followers).toBe(100);
  });
});
