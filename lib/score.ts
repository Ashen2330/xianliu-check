import type {
  FactorId,
  FactorScore,
  ProfilePiece,
  ScoreReport,
  ScoreTip,
  TipId,
  XPost,
} from "./types";

/**
 * Seven parts, 100 points. Age and Premium are light on purpose.
 * Followers, reach, and engagement rise on a log scale, so a small account
 * cannot collect a high score from a blue check, a year of age, or a decent ratio.
 * 80 and above is meant for a large, healthy, very engaged account.
 */
export const FACTOR_MAX: Record<FactorId, number> = {
  profile: 10,
  ratio: 24,
  age: 6,
  premium: 4,
  regularity: 14,
  engagement: 21,
  reach: 21,
};

const FACTOR_ORDER: FactorId[] = [
  "profile",
  "ratio",
  "age",
  "premium",
  "regularity",
  "engagement",
  "reach",
];

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_TIPS = 4;

/** Follower points level off near this count. */
const FOLLOWER_CEILING = 1_000_000;
/** A ratio of 2 followers per follow is treated as healthy. */
const HEALTHY_RATIO = 2;
/** Below this many followers the ratio swings on one follow, so the part stays capped. */
const TINY_FOLLOWER_CAP = 3;
const TINY_FOLLOWERS = 10;

/** Age points level off around eight years. */
const AGE_FULL_DAYS = 365 * 8;

/** Seven original posts in a week fills the regularity part. */
const REGULAR_WEEK = 7;

/** Engagement rate curve: 0.2% earns nothing, 8% fills the rate. */
const RATE_FLOOR = 0.002;
const RATE_CEILING = 0.08;
/** Total views on the sample. A handful of views cannot fill engagement. */
const ENGAGEMENT_VIEW_FLOOR = 40;
const ENGAGEMENT_VIEW_CEILING = 100_000;

/** Typical views. Absolute views carry more of the reach part than the percentage. */
const REACH_VIEW_FLOOR = 8;
const REACH_VIEW_CEILING = 150_000;
const REACH_SHARE_FLOOR = 0.03;
const REACH_SHARE_CEILING = 1;
const REACH_VIEW_WEIGHT = 0.7;
const REACH_SHARE_WEIGHT = 0.3;

export type ScorePost = Pick<
  XPost,
  "createdAt" | "isRetweet" | "impressions" | "likes" | "replies" | "reposts" | "quotes"
>;

export type ScoreInput = {
  name: string;
  username: string;
  description: string;
  location: string;
  url: string;
  avatarUrl: string;
  followers: number;
  following: number;
  premium: boolean;
  createdAt: string | null;
  posts: ScorePost[];
  /** False when the timeline could not be read (protected account or a failed request). */
  postsReadable: boolean;
  now: Date;
};

/** 0 at or below `floor`, 1 at or above `ceiling`, logarithmic in between. */
function logUnit(value: number, floor: number, ceiling: number): number {
  if (!Number.isFinite(value) || value <= floor || floor <= 0 || ceiling <= floor) return 0;
  if (value >= ceiling) return 1;
  return Math.log(value / floor) / Math.log(ceiling / floor);
}

function scale(unit: number, max: number): number {
  const clamped = Math.min(1, Math.max(0, unit));
  return Math.round(clamped * max);
}

export function hasCustomAvatar(url: string): boolean {
  const value = url.trim().toLowerCase();
  if (!value) return false;
  return !value.includes("default_profile");
}

export function profileBreakdown(input: Pick<ScoreInput, "name" | "username" | "description" | "location" | "url" | "avatarUrl">): {
  points: number;
  missing: ProfilePiece[];
} {
  const missing: ProfilePiece[] = [];
  let points = 0;

  const name = input.name.trim();
  const username = input.username.trim();
  if (name && name.toLowerCase() !== username.toLowerCase()) points += 2;
  else missing.push("name");

  const bioLength = input.description.trim().length;
  if (bioLength >= 20) points += 4;
  else {
    missing.push("bio");
    if (bioLength >= 1) points += 2;
  }

  if (input.location.trim()) points += 1;
  else missing.push("location");

  if (input.url.trim()) points += 1;
  else missing.push("url");

  if (hasCustomAvatar(input.avatarUrl)) points += 2;
  else missing.push("avatar");

  return { points, missing };
}

export function ratioPoints(followers: number, following: number): number {
  const fans = Math.max(0, followers);
  const follows = Math.max(0, following);
  if (fans === 0) return 0;

  const size = Math.log(1 + fans) / Math.log(1 + FOLLOWER_CEILING);
  // A power above 1 keeps the first few hundred followers from collecting mid-scale points.
  const curvedSize = size ** 1.15;
  const ratioQuality = follows === 0 ? 1 : Math.min(1, Math.sqrt(fans / follows / HEALTHY_RATIO));
  // Even a weak ratio keeps a fraction of the size credit. A healthy ratio keeps all of it.
  const unit = curvedSize * (0.45 + 0.55 * ratioQuality);
  let points = scale(unit, FACTOR_MAX.ratio);
  if (fans < TINY_FOLLOWERS) points = Math.min(points, TINY_FOLLOWER_CAP);
  return points;
}

export function ageDays(createdAt: string | null, now: Date): number | null {
  if (!createdAt) return null;
  const created = Date.parse(createdAt);
  if (Number.isNaN(created)) return null;
  return (now.getTime() - created) / (24 * 60 * 60 * 1000);
}

export function agePoints(days: number | null): number {
  if (days === null || days < 0) return 0;
  const unit = Math.log(1 + days) / Math.log(1 + AGE_FULL_DAYS);
  return scale(unit, FACTOR_MAX.age);
}

export function countPostsInLast7Days(posts: ScorePost[], now: Date): number {
  return posts.filter((post) => {
    if (post.isRetweet) return false;
    const created = Date.parse(post.createdAt);
    if (Number.isNaN(created)) return false;
    const age = now.getTime() - created;
    return age >= 0 && age <= WEEK_MS;
  }).length;
}

export function regularityPoints(count: number): number {
  const posts = Math.max(0, Math.floor(count));
  if (posts <= 0) return 0;
  const unit = Math.log(1 + posts) / Math.log(1 + REGULAR_WEEK);
  return scale(unit, FACTOR_MAX.regularity);
}

function engagementOf(post: ScorePost): number {
  return post.likes + post.replies + post.reposts + post.quotes;
}

export function engagementRate(posts: ScorePost[]): number | null {
  const originals = posts.filter((post) => !post.isRetweet);
  const withViews = originals.filter((post) => post.impressions !== null && post.impressions > 0);
  if (withViews.length === 0) return null;
  const views = withViews.reduce((sum, post) => sum + (post.impressions ?? 0), 0);
  const actions = withViews.reduce((sum, post) => sum + engagementOf(post), 0);
  if (views <= 0) return null;
  return actions / views;
}

export function engagementPoints(posts: ScorePost[]): number {
  const originals = posts.filter((post) => !post.isRetweet);
  const rate = engagementRate(posts);
  if (rate === null) {
    if (originals.length === 0) return 0;
    const actions = originals.reduce((sum, post) => sum + engagementOf(post), 0);
    if (actions <= 0) return 0;
    const average = actions / originals.length;
    return average >= 1 ? 3 : 1;
  }
  if (rate <= 0) return 0;
  const views = originals.reduce((sum, post) => sum + Math.max(0, post.impressions ?? 0), 0);
  const rateUnit = logUnit(rate, RATE_FLOOR, RATE_CEILING);
  const volumeUnit = logUnit(views, ENGAGEMENT_VIEW_FLOOR, ENGAGEMENT_VIEW_CEILING);
  return scale(rateUnit * (0.2 + 0.8 * volumeUnit), FACTOR_MAX.engagement);
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid] ?? null;
  const left = sorted[mid - 1];
  const right = sorted[mid];
  if (left === undefined || right === undefined) return null;
  return (left + right) / 2;
}

export function typicalViews(posts: ScorePost[]): number | null {
  const views = posts
    .filter((post) => !post.isRetweet && post.impressions !== null)
    .map((post) => post.impressions ?? 0);
  return median(views);
}

export function reachShare(posts: ScorePost[], followers: number): number | null {
  const typical = typicalViews(posts);
  if (typical === null || followers <= 0) return null;
  return typical / followers;
}

export function reachPoints(share: number | null, typical: number | null = null): number {
  const viewUnit = typical === null ? 0 : logUnit(typical, REACH_VIEW_FLOOR, REACH_VIEW_CEILING);
  const shareUnit =
    share === null || !Number.isFinite(share) || share <= 0
      ? 0
      : logUnit(share, REACH_SHARE_FLOOR, REACH_SHARE_CEILING);
  if (viewUnit === 0 && shareUnit === 0) return 0;
  return scale(REACH_VIEW_WEIGHT * viewUnit + REACH_SHARE_WEIGHT * shareUnit, FACTOR_MAX.reach);
}

export function scoreBand(total: number): ScoreReport["band"] {
  if (total >= 80) return "strong";
  if (total >= 60) return "steady";
  if (total >= 40) return "fair";
  return "weak";
}

function tipBase(input: ScoreInput, postsIn7d: number, rate: number | null, share: number | null): Omit<ScoreTip, "id" | "gap" | "missingProfile"> {
  return {
    followers: Math.max(0, input.followers),
    following: Math.max(0, input.following),
    postsIn7d,
    engagementRate: rate,
    reachShare: share,
    ageDays: ageDays(input.createdAt, input.now),
  };
}

/**
 * Account score from 0 to 100. The seven parts add up to 100.
 * This score describes the profile and recent posting. It is not a shadowban verdict.
 */
export function scoreAccount(input: ScoreInput): ScoreReport {
  const profile = profileBreakdown(input);
  const days = ageDays(input.createdAt, input.now);
  const postsIn7d = input.postsReadable ? countPostsInLast7Days(input.posts, input.now) : 0;
  const rate = input.postsReadable ? engagementRate(input.posts) : null;
  const share = input.postsReadable ? reachShare(input.posts, input.followers) : null;
  const typical = input.postsReadable ? typicalViews(input.posts) : null;

  const points: Record<FactorId, number> = {
    profile: profile.points,
    ratio: ratioPoints(input.followers, input.following),
    age: agePoints(days),
    premium: input.premium ? FACTOR_MAX.premium : 0,
    regularity: input.postsReadable ? regularityPoints(postsIn7d) : 0,
    engagement: input.postsReadable ? engagementPoints(input.posts) : 0,
    reach: input.postsReadable ? reachPoints(share, typical) : 0,
  };

  const factors: FactorScore[] = FACTOR_ORDER.map((id) => ({
    id,
    points: points[id],
    max: FACTOR_MAX[id],
    unreadable: !input.postsReadable && (id === "regularity" || id === "engagement" || id === "reach"),
  }));

  const total = factors.reduce((sum, factor) => sum + factor.points, 0);
  const base = tipBase(input, postsIn7d, rate, share);

  const candidates: ScoreTip[] = [];
  for (const factor of factors) {
    if (factor.unreadable) continue;
    const gap = factor.max - factor.points;
    if (gap <= 0) continue;
    candidates.push({
      id: factor.id,
      gap,
      missingProfile: factor.id === "profile" ? profile.missing : [],
      ...base,
    });
  }

  if (!input.postsReadable) {
    const gap = FACTOR_MAX.regularity + FACTOR_MAX.engagement + FACTOR_MAX.reach;
    candidates.push({
      id: "posts_unreadable",
      gap,
      missingProfile: [],
      ...base,
    });
  }

  const tips = candidates
    .sort((a, b) => {
      if (b.gap !== a.gap) return b.gap - a.gap;
      return tipOrder(a.id) - tipOrder(b.id);
    })
    .slice(0, MAX_TIPS);

  return {
    total,
    band: scoreBand(total),
    factors,
    tips,
    recoverable: tips.reduce((sum, tip) => sum + tip.gap, 0),
  };
}

function tipOrder(id: TipId): number {
  if (id === "posts_unreadable") return FACTOR_ORDER.length;
  return FACTOR_ORDER.indexOf(id);
}

export function originalPosts<T extends { isRetweet: boolean }>(posts: T[]): T[] {
  return posts.filter((post) => !post.isRetweet);
}
