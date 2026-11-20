import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getCandidates, keepCandidates } from "../../worker/recs";
import { createApp } from "../../worker/index";
import type { Llm } from "../../worker/llm";
import type { Rec } from "../../shared/types";
import { fakeEnv, routeFetch } from "./fakes";

const fakeLlm = (picks: { artist: string; title: string; why: string }[]): Llm & { calls: number } => {
  const llm = { calls: 0, async parse() { llm.calls++; return { data: { picks }, usd: 0.0005 } as never; } };
  return llm;
};
const fx = (name: string) => () => new Response(readFileSync(`test/fixtures/${name}.json`, "utf8"));
const json = (body: unknown) => () => new Response(JSON.stringify(body));
// Deezer: Cocteau Twins → related This Mortal Coil (2008) and Cranes (2041). Cranes gets one single added.
const cranes = JSON.parse(readFileSync("test/fixtures/deezer-albums-2041.json", "utf8")) as { data: object[] };
cranes.data.unshift({ id: 1, title: "Jewel", record_type: "single", cover_xl: "https://x/j.jpg" });
cranes.data.splice(3, 0, { id: 2, title: "Particles & Waves (Remastered)", record_type: "album", cover_xl: "https://x/p.jpg" });
const deezerRoutes: [RegExp, () => Response][] = [
  [/api\.deezer\.com\/search\/artist/, fx("deezer-artist-cocteau")],
  [/api\.deezer\.com\/artist\/1041\/related/, fx("deezer-related-cocteau")],
  [/api\.deezer\.com\/artist\/2008\/albums/, fx("deezer-albums-2008")],
  [/api\.deezer\.com\/artist\/2041\/albums/, json(cranes)],
];
const url = "/api/recs?artist=Cocteau%20Twins&title=Heaven%20Or%20Las%20Vegas";

describe("getCandidates from Deezer", () => {
  it("collects albums by Deezer's related artists: albums only, editions folded, no duplicates", async () => {
    const c = await getCandidates("Cocteau Twins", routeFetch(deezerRoutes));
    const titles = c.map((x) => `${x.artist} — ${x.title}`);
    expect(titles).toContain("This Mortal Coil — Filigree & Shadow");
    expect(titles).toContain("Cranes — Future Songs");
    expect(titles.filter((t) => t === "Cranes — Particles & Waves")).toHaveLength(1);
    expect(titles).not.toContain("Cranes — Jewel");
    expect(c.filter((x) => x.artist === "Cranes")).toHaveLength(5);
    expect(c.find((x) => x.title === "Filigree & Shadow")!.image).toMatch(/^https:/);
  });

  it("asks for related artists of the artist whose name matches, not just the first hit", async () => {
    const f = routeFetch([
      [/search\/artist/, json({ data: [{ id: 9, name: "Cocteau Twins Tribute" }, { id: 1041, name: "Cocteau Twins" }] })],
      ...deezerRoutes.slice(1),
    ]);
    await getCandidates("Cocteau Twins", f);
    expect(f.calls.some((u) => u.includes("/artist/1041/related"))).toBe(true);
    expect(f.calls.some((u) => u.includes("/artist/9/"))).toBe(false);
  });

  it("never calls Last.fm: no candidates when Deezer knows no such artist", async () => {
    const calls: string[] = [];
    const f = (async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return new Response(JSON.stringify(String(input).includes("api.deezer.com") ? { data: [] } : { similarartists: { artist: [{ name: "Lush" }] } }));
    }) as typeof fetch;
    expect(await getCandidates("Nobody", f)).toEqual([]);
    expect(calls.some((u) => u.includes("audioscrobbler"))).toBe(false);
  });

  it("throws when Deezer is down, so the page says it couldn't load", async () => {
    const f = routeFetch([[/api\.deezer\.com/, json({ error: { message: "Quota limit exceeded" } })]]);
    await expect(getCandidates("Cocteau Twins", f)).rejects.toThrow();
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
    const picks = Array.from({ length: 12 }, (_, i) => ({ artist: "Cranes", title: i === 0 ? "Future Songs" : `Fake ${i}`, why: "x" }));
    picks.push({ artist: "This Mortal Coil", title: "Blood", why: "y" });
    const env = fakeEnv();
    const res = await createApp({ fetch: routeFetch(deezerRoutes), llm: () => fakeLlm(picks) }).request(url, {}, env);
    const body = (await res.json()) as { status: string; data: { recs: Rec[] } };
    expect(body.status).toBe("ok");
    expect(body.data.recs.map((r) => r.title)).toEqual(["Future Songs", "Blood"]);
    expect(await env.KV.get("recs:cocteau twins|heaven or las vegas")).not.toBeNull();
  });

  it("needs no key for candidates, from Deezer alone", async () => {
    const env = fakeEnv();
    const picks = [{ artist: "Cranes", title: "Future Songs", why: "Same ethereal, dream-pop haze." }];
    const res = await createApp({ fetch: routeFetch(deezerRoutes), llm: () => fakeLlm(picks) }).request(url, {}, env);
    const body = (await res.json()) as { status: string; data: { recs: Rec[] } };
    expect(body.status).toBe("ok");
    expect(body.data.recs[0]).toMatchObject({ artist: "Cranes", title: "Future Songs" });
  });

  it("books the recommendation call's real cost when it is above the reservation", async () => {
    const env = fakeEnv();
    const picks = [{ artist: "Cranes", title: "Future Songs", why: "Same haze." }];
    const llm = { async parse() { return { data: { picks }, usd: 0.0009 } as never; } };
    await createApp({ fetch: routeFetch(deezerRoutes), llm: () => llm }).request(url, {}, env);
    expect(Number(await env.KV.get(`spend:${new Date().toISOString().slice(0, 10)}`))).toBeCloseTo(0.0009, 9);
  });

  it("lets about 2,000 typical calls through a $1 cap, not 500", async () => {
    // $0.0015 left: three typical $0.0004 calls book $0.0005 each and all run; a flat $0.002 allowed one.
    const env = fakeEnv();
    await env.KV.put(`spend:${new Date().toISOString().slice(0, 10)}`, "0.9985");
    const picks = [{ artist: "Cranes", title: "Future Songs", why: "Same haze." }];
    let calls = 0;
    const llm = { async parse() { calls++; return { data: { picks }, usd: 0.0004 } as never; } };
    const app = createApp({ fetch: routeFetch(deezerRoutes), llm: () => llm });
    for (const t of ["A", "B", "C"]) await app.request(`/api/recs?artist=Cocteau%20Twins&title=${t}`, {}, env);
    expect(calls).toBe(3);
  });

  it("is capped without calling the model once the daily cap is spent", async () => {
    const env = fakeEnv();
    await env.KV.put(`spend:${new Date().toISOString().slice(0, 10)}`, "5");
    const llm = fakeLlm([]);
    const res = await createApp({ fetch: routeFetch(deezerRoutes), llm: () => llm }).request(url, {}, env);
    expect(await res.json()).toEqual({ status: "capped" });
    expect(llm.calls).toBe(0);
  });

  it("reports an error and caches nothing when Deezer is down", async () => {
    const env = fakeEnv();
    const res = await createApp({ fetch: (async () => new Response("", { status: 500 })) as typeof fetch, llm: () => fakeLlm([]) })
      .request(url, {}, env);
    expect(await res.json()).toEqual({ status: "error" });
    expect(env.KV.data.size).toBe(0);
  });
});
