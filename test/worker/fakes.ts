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
    async delete(key: string) {
      data.delete(key);
      ttls.delete(key);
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

/** fetch stand-in that answers by URL pattern; unknown URLs fail loudly. */
export function routeFetch(routes: [RegExp, () => Response | Promise<Response>][]) {
  const calls: string[] = [];
  const fn = async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push(url);
    const hit = routes.find(([re]) => re.test(url));
    if (!hit) throw new Error(`unexpected fetch ${url}`);
    return hit[1]();
  };
  return Object.assign(fn, { calls });
}
