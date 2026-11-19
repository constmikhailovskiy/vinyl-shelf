export interface Env {
  KV: KVNamespace;
  ASSETS: Fetcher;
  ANTHROPIC_API_KEY: string;
  DISCOGS_TOKEN: string;
  LASTFM_API_KEY: string;
  DAILY_CAP_USD?: string;
  RATE_LIMITER?: RateLimit;
  /** Cheaper lookups (covers, search): a higher per-visitor limit than the model routes. */
  COVER_LIMITER?: RateLimit;
}
