import type { Env } from "../../worker/env";
import { fakeD1 } from "./d1";

/** In-memory stand-in for a KV namespace (get, put with metadata and TTL, delete, list by prefix). */
export function fakeKv() {
  const data = new Map<string, string>();
  const ttls = new Map<string, number | undefined>();
  const meta = new Map<string, unknown>();
  const kv = {
    data,
    ttls,
    meta,
    async getWithMetadata(key: string) {
      return { value: data.get(key) ?? null, metadata: meta.get(key) ?? null };
    },
    async list(opts: { prefix?: string } = {}) {
      const keys = [...data.keys()].filter((k) => k.startsWith(opts.prefix ?? "")).sort()
        .map((name) => ({ name, metadata: meta.get(name) }));
      return { keys, list_complete: true, cacheStatus: null };
    },
    async get(key: string, type?: "json" | "text") {
      const v = data.get(key);
      if (v === undefined) return null;
      return type === "json" ? JSON.parse(v) : v;
    },
    async put(key: string, value: string, opts?: { expirationTtl?: number; metadata?: unknown }) {
      data.set(key, value);
      ttls.set(key, opts?.expirationTtl);
      if (opts?.metadata !== undefined) meta.set(key, opts.metadata); else meta.delete(key);
    },
    async delete(key: string) {
      data.delete(key);
      ttls.delete(key);
      meta.delete(key);
    },
  };
  return kv;
}

export function fakeEnv(overrides: Partial<Env> = {}): Env & { KV: ReturnType<typeof fakeKv> } {
  return {
    KV: fakeKv(),
    DB: fakeD1(),
    ASSETS: {} as Fetcher,
    ANTHROPIC_API_KEY: "test",
    DISCOGS_TOKEN: "test",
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
