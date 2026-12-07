import type { VerifiedType, XPost, XUser } from "./types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringField(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === "string" ? value : "";
}

function numberField(record: Record<string, unknown>, key: string): number {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : 0;
}

function optionalCount(record: Record<string, unknown>, key: string): number | null {
  const value = record[key];
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.max(0, value);
}

function verifiedType(value: unknown): VerifiedType | null {
  if (value === "blue" || value === "business" || value === "government") return value;
  return null;
}

function website(record: Record<string, unknown>): string {
  const direct = stringField(record, "url").trim();
  if (direct) return direct;
  const entities = record.entities;
  if (!isRecord(entities)) return "";
  const urlEntity = entities.url;
  if (!isRecord(urlEntity) || !Array.isArray(urlEntity.urls)) return "";
  const first = urlEntity.urls[0];
  if (!isRecord(first)) return "";
  return stringField(first, "expanded_url").trim();
}

/** Turn a `GET /2/users/by/username` body into our user shape. Returns null when the body is unusable. */
export function parseUserPayload(body: unknown): XUser | null {
  if (!isRecord(body) || !isRecord(body.data)) return null;
  const data = body.data;
  const id = stringField(data, "id");
  const username = stringField(data, "username");
  if (!id || !username) return null;

  const metrics = isRecord(data.public_metrics) ? data.public_metrics : {};
  const created = stringField(data, "created_at");

  return {
    id,
    username,
    name: stringField(data, "name"),
    description: stringField(data, "description"),
    location: stringField(data, "location"),
    url: website(data),
    avatarUrl: stringField(data, "profile_image_url"),
    protected: data.protected === true,
    verifiedType: verifiedType(data.verified_type),
    createdAt: created && !Number.isNaN(Date.parse(created)) ? created : null,
    followers: numberField(metrics, "followers_count"),
    following: numberField(metrics, "following_count"),
    tweetCount: numberField(metrics, "tweet_count"),
  };
}

function parseOnePost(value: unknown): XPost | null {
  if (!isRecord(value)) return null;
  const id = stringField(value, "id");
  const createdAt = stringField(value, "created_at");
  if (!id || !createdAt || Number.isNaN(Date.parse(createdAt))) return null;

  const refs = Array.isArray(value.referenced_tweets) ? value.referenced_tweets : [];
  const types = refs.filter(isRecord).map((ref) => stringField(ref, "type"));
  const metrics = isRecord(value.public_metrics) ? value.public_metrics : {};
  const conversationId = stringField(value, "conversation_id") || id;

  return {
    id,
    createdAt,
    conversationId,
    isRetweet: types.includes("retweeted"),
    isReply: types.includes("replied_to"),
    impressions: optionalCount(metrics, "impression_count"),
    likes: numberField(metrics, "like_count"),
    replies: numberField(metrics, "reply_count"),
    reposts: numberField(metrics, "retweet_count"),
    quotes: numberField(metrics, "quote_count"),
  };
}

/** Turn a user-tweets or recent-search body into posts. Bad rows are dropped, not guessed. */
export function parseTweetList(body: unknown): XPost[] {
  if (!isRecord(body) || !Array.isArray(body.data)) return [];
  return body.data.flatMap((row) => {
    const post = parseOnePost(row);
    return post ? [post] : [];
  });
}

export function parseTweetIds(body: unknown): string[] {
  return parseTweetList(body).map((post) => post.id);
}

/** Usernames from `GET /2/users/search`, lowercased for comparison. */
export function parseUsernames(body: unknown): string[] {
  if (!isRecord(body) || !Array.isArray(body.data)) return [];
  return body.data.flatMap((row) => {
    if (!isRecord(row)) return [];
    const username = stringField(row, "username").trim().toLowerCase();
    return username ? [username] : [];
  });
}
