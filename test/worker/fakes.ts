import type { Env } from "../../worker/env";

/** In-memory stand-in for a KV namespace (get/put only, TTL recorded). */
export function fakeKv() {
  const data = new Map<string, string>();
  const ttls = new Map<string, number | undefined>();
  const kv = {
    data,
    ttls,
    async get(key: string, type?: "json" | "text") {
      const v = data.get(key);
      if (v === undefined) return null;
      return type === "json" ? JSON.parse(v) : v;
    },
    async put(key: string, value: string, opts?: { expirationTtl?: number }) {
      data.set(key, value);
      ttls.set(key, opts?.expirationTtl);
    },
  };
  return kv;
}

export function fakeEnv(overrides: Partial<Env> = {}): Env & { KV: ReturnType<typeof fakeKv> } {
  return {
    KV: fakeKv(),
    ASSETS: {} as Fetcher,
    ANTHROPIC_API_KEY: "test",
    DISCOGS_TOKEN: "test",
    LASTFM_API_KEY: "test",
    ...overrides,
  } as Env & { KV: ReturnType<typeof fakeKv> };
}
