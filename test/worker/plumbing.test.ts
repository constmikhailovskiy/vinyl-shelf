import { describe, expect, it, vi } from "vitest";
import { cached } from "../../worker/cache";
import { addSpend, costUsd, underCap } from "../../worker/budget";
import app from "../../worker/index";
import { fakeEnv, fakeKv } from "./fakes";

const kvOf = (k: ReturnType<typeof fakeKv>) => k as unknown as KVNamespace;

describe("cached", () => {
  it("computes once and serves the stored value after", async () => {
    const kv = fakeKv();
    const fn = vi.fn(async () => ({ n: 1 }));
    expect(await cached(kvOf(kv), "k", 60, fn)).toEqual({ n: 1 });
    expect(await cached(kvOf(kv), "k", 60, fn)).toEqual({ n: 1 });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(kv.ttls.get("k")).toBe(60);
  });
  it("does not store undefined", async () => {
    const kv = fakeKv();
    const fn = vi.fn(async () => undefined);
    await cached(kvOf(kv), "k", 60, fn);
    await cached(kvOf(kv), "k", 60, fn);
    expect(fn).toHaveBeenCalledTimes(2);
  });
  it("stores nothing when the work fails", async () => {
    const kv = fakeKv();
    await expect(cached(kvOf(kv), "k", 60, async () => { throw new Error("down"); })).rejects.toThrow("down");
    expect(kv.data.size).toBe(0);
  });
});

describe("spend cap", () => {
  it("prices Haiku 5.5 tokens", () => {
    expect(costUsd({ input_tokens: 1_000_000, output_tokens: 1_000_000 })).toBeCloseTo(0.6);
  });
  it("closes after a dollar a day by default", async () => {
    const env = fakeEnv();
    expect(await underCap(kvOf(env.KV), env, "2026-11-19")).toBe(true);
    await addSpend(kvOf(env.KV), 1.01, "2026-11-19");
    expect(await underCap(kvOf(env.KV), env, "2026-11-19")).toBe(false);
    expect(await underCap(kvOf(env.KV), env, "2026-11-20")).toBe(true);
  });
  it("respects DAILY_CAP_USD", async () => {
    const env = fakeEnv({ DAILY_CAP_USD: "5" });
    await addSpend(kvOf(env.KV), 2, "2026-11-19");
    expect(await underCap(kvOf(env.KV), env, "2026-11-19")).toBe(true);
  });
});

describe("rate limit", () => {
  it("answers 429 on /api/facts when the limiter says no", async () => {
    const env = fakeEnv({ RATE_LIMITER: { limit: async () => ({ success: false }) } as unknown as RateLimit });
    const res = await app.request("/api/facts?artist=a&title=b", {}, env);
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ status: "error" });
  });
});

describe("/api/itunes", () => {
  it("serves a cached answer without calling Apple", async () => {
    const env = fakeEnv();
    await env.KV.put("itunes:cocteau twins|garlands", JSON.stringify({ url: "https://x/600x600bb.jpg" }));
    const res = await app.request("/api/itunes?artist=Cocteau%20Twins&title=Garlands", {}, env);
    expect(await res.json()).toEqual({ url: "https://x/600x600bb.jpg" });
  });
});

describe("review fixes: rate limit and KV writes", () => {
  const denied = { limit: async () => ({ success: false }) } as unknown as RateLimit;

  it("serves cached facts even when the limiter would refuse", async () => {
    const env = fakeEnv({ RATE_LIMITER: denied });
    const cachedSection = { status: "empty" };
    await env.KV.put("facts:a|b", JSON.stringify(cachedSection));
    const res = await app.request("/api/facts?artist=a&title=b", {}, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(cachedSection);
  });

  it("rate-limits uncached iTunes and Discogs lookups", async () => {
    const env = fakeEnv({ RATE_LIMITER: denied });
    expect((await app.request("/api/itunes?artist=a&title=b", {}, env)).status).toBe(429);
    expect((await app.request("/api/details/1", {}, env)).status).toBe(429);
  });
});
