export interface Env {
  KV: KVNamespace;
  ASSETS: Fetcher;
  ANTHROPIC_API_KEY: string;
  DISCOGS_TOKEN: string;
  DAILY_CAP_USD?: string;
  RATE_LIMITER?: RateLimit;
  /** Cheaper lookups (covers, search): a higher per-visitor limit than the model routes. */
  COVER_LIMITER?: RateLimit;
  /** Shared shelves: 5 creates, updates or deletes a minute per visitor. */
  SHARE_LIMITER?: RateLimit;
  /** Site-wide daily cap on share creates and updates (default 100), to protect the free KV write quota. */
  SHARE_WRITES_PER_DAY?: string;
  /** Link this phone: synced copies and pairing codes (D1). */
  DB?: D1Database;
  /** Sync routes: 60 requests a minute per visitor. */
  SYNC_LIMITER?: RateLimit;
  /** Joining by code: 10 tries a minute per visitor (codes can't be guessed; no KV writes spent on counting). */
  SYNC_JOIN_LIMITER?: RateLimit;
  /** Site-wide daily cap on new synced copies (default 200), to protect D1's free storage. */
  SYNC_CREATES_PER_DAY?: string;
}
