import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createApp } from "../../worker/index";
import { fakeEnv, routeFetch } from "./fakes";

const fx = (n: string) => () => new Response(readFileSync(`test/fixtures/${n}`, "utf8"));
const url = "/api/listen?artist=Cocteau%20Twins&title=Heaven%20Or%20Las%20Vegas";
const both = () => routeFetch([[/api\.deezer\.com/, fx("deezer-search-heaven.json")], [/itunes\.apple\.com/, fx("itunes-search.json")]]);

describe("GET /api/listen", () => {
  it("finds the album's Apple Music and Deezer pages, without Apple's tracking parameter", async () => {
    const env = fakeEnv();
    const res = await createApp({ fetch: both() }).request(url, {}, env);
    expect(await res.json()).toEqual({
      apple: "https://music.apple.com/us/album/heaven-or-las-vegas-remastered/258198881",
      deezer: "https://www.deezer.com/album/106054",
    });
    expect(env.KV.data.has("listen:cocteau twins|heaven or las vegas")).toBe(true);
  });

  it("links Deezer straight from a known Deezer album id, without searching Deezer", async () => {
    const f = routeFetch([[/itunes\.apple\.com/, fx("itunes-search.json")]]);
    const res = await createApp({ fetch: f }).request(`${url}&deezerId=6508995`, {}, fakeEnv());
    expect(((await res.json()) as { deezer: string }).deezer).toBe("https://www.deezer.com/album/6508995");
    expect(f.calls.some((u) => u.includes("deezer"))).toBe(false);
  });

  it("serves the second request from KV", async () => {
    const env = fakeEnv();
    const f = both();
    const app = createApp({ fetch: f });
    await app.request(url, {}, env);
    const n = f.calls.length;
    await app.request(url, {}, env);
    expect(f.calls.length).toBe(n);
  });

  it("keeps the link it found when the other service fails, and caches nothing", async () => {
    const env = fakeEnv();
    const f = routeFetch([[/api\.deezer\.com/, fx("deezer-search-heaven.json")], [/itunes\.apple\.com/, () => new Response("", { status: 503 })]]);
    const res = await createApp({ fetch: f }).request(url, {}, env);
    expect(await res.json()).toEqual({ apple: null, deezer: "https://www.deezer.com/album/106054" });
    expect([...env.KV.data.keys()].filter((k) => k.startsWith("listen:"))).toEqual([]);
  });

  it("answers nulls without caching when neither service has the album", async () => {
    const env = fakeEnv();
    const f = routeFetch([[/api\.deezer\.com/, fx("deezer-search-empty.json")], [/itunes\.apple\.com/, () => new Response(JSON.stringify({ results: [] }))]]);
    const res = await createApp({ fetch: f }).request(url, {}, env);
    expect(await res.json()).toEqual({ apple: null, deezer: null });
    expect([...env.KV.data.keys()].filter((k) => k.startsWith("listen:"))).toEqual([]);
  });

  it("ignores a deezerId that is not a number", async () => {
    const res = await createApp({ fetch: both() }).request(`${url}&deezerId=1%2F..%2Fevil`, {}, fakeEnv());
    expect(((await res.json()) as { deezer: string }).deezer).toBe("https://www.deezer.com/album/106054");
  });

  it("answers 400 without artist or title", async () => {
    expect((await createApp({ fetch: both() }).request("/api/listen?artist=x", {}, fakeEnv())).status).toBe(400);
  });
});
