import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getCandidates, keepCandidates } from "../../worker/recs";
import { createApp } from "../../worker/index";
import type { Llm } from "../../worker/llm";
import type { Rec } from "../../shared/types";
import { fakeEnv } from "./fakes";

const similar = readFileSync("test/fixtures/lastfm-similar-cocteau.json", "utf8");
const top = JSON.parse(readFileSync("test/fixtures/lastfm-topalbums.json", "utf8")) as Record<string, unknown>;

function lastfmFetch() {
  const calls: string[] = [];
  const fn = async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    calls.push(url.toString());
    if (url.searchParams.get("method") === "artist.getsimilar") return new Response(similar);
    const artist = url.searchParams.get("artist") ?? "";
    return new Response(JSON.stringify(top[artist] ?? { topalbums: { album: [] } }));
  };
  return Object.assign(fn as typeof fetch, { calls });
}

const fakeLlm = (picks: { artist: string; title: string; why: string }[]): Llm & { calls: number } => {
  const llm = { calls: 0, async parse() { llm.calls++; return { data: { picks }, usd: 0.0005 } as never; } };
  return llm;
};
const url = "/api/recs?artist=Cocteau%20Twins&title=Heaven%20Or%20Las%20Vegas";

describe("getCandidates", () => {
  it("collects top albums of similar artists without duplicates or (null)", async () => {
    const f = lastfmFetch();
    const c = await getCandidates("Cocteau Twins", "key", f);
    expect(c.map((x) => `${x.artist} – ${x.title}`)).toEqual([
      "Lush – Spooky", "Lush – Split", "Pale Saints – The Comforts of Madness", "Pale Saints – In Ribbons", "His Name Is Alive – Livonia",
    ]);
    expect(c[0]).toMatchObject({ mbid: "mb-spooky", image: "https://lastfm.example/xl.jpg" });
    expect(f.calls.length).toBeLessThanOrEqual(7);
  });
});

describe("keepCandidates", () => {
  it("drops picks that are not candidates and matches loosely on case and punctuation", () => {
    const cands = [{ artist: "Pale Saints", title: "The Comforts of Madness", mbid: "m1" }];
    const picks: Rec[] = [
      { artist: "pale saints", title: "the comforts of madness", why: "w" },
      { artist: "Slowdive", title: "Souvlaki", why: "made up" },
    ];
    expect(keepCandidates(picks, cands)).toEqual([{ artist: "Pale Saints", title: "The Comforts of Madness", mbid: "m1", why: "w" }]);
  });
});

describe("GET /api/recs", () => {
  it("returns at most 10 picks, all from the candidates", async () => {
    const picks = Array.from({ length: 12 }, (_, i) => ({ artist: "Lush", title: i === 0 ? "Spooky" : `Fake ${i}`, why: "x" }));
    picks.push({ artist: "Pale Saints", title: "In Ribbons", why: "y" });
    const env = fakeEnv();
    const res = await createApp({ fetch: lastfmFetch(), llm: () => fakeLlm(picks) }).request(url, {}, env);
    const body = (await res.json()) as { status: string; data: { recs: Rec[] } };
    expect(body.status).toBe("ok");
    expect(body.data.recs.map((r) => r.title)).toEqual(["Spooky", "In Ribbons"]);
    expect(await env.KV.get("recs:cocteau twins|heaven or las vegas")).not.toBeNull();
  });

  it("is capped without calling the model once the daily cap is spent", async () => {
    const env = fakeEnv();
    await env.KV.put(`spend:${new Date().toISOString().slice(0, 10)}`, "5");
    const llm = fakeLlm([]);
    const res = await createApp({ fetch: lastfmFetch(), llm: () => llm }).request(url, {}, env);
    expect(await res.json()).toEqual({ status: "capped" });
    expect(llm.calls).toBe(0);
  });

  it("reports an error and caches nothing when Last.fm is down", async () => {
    const env = fakeEnv();
    const res = await createApp({ fetch: (async () => new Response("", { status: 500 })) as typeof fetch, llm: () => fakeLlm([]) })
      .request(url, {}, env);
    expect(await res.json()).toEqual({ status: "error" });
    expect(env.KV.data.size).toBe(0);
  });
});
