import type {
  FactorId,
  FactorScore,
  ProfilePiece,
  ScoreReport,
  ScoreTip,
  TipId,
  XPost,
} from "./types";

export const FACTOR_MAX: Record<FactorId, number> = {
  profile: 15,
  ratio: 15,
  age: 15,
  premium: 10,
  regularity: 15,
  engagement: 15,
  reach: 15,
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
  if (name && name.toLowerCase() !== username.toLowerCase()) points += 3;
  else missing.push("name");

  const bioLength = input.description.trim().length;
  if (bioLength >= 20) points += 5;
  else {
    missing.push("bio");
    if (bioLength >= 1) points += 3;
  }

  if (input.location.trim()) points += 2;
  else missing.push("location");

  if (input.url.trim()) points += 2;
  else missing.push("url");

  if (hasCustomAvatar(input.avatarUrl)) points += 3;
  else missing.push("avatar");

  return { points, missing };
}

export function ratioPoints(followers: number, following: number): number {
  const fans = Math.max(0, followers);
  const follows = Math.max(0, following);
  let points: number;
  if (follows === 0) {
    points = fans >= 10 ? 15 : fans >= 1 ? 8 : 4;
  } else {
    const ratio = fans / follows;
    if (ratio >= 2) points = 15;
    else if (ratio >= 1) points = 12;
    else if (ratio >= 0.5) points = 9;
    else if (ratio >= 0.2) points = 6;
    else if (ratio >= 0.05) points = 3;
    else points = 1;
  }
  // A tiny follower count makes the ratio swing on one follow, so the points stay capped.
  if (fans < 10) points = Math.min(points, 6);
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
  if (days < 7) return 2;
  if (days < 30) return 5;
  if (days < 90) return 8;
  if (days < 365) return 12;
  return 15;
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
  if (count <= 0) return 0;
  if (count === 1) return 5;
  if (count <= 3) return 9;
  if (count <= 6) return 12;
  return 15;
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
    const avgLikes = originals.reduce((sum, post) => sum + post.likes, 0) / originals.length;
    if (avgLikes >= 1) return 6;
    if (originals.some((post) => engagementOf(post) > 0)) return 3;
    return 2;
  }
  if (rate >= 0.05) return 15;
  if (rate >= 0.02) return 12;
  if (rate >= 0.01) return 9;
  if (rate >= 0.005) return 6;
  if (rate > 0) return 3;
  return 0;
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

export function reachShare(posts: ScorePost[], followers: number): number | null {
  const views = posts
    .filter((post) => !post.isRetweet && post.impressions !== null)
    .map((post) => post.impressions ?? 0);
  const typical = median(views);
  if (typical === null || followers <= 0) return null;
  return typical / followers;
}

export function reachPoints(share: number | null): number {
  if (share === null || !Number.isFinite(share) || share <= 0) return 0;
  if (share >= 0.5) return 15;
  if (share >= 0.2) return 12;
  if (share >= 0.1) return 8;
  if (share >= 0.03) return 5;
  return 2;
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

  const points: Record<FactorId, number> = {
    profile: profile.points,
    ratio: ratioPoints(input.followers, input.following),
    age: agePoints(days),
    premium: input.premium ? FACTOR_MAX.premium : 0,
    regularity: input.postsReadable ? regularityPoints(postsIn7d) : 0,
    engagement: input.postsReadable ? engagementPoints(input.posts) : 0,
    reach: input.postsReadable ? reachPoints(share) : 0,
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
