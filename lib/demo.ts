import { MAX_GHOST_REPLIES } from "./constants";
import { classifyReplies, pickReplies } from "./checks";
import type { Snapshot, XPost, XUser } from "./types";

const DAY = 24 * 60 * 60 * 1000;

function iso(now: Date, daysAgo: number): string {
  return new Date(now.getTime() - daysAgo * DAY).toISOString();
}

function baseUser(handle: string, overrides: Partial<XUser>): XUser {
  return {
    id: "1001",
    username: handle,
    name: handle.toLowerCase() === "ashen6tooatt" ? "Ashen" : "示例用户",
    description: "EE student. Sample profile for this page, not a live reading of the account.",
    location: "杭州",
    url: `https://x.com/${handle}`,
    avatarUrl: "/demo-avatar.svg",
    protected: false,
    verifiedType: "blue",
    createdAt: "",
    followers: 80,
    following: 210,
    tweetCount: 86,
    ...overrides,
  };
}

function post(partial: XPost): XPost {
  return partial;
}

/**
 * Invented sample used when X_BEARER_TOKEN is missing.
 * The numbers are not a live reading of any account. The same judge functions run on them.
 */
export function demoSnapshot(handle: string, now: Date): Snapshot {
  if (handle.toLowerCase() === "demo_limited") return limitedSnapshot(handle, now);
  return healthySnapshot(handle, now);
}

function healthySnapshot(handle: string, now: Date): Snapshot {
  const user = baseUser(handle, { createdAt: iso(now, 800) });
  const posts: XPost[] = [
    post({
      id: "2001",
      createdAt: iso(now, 2),
      conversationId: "2001",
      isRetweet: false,
      isReply: false,
      impressions: 180,
      likes: 2,
      replies: 1,
      reposts: 0,
      quotes: 0,
    }),
    post({
      id: "2002",
      createdAt: iso(now, 5),
      conversationId: "9001",
      isRetweet: false,
      isReply: true,
      impressions: 40,
      likes: 0,
      replies: 0,
      reposts: 0,
      quotes: 0,
    }),
    post({
      id: "2003",
      createdAt: iso(now, 12),
      conversationId: "2003",
      isRetweet: false,
      isReply: false,
      impressions: 50,
      likes: 1,
      replies: 0,
      reposts: 0,
      quotes: 0,
    }),
    post({
      id: "2004",
      createdAt: iso(now, 20),
      conversationId: "2004",
      isRetweet: false,
      isReply: false,
      impressions: 30,
      likes: 0,
      replies: 0,
      reposts: 0,
      quotes: 0,
    }),
    post({
      id: "2005",
      createdAt: iso(now, 40),
      conversationId: "2005",
      isRetweet: false,
      isReply: false,
      impressions: 22,
      likes: 0,
      replies: 0,
      reposts: 0,
      quotes: 0,
    }),
    post({
      id: "2006",
      createdAt: iso(now, 3),
      conversationId: "2006",
      isRetweet: true,
      isReply: false,
      impressions: 999,
      likes: 50,
      replies: 0,
      reposts: 0,
      quotes: 0,
    }),
  ];
  const replies = pickReplies(posts, now, MAX_GHOST_REPLIES);
  return {
    handle,
    fetchedAt: now.toISOString(),
    user,
    userError: null,
    timeline: posts,
    timelineError: null,
    suggestion: { state: "ok", usernames: [handle.toLowerCase(), "someone_else"] },
    postSearch: { state: "ok", ids: ["2001"] },
    replyPool: classifyReplies(posts, now),
    conversations: replies.map((reply) => ({
      replyId: reply.id,
      state: "ok" as const,
      ids: [reply.id, "other-in-thread"],
    })),
    rank: { available: false, samples: [] },
  };
}

function limitedSnapshot(handle: string, now: Date): Snapshot {
  const user = baseUser(handle, {
    name: "示例",
    description: "样例",
    location: "",
    url: "",
    avatarUrl: "",
    verifiedType: null,
    createdAt: iso(now, 12),
    followers: 12,
    following: 900,
    tweetCount: 4,
  });
  const posts: XPost[] = [
    post({
      id: "3001",
      createdAt: iso(now, 2),
      conversationId: "3001",
      isRetweet: false,
      isReply: false,
      impressions: 1,
      likes: 0,
      replies: 0,
      reposts: 0,
      quotes: 0,
    }),
    post({
      id: "3002",
      createdAt: iso(now, 3),
      conversationId: "8002",
      isRetweet: false,
      isReply: true,
      impressions: 1,
      likes: 0,
      replies: 0,
      reposts: 0,
      quotes: 0,
    }),
    post({
      id: "3003",
      createdAt: iso(now, 1),
      conversationId: "3003",
      isRetweet: true,
      isReply: false,
      impressions: 40,
      likes: 4,
      replies: 0,
      reposts: 0,
      quotes: 0,
    }),
  ];
  return {
    handle,
    fetchedAt: now.toISOString(),
    user,
    userError: null,
    timeline: posts,
    timelineError: null,
    suggestion: { state: "ok", usernames: ["another_person"] },
    postSearch: { state: "ok", ids: [] },
    replyPool: classifyReplies(posts, now),
    conversations: [],
    rank: { available: false, samples: [] },
  };
}
