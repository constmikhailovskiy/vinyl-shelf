import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findDeezerCover, searchDeezer } from "../../worker/deezer";
import { createApp } from "../../worker/index";
import { fakeEnv, routeFetch } from "./fakes";

const fx = (n: string) => readFileSync(`test/fixtures/${n}`, "utf8");
const heaven = () => new Response(fx("deezer-search-heaven.json"));
const empty = () => new Response(fx("deezer-search-empty.json"));
const HEAVEN_COVER = "https://cdn-images.dzcdn.net/images/cover/be62b1479e0baf17d8f9beca911ee8cd/1000x1000-000000-80-0-0.jpg";
const denied = { limit: async () => ({ success: false }) } as unknown as RateLimit;

describe("findDeezerCover", () => {
  it("returns the 1000px cover of the matching album", async () => {
    expect(await findDeezerCover("Cocteau Twins", "Heaven Or Las Vegas", routeFetch([[/deezer/, heaven]]))).toBe(HEAVEN_COVER);
  });
  it("tries a looser search before giving up", async () => {
    const f = routeFetch([[/deezer/, empty]]);
    expect(await findDeezerCover("Nobody Known", "Nothing Here", f)).toBeNull();
    expect(f.calls).toHaveLength(2);
  });
  it("throws when Deezer answers with an error body", async () => {
    const f = routeFetch([[/deezer/, () => new Response(JSON.stringify({ error: { type: "Exception", message: "Quota limit exceeded", code: 4 } }))]]);
    await expect(findDeezerCover("a", "b", f)).rejects.toThrow(/Quota/);
  });
});

describe("searchDeezer", () => {
  it("brings each result's cover and track count along (free: they're in the same reply)", async () => {
    const [first] = await searchDeezer("heaven", routeFetch([[/deezer/, () => new Response(fx("deezer-search-heaven.json"))]]));
    expect(first).toMatchObject({ title: "Heaven or Las Vegas", tracks: 10 });
    expect(first!.cover).toMatch(/^https:\/\/cdn-images\.dzcdn\.net\/.*250x250/);
  });

  it("maps results to albums and folds remasters into one", async () => {
    const albums = await searchDeezer("spooky lush", routeFetch([[/deezer/, () => new Response(fx("deezer-search-spooky.json"))]]));
    expect(albums[0]).toMatchObject({ id: "deezer:6508995", artist: "Lush", title: "Spooky", format: "Album", deezerAlbumId: 6508995 });
    expect(albums.filter((a) => a.artist === "Lush" && a.title.startsWith("Spooky"))).toHaveLength(1);
  });
});

describe("GET /api/cover", () => {
  it("serves a Deezer cover and caches the hit", async () => {
    const env = fakeEnv();
    const res = await createApp({ fetch: routeFetch([[/deezer/, heaven]]) }).request("/api/cover?artist=Cocteau%20Twins&title=Heaven%20Or%20Las%20Vegas", {}, env);
    expect(await res.json()).toEqual({ url: HEAVEN_COVER });
    expect(await env.KV.get("cover:cocteau twins|heaven or las vegas")).toContain(HEAVEN_COVER);
  });
  it("falls back to iTunes, and stores nothing when both miss", async () => {
    const env = fakeEnv();
    const f = routeFetch([[/deezer/, empty], [/itunes/, () => new Response(fx("itunes-search.json"))]]);
    const res = await createApp({ fetch: f }).request("/api/cover?artist=Nobody&title=Nothing", {}, env);
    expect(await res.json()).toEqual({ url: null });
    expect(env.KV.data.size).toBe(0);
    expect(f.calls.some((u) => u.includes("itunes"))).toBe(true);
  });
  it("is rate-limited only on a cache miss", async () => {
    const env = fakeEnv({ COVER_LIMITER: denied });
    await env.KV.put("cover:a|b", JSON.stringify({ url: "https://x/y.jpg" }));
    const app = createApp({ fetch: routeFetch([[/deezer/, heaven]]) });
    expect(await (await app.request("/api/cover?artist=a&title=b", {}, env)).json()).toEqual({ url: "https://x/y.jpg" });
    expect((await app.request("/api/cover?artist=c&title=d", {}, env)).status).toBe(429);
  });
  it("answers 502 when the lookups fail", async () => {
    const f = routeFetch([[/deezer/, () => { throw new Error("down"); }]]);
    expect((await createApp({ fetch: f }).request("/api/cover?artist=a&title=b", {}, fakeEnv())).status).toBe(502);
  });
});

describe("GET /api/search", () => {
  it("returns albums from Deezer", async () => {
    const f = routeFetch([[/deezer/, () => new Response(fx("deezer-search-spooky.json"))]]);
    const res = await createApp({ fetch: f }).request("/api/search?q=spooky%20lush", {}, fakeEnv());
    const body = (await res.json()) as { albums: { id: string }[] };
    expect(body.albums[0]!.id).toBe("deezer:6508995");
  });
});
