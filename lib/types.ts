export type Mode = "demo" | "live";

export type CheckId = "suggestion" | "search" | "ghost" | "deboost";

export type CheckStatus = "pass" | "fail" | "unknown";

export type Confidence = "high" | "medium" | "low" | "none";

export type ProbeError =
  | "unauthorized"
  | "forbidden"
  | "credits"
  | "rate_limited"
  | "network"
  | "server"
  | "bad_response";

export type ReasonCode =
  | "suggestion_found"
  | "suggestion_missing"
  | "suggestion_endpoint_unavailable"
  | "suggestion_error"
  | "search_posts_indexed"
  | "search_posts_missing"
  | "search_no_posts"
  | "search_only_reposts"
  | "search_too_fresh"
  | "search_too_old"
  | "search_window_gap"
  | "search_protected"
  | "search_error"
  | "ghost_reply_indexed"
  | "ghost_reply_missing"
  | "ghost_no_replies"
  | "ghost_too_fresh"
  | "ghost_replies_too_old"
  | "ghost_window_gap"
  | "ghost_inconclusive"
  | "ghost_skipped_search_ban"
  | "ghost_protected"
  | "ghost_error"
  | "deboost_ranked_visible"
  | "deboost_ranked_hidden"
  | "deboost_api_has_no_rank"
  | "deboost_no_replies"
  | "deboost_too_fresh"
  | "deboost_replies_too_old"
  | "deboost_window_gap"
  | "deboost_protected"
  | "deboost_error"
  | "deboost_inconclusive";

export type VerifiedType = "blue" | "business" | "government";

export type XUser = {
  id: string;
  username: string;
  name: string;
  description: string;
  location: string;
  url: string;
  avatarUrl: string;
  protected: boolean;
  verifiedType: VerifiedType | null;
  createdAt: string | null;
  followers: number;
  following: number;
  tweetCount: number;
};

export type XPost = {
  id: string;
  createdAt: string;
  conversationId: string;
  isRetweet: boolean;
  isReply: boolean;
  impressions: number | null;
  likes: number;
  replies: number;
  reposts: number;
  quotes: number;
};

export type AgeClass = "empty" | "ready" | "too_fresh" | "too_old" | "window_gap";

export type SuggestionProbe = {
  state: "ok" | "unavailable" | "error";
  usernames: string[];
};

export type IdProbe = {
  state: "ok" | "error" | "skipped";
  ids: string[];
};

export type ConversationProbe = {
  replyId: string;
  state: "ok" | "error";
  ids: string[];
};

export type RankSample = {
  replyId: string;
  inChronological: boolean;
  inDefaultRanked: boolean;
  threadComplete: boolean;
};

/**
 * One read of the public data the checks are allowed to use.
 * Live mode fills this from the official API. Demo mode fills it from lib/demo.ts.
 * The judges only look at this object, so tests can build it by hand.
 */
export type Snapshot = {
  handle: string;
  fetchedAt: string;
  user: XUser | null;
  userError: "not_found" | ProbeError | null;
  timeline: XPost[] | null;
  timelineError: ProbeError | null;
  suggestion: SuggestionProbe;
  postSearch: IdProbe;
  replyPool: AgeClass | "not_read";
  conversations: ConversationProbe[];
  rank: {
    available: boolean;
    samples: RankSample[];
  };
};

export type CheckVerdict = {
  id: CheckId;
  status: CheckStatus;
  confidence: Confidence;
  reason: ReasonCode;
  sample?: number;
  hit?: number;
};

export type VisibilityHeadline = "clear" | "restricted" | "partial" | "unmeasurable";

export type ProfilePiece = "name" | "bio" | "location" | "url" | "avatar";

export type FactorId =
  | "profile"
  | "ratio"
  | "age"
  | "premium"
  | "regularity"
  | "engagement"
  | "reach";

export type TipId = FactorId | "posts_unreadable";

export type FactorScore = {
  id: FactorId;
  points: number;
  max: number;
  unreadable: boolean;
};

export type ScoreTip = {
  id: TipId;
  gap: number;
  missingProfile: ProfilePiece[];
  followers: number;
  following: number;
  postsIn7d: number;
  engagementRate: number | null;
  reachShare: number | null;
  ageDays: number | null;
};

export type ScoreReport = {
  total: number;
  band: "weak" | "fair" | "steady" | "strong";
  factors: FactorScore[];
  tips: ScoreTip[];
  recoverable: number;
};

export type PostStats = {
  sampleSize: number;
  bestViews: number | null;
  typicalViews: number | null;
  bestToTypical: number | null;
  followerReach: number | null;
};

export type PublicProfile = {
  name: string;
  username: string;
  description: string;
  location: string;
  url: string;
  avatarUrl: string;
  protected: boolean;
  verifiedType: VerifiedType | null;
  followers: number;
  following: number;
  tweetCount: number;
  ageDays: number | null;
};

export type CheckResult =
  | {
      kind: "not_found";
      mode: Mode;
      handle: string;
      checkedAt: string;
      cached: boolean;
    }
  | {
      kind: "unavailable";
      mode: Mode;
      handle: string;
      checkedAt: string;
      cached: boolean;
      problem: ProbeError;
    }
  | {
      kind: "ok";
      mode: Mode;
      handle: string;
      checkedAt: string;
      cached: boolean;
      profile: PublicProfile;
      checks: Record<CheckId, CheckVerdict>;
      headline: VisibilityHeadline;
      counts: { pass: number; fail: number; unknown: number };
      score: ScoreReport;
      stats: PostStats;
    };
