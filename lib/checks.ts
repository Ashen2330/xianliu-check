import { INDEX_LAG_MS, RECENT_WINDOW_MS } from "./constants";
import { ageDays, median, originalPosts, scoreAccount } from "./score";
import type {
  AgeClass,
  CheckId,
  CheckVerdict,
  ConversationProbe,
  Mode,
  PostStats,
  ProbeError,
  PublicProfile,
  RankSample,
  Snapshot,
  VisibilityHeadline,
  XPost,
  XUser,
  CheckResult,
} from "./types";

const CHECK_ORDER: CheckId[] = ["suggestion", "search", "ghost", "deboost"];

export function postAgeMs(post: Pick<XPost, "createdAt">, now: Date): number | null {
  const created = Date.parse(post.createdAt);
  if (Number.isNaN(created)) return null;
  return now.getTime() - created;
}

/** Bucket post ages against the 15-minute index lag and the 7-day search window. */
export function classifyAges(agesMs: number[]): AgeClass {
  if (agesMs.length === 0) return "empty";
  const eligible = (age: number) => age >= INDEX_LAG_MS && age <= RECENT_WINDOW_MS;
  if (agesMs.some(eligible)) return "ready";
  const fresh = agesMs.some((age) => age < INDEX_LAG_MS);
  const old = agesMs.some((age) => age > RECENT_WINDOW_MS);
  if (fresh && old) return "window_gap";
  if (fresh) return "too_fresh";
  return "too_old";
}

/** "only_reposts" is separate from an empty age list, so it has its own helper. */
export function classifyTimeline(posts: XPost[], now: Date): AgeClass | "only_reposts" {
  if (posts.length === 0) return "empty";
  const originals = originalPosts(posts).filter((post) => postAgeMs(post, now) !== null);
  if (originals.length === 0) return "only_reposts";
  return classifyAges(originals.flatMap((post) => {
    const age = postAgeMs(post, now);
    return age === null ? [] : [age];
  }));
}

export function classifyReplies(posts: XPost[], now: Date): AgeClass {
  const ages = posts.flatMap((post) => {
    if (!post.isReply || post.isRetweet) return [];
    const age = postAgeMs(post, now);
    return age === null ? [] : [age];
  });
  return classifyAges(ages);
}

export function pickReplies(posts: XPost[], now: Date, limit: number): XPost[] {
  return posts
    .filter((post) => {
      if (!post.isReply || post.isRetweet) return false;
      const age = postAgeMs(post, now);
      return age !== null && age >= INDEX_LAG_MS && age <= RECENT_WINDOW_MS;
    })
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, limit);
}

function verdict(
  id: CheckId,
  status: CheckVerdict["status"],
  confidence: CheckVerdict["confidence"],
  reason: CheckVerdict["reason"],
  extra?: { sample?: number; hit?: number },
): CheckVerdict {
  return { id, status, confidence, reason, ...extra };
}

export function judgeSuggestion(user: XUser, probe: Snapshot["suggestion"]): CheckVerdict {
  if (probe.state === "unavailable") {
    return verdict("suggestion", "unknown", "none", "suggestion_endpoint_unavailable");
  }
  if (probe.state === "error") {
    return verdict("suggestion", "unknown", "none", "suggestion_error");
  }
  const found = probe.usernames.some((name) => name.toLowerCase() === user.username.toLowerCase());
  if (found) return verdict("suggestion", "pass", "medium", "suggestion_found");
  return verdict("suggestion", "fail", "medium", "suggestion_missing");
}

export function judgeSearch(user: XUser, snapshot: Snapshot, now: Date): CheckVerdict {
  if (user.protected) return verdict("search", "unknown", "none", "search_protected");
  if (snapshot.timeline === null || snapshot.timelineError || snapshot.postSearch.state !== "ok") {
    return verdict("search", "unknown", "none", "search_error");
  }
  // Any hit on from:handle means recent posts are in the search index.
  if (snapshot.postSearch.ids.length > 0) {
    return verdict("search", "pass", "high", "search_posts_indexed", {
      sample: snapshot.timeline.length,
      hit: snapshot.postSearch.ids.length,
    });
  }
  const kind = classifyTimeline(snapshot.timeline, now);
  if (kind === "ready") {
    return verdict("search", "fail", "high", "search_posts_missing", {
      sample: snapshot.timeline.length,
      hit: 0,
    });
  }
  if (kind === "only_reposts") return verdict("search", "unknown", "none", "search_only_reposts");
  if (kind === "too_fresh") return verdict("search", "unknown", "none", "search_too_fresh");
  if (kind === "too_old") return verdict("search", "unknown", "none", "search_too_old");
  if (kind === "window_gap") return verdict("search", "unknown", "none", "search_window_gap");
  return verdict("search", "unknown", "none", "search_no_posts");
}

export type ProbeOutcome = "visible" | "hidden" | "inconclusive" | "error";

/**
 * A reply is "hidden" only when conversation search returned some of this
 * account's posts in that thread and still omitted the reply itself.
 * An empty page is not proof: the reply may simply be outside the index.
 */
export function classifyConversation(probe: ConversationProbe): ProbeOutcome {
  if (probe.state !== "ok") return "error";
  if (probe.ids.includes(probe.replyId)) return "visible";
  if (probe.ids.length > 0) return "hidden";
  return "inconclusive";
}

export function judgeGhost(user: XUser, snapshot: Snapshot, search: CheckVerdict): CheckVerdict {
  if (user.protected) return verdict("ghost", "unknown", "none", "ghost_protected");
  if (snapshot.timeline === null || snapshot.timelineError) {
    return verdict("ghost", "unknown", "none", "ghost_error");
  }
  if (search.status === "fail") return verdict("ghost", "unknown", "none", "ghost_skipped_search_ban");
  if (search.reason === "search_error") return verdict("ghost", "unknown", "none", "ghost_error");

  if (snapshot.replyPool === "empty" || snapshot.replyPool === "not_read") {
    return verdict("ghost", "unknown", "none", "ghost_no_replies");
  }
  if (snapshot.replyPool === "too_fresh") return verdict("ghost", "unknown", "none", "ghost_too_fresh");
  if (snapshot.replyPool === "too_old") return verdict("ghost", "unknown", "none", "ghost_replies_too_old");
  if (snapshot.replyPool === "window_gap") return verdict("ghost", "unknown", "none", "ghost_window_gap");

  const outcomes = snapshot.conversations.map(classifyConversation);
  const visible = outcomes.filter((item) => item === "visible").length;
  const hidden = outcomes.filter((item) => item === "hidden").length;
  const sample = snapshot.conversations.length;
  if (visible > 0) {
    return verdict("ghost", "pass", "low", "ghost_reply_indexed", { sample, hit: visible });
  }
  if (hidden > 0) {
    return verdict("ghost", "fail", "low", "ghost_reply_missing", { sample, hit: hidden });
  }
  if (sample === 0 || outcomes.every((item) => item === "error")) {
    return verdict("ghost", "unknown", "none", "ghost_error");
  }
  return verdict("ghost", "unknown", "none", "ghost_inconclusive", { sample, hit: 0 });
}

export function judgeDeboost(user: XUser, snapshot: Snapshot): CheckVerdict {
  if (user.protected) return verdict("deboost", "unknown", "none", "deboost_protected");
  if (snapshot.timeline === null || snapshot.timelineError) {
    return verdict("deboost", "unknown", "none", "deboost_error");
  }
  if (snapshot.replyPool === "empty" || snapshot.replyPool === "not_read") {
    return verdict("deboost", "unknown", "none", "deboost_no_replies");
  }
  if (snapshot.replyPool === "too_fresh") return verdict("deboost", "unknown", "none", "deboost_too_fresh");
  if (snapshot.replyPool === "too_old") return verdict("deboost", "unknown", "none", "deboost_replies_too_old");
  if (snapshot.replyPool === "window_gap") return verdict("deboost", "unknown", "none", "deboost_window_gap");

  // The official API does not return the default reply order or the "show more replies" bucket.
  if (!snapshot.rank.available) {
    return verdict("deboost", "unknown", "none", "deboost_api_has_no_rank");
  }
  return judgeRankSamples(snapshot.rank.samples);
}

export function judgeRankSamples(samples: RankSample[]): CheckVerdict {
  const complete = samples.filter((sample) => sample.threadComplete);
  if (complete.length === 0) {
    return verdict("deboost", "unknown", "none", "deboost_inconclusive", { sample: samples.length, hit: 0 });
  }
  const hidden = complete.filter((sample) => sample.inChronological && !sample.inDefaultRanked);
  if (hidden.length > 0) {
    return verdict("deboost", "fail", "low", "deboost_ranked_hidden", {
      sample: complete.length,
      hit: hidden.length,
    });
  }
  const shown = complete.filter((sample) => sample.inChronological && sample.inDefaultRanked);
  if (shown.length > 0) {
    return verdict("deboost", "pass", "low", "deboost_ranked_visible", {
      sample: complete.length,
      hit: shown.length,
    });
  }
  return verdict("deboost", "unknown", "none", "deboost_inconclusive", { sample: complete.length, hit: 0 });
}

export function visibilityHeadline(checks: CheckVerdict[]): VisibilityHeadline {
  const failed = checks.some((check) => check.status === "fail");
  const passed = checks.some((check) => check.status === "pass");
  if (failed) return "restricted";
  if (!passed) return "unmeasurable";
  if (checks.some((check) => check.status === "unknown")) return "partial";
  return "clear";
}

function toProfile(user: XUser, now: Date): PublicProfile {
  const days = ageDays(user.createdAt, now);
  return {
    name: user.name,
    username: user.username,
    description: user.description,
    location: user.location,
    url: user.url,
    avatarUrl: user.avatarUrl,
    protected: user.protected,
    verifiedType: user.verifiedType,
    followers: user.followers,
    following: user.following,
    tweetCount: user.tweetCount,
    ageDays: days === null ? null : Math.max(0, days),
  };
}

export function postStats(posts: XPost[], followers: number): PostStats {
  const views = originalPosts(posts)
    .map((post) => post.impressions)
    .filter((value): value is number => value !== null);
  const typical = median(views);
  const best = views.length > 0 ? Math.max(...views) : null;
  return {
    sampleSize: views.length,
    bestViews: best,
    typicalViews: typical,
    bestToTypical: best !== null && typical !== null && typical > 0 ? best / typical : null,
    followerReach: typical !== null && followers > 0 ? typical / followers : null,
  };
}

export function unavailableResult(handle: string, problem: ProbeError, mode: Mode, now: Date): CheckResult {
  return {
    kind: "unavailable",
    mode,
    handle,
    checkedAt: now.toISOString(),
    cached: false,
    problem,
  };
}

/**
 * Turn one snapshot into the four verdicts plus the account score.
 * Unknown is a result. It is never stored as a pass or a fail.
 */
export function evaluateSnapshot(snapshot: Snapshot, now: Date, mode: Mode): CheckResult {
  if (!snapshot.user) {
    if (snapshot.userError && snapshot.userError !== "not_found") {
      return unavailableResult(snapshot.handle, snapshot.userError, mode, now);
    }
    return {
      kind: "not_found",
      mode,
      handle: snapshot.handle,
      checkedAt: snapshot.fetchedAt || now.toISOString(),
      cached: false,
    };
  }

  const suggestion = judgeSuggestion(snapshot.user, snapshot.suggestion);
  const search = judgeSearch(snapshot.user, snapshot, now);
  const ghost = judgeGhost(snapshot.user, snapshot, search);
  const deboost = judgeDeboost(snapshot.user, snapshot);
  const checks = { suggestion, search, ghost, deboost };
  const list = CHECK_ORDER.map((id) => checks[id]);
  const posts = snapshot.timeline ?? [];

  return {
    kind: "ok",
    mode,
    handle: snapshot.user.username || snapshot.handle,
    checkedAt: snapshot.fetchedAt || now.toISOString(),
    cached: false,
    profile: toProfile(snapshot.user, now),
    checks,
    headline: visibilityHeadline(list),
    counts: {
      pass: list.filter((check) => check.status === "pass").length,
      fail: list.filter((check) => check.status === "fail").length,
      unknown: list.filter((check) => check.status === "unknown").length,
    },
    score: scoreAccount({
      name: snapshot.user.name,
      username: snapshot.user.username,
      description: snapshot.user.description,
      location: snapshot.user.location,
      url: snapshot.user.url,
      avatarUrl: snapshot.user.avatarUrl,
      followers: snapshot.user.followers,
      following: snapshot.user.following,
      premium: snapshot.user.verifiedType === "blue",
      createdAt: snapshot.user.createdAt,
      posts,
      postsReadable: snapshot.timeline !== null && snapshot.timelineError === null,
      now,
    }),
    stats: postStats(posts, snapshot.user.followers),
  };
}
