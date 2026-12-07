import { MAX_GHOST_REPLIES, TWEET_PAGE, USER_SEARCH_MAX } from "./constants";
import { classifyReplies, judgeSearch, pickReplies } from "./checks";
import { parseTweetIds, parseTweetList, parseUserPayload, parseUsernames } from "./parse-x";
import type { ConversationProbe, ProbeError, Snapshot, SuggestionProbe, XPost } from "./types";

const USER_FIELDS = [
  "created_at",
  "description",
  "entities",
  "location",
  "name",
  "profile_image_url",
  "protected",
  "public_metrics",
  "url",
  "username",
  "verified",
  "verified_type",
].join(",");

const TWEET_FIELDS = [
  "author_id",
  "conversation_id",
  "created_at",
  "in_reply_to_user_id",
  "public_metrics",
  "referenced_tweets",
].join(",");

export function mapHttpStatus(status: number): ProbeError | "not_found" | "ok" {
  if (status === 200) return "ok";
  if (status === 401) return "unauthorized";
  if (status === 402) return "credits";
  if (status === 403) return "forbidden";
  if (status === 404) return "not_found";
  if (status === 429) return "rate_limited";
  if (status >= 500 && status <= 599) return "server";
  return "bad_response";
}

type XResponse =
  | { ok: true; body: unknown }
  | { ok: false; error: ProbeError | "not_found" };

function blankSuggestion(): SuggestionProbe {
  return { state: "error", usernames: [] };
}

function emptySnapshot(handle: string, now: Date, userError: Snapshot["userError"]): Snapshot {
  return {
    handle,
    fetchedAt: now.toISOString(),
    user: null,
    userError,
    timeline: null,
    timelineError: null,
    suggestion: blankSuggestion(),
    postSearch: { state: "skipped", ids: [] },
    replyPool: "not_read",
    conversations: [],
    rank: { available: false, samples: [] },
  };
}

async function xGet(path: string, params: Record<string, string>): Promise<XResponse> {
  const token = process.env.X_BEARER_TOKEN?.trim();
  if (!token) return { ok: false, error: "unauthorized" };

  const url = new URL(`https://api.x.com${path}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);

  try {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(12_000),
      cache: "no-store",
    });
    const text = await response.text();
    let body: unknown = null;
    if (text) {
      try {
        body = JSON.parse(text) as unknown;
      } catch {
        body = null;
      }
    }
    const mapped = mapHttpStatus(response.status);
    if (mapped === "ok") {
      if (body === null) return { ok: false, error: "bad_response" };
      return { ok: true, body };
    }
    if (mapped === "not_found") return { ok: false, error: "not_found" };
    return { ok: false, error: mapped };
  } catch {
    return { ok: false, error: "network" };
  }
}

async function fetchSuggestion(handle: string): Promise<SuggestionProbe> {
  const response = await xGet("/2/users/search", {
    query: handle,
    max_results: String(USER_SEARCH_MAX),
    "user.fields": "username",
  });
  if (!response.ok) {
    // User search is often limited to a logged-in user token. That is "unavailable", not a ban.
    if (
      response.error === "unauthorized" ||
      response.error === "forbidden" ||
      response.error === "not_found"
    ) {
      return { state: "unavailable", usernames: [] };
    }
    return { state: "error", usernames: [] };
  }
  return { state: "ok", usernames: parseUsernames(response.body) };
}

async function fetchConversations(handle: string, replies: XPost[]): Promise<ConversationProbe[]> {
  const probes: ConversationProbe[] = [];
  for (const reply of replies) {
    if (!/^[0-9]{1,25}$/.test(reply.conversationId) || !/^[0-9]{1,25}$/.test(reply.id)) {
      probes.push({ replyId: reply.id, state: "error", ids: [] });
      continue;
    }
    const response = await xGet("/2/tweets/search/recent", {
      query: `conversation_id:${reply.conversationId} from:${handle}`,
      max_results: String(TWEET_PAGE),
      "tweet.fields": "id,created_at,conversation_id,referenced_tweets",
    });
    const probe: ConversationProbe = response.ok
      ? { replyId: reply.id, state: "ok", ids: parseTweetIds(response.body) }
      : { replyId: reply.id, state: "error", ids: [] };
    probes.push(probe);
    // One publicly indexed reply is enough to pass. Keep going when the reply is missing,
    // so a single odd thread does not decide the check by itself.
    if (probe.state === "ok" && probe.ids.includes(reply.id)) break;
  }
  return probes;
}

/** Read the public X data for one handle. Callers must already have validated the handle. */
export async function fetchSnapshot(handle: string, now: Date): Promise<Snapshot> {
  const lookup = await xGet(`/2/users/by/username/${handle}`, { "user.fields": USER_FIELDS });
  if (!lookup.ok) {
    return emptySnapshot(handle, now, lookup.error === "not_found" ? "not_found" : lookup.error);
  }
  const user = parseUserPayload(lookup.body);
  if (!user) return emptySnapshot(handle, now, "bad_response");

  if (user.protected) {
    const suggestion = await fetchSuggestion(handle);
    return {
      handle,
      fetchedAt: now.toISOString(),
      user,
      userError: null,
      timeline: null,
      timelineError: null,
      suggestion,
      postSearch: { state: "skipped", ids: [] },
      replyPool: "not_read",
      conversations: [],
      rank: { available: false, samples: [] },
    };
  }

  const [timelineRes, searchRes, suggestion] = await Promise.all([
    xGet(`/2/users/${user.id}/tweets`, {
      max_results: String(TWEET_PAGE),
      exclude: "retweets",
      "tweet.fields": TWEET_FIELDS,
    }),
    xGet("/2/tweets/search/recent", {
      query: `from:${handle} -is:retweet`,
      max_results: String(TWEET_PAGE),
      "tweet.fields": "id,created_at,conversation_id,referenced_tweets",
    }),
    fetchSuggestion(handle),
  ]);

  const timeline = timelineRes.ok ? parseTweetList(timelineRes.body) : null;
  const timelineError = timelineRes.ok ? null : timelineRes.error === "not_found" ? "bad_response" : timelineRes.error;
  const postSearch = searchRes.ok
    ? { state: "ok" as const, ids: parseTweetIds(searchRes.body) }
    : { state: "error" as const, ids: [] };

  const partial: Snapshot = {
    handle,
    fetchedAt: now.toISOString(),
    user,
    userError: null,
    timeline,
    timelineError,
    suggestion,
    postSearch,
    replyPool: timeline ? classifyReplies(timeline, now) : "not_read",
    conversations: [],
    rank: { available: false, samples: [] },
  };

  const searchVerdict = judgeSearch(user, partial, now);
  if (timeline && searchVerdict.status === "pass" && partial.replyPool === "ready") {
    partial.conversations = await fetchConversations(handle, pickReplies(timeline, now, MAX_GHOST_REPLIES));
  }
  return partial;
}
