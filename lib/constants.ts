/** How long a brand-new post can be missing from search before we treat that as evidence. */
export const INDEX_LAG_MS = 15 * 60 * 1000;

/** Recent search on the official API only covers this window. */
export const RECENT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/** First page of a user's posts, excluding reposts. Recent search's minimum page size is 10. */
export const TWEET_PAGE = 10;

/** User-search page size. We pay per user returned, so the page stays small. */
export const USER_SEARCH_MAX = 10;

/** How many of the account's own recent replies we try to find in conversation search. */
export const MAX_GHOST_REPLIES = 2;

/** Default memory-cache lifetime. Repeat views of the same handle do not call X again. */
export const DEFAULT_CACHE_TTL_SECONDS = 900;

/** X API list prices, pay-per-use, as published for late 2026. Failed calls are free. */
export const PRICE_USER_READ_USD = 0.01;
export const PRICE_POST_READ_USD = 0.005;

/**
 * Upper bound for one cold check if every call returns a full page.
 * A typical exact-handle check returns far fewer rows than this.
 */
export function worstCaseCheckUsd(): number {
  const userReads = 1 + USER_SEARCH_MAX;
  const postReads = TWEET_PAGE + TWEET_PAGE + MAX_GHOST_REPLIES * TWEET_PAGE;
  const raw = userReads * PRICE_USER_READ_USD + postReads * PRICE_POST_READ_USD;
  return Math.round(raw * 1000) / 1000;
}
