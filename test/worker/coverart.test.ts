import { describe, expect, it } from "vitest";
import { findCoverArt } from "../../worker/coverart";
import { createApp } from "../../worker/index";
import { fakeEnv, routeFetch } from "./fakes";

const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status });
// MusicBrainz release-group search: a tribute first, then the real album (a Bandcamp-only release, say).
const groups = json({
  "release-groups": [
    { id: "rg-tribute", title: "Diamond Jubilee", "artist-credit": [{ name: "Various Artists" }] },
    { id: "rg-1", title: "Diamond Jubilee", "artist-credit": [{ name: "Cindy Lee" }] },
  ],
});
const art = json({ images: [
  { front: false, thumbnails: { "500": "https://archive.org/back-500.jpg" } },
  { front: true, image: "https://archive.org/front.jpg", thumbnails: { "500": "https://archive.org/front-500.jpg", small: "https://archive.org/s.jpg" } },
] });

describe("findCoverArt (Cover Art Archive via MusicBrainz)", () => {
  it("finds the release group whose artist and title match, and returns its 500px front cover", async () => {
    const f = routeFetch([[/musicbrainz\.org\/ws\/2\/release-group/, groups], [/coverartarchive\.org\/release-group\/rg-1$/, art]]);
    expect(await findCoverArt("Cindy Lee", "Diamond Jubilee", f)).toBe("https://archive.org/front-500.jpg");
    expect(f.calls.some((u) => u.includes("rg-tribute"))).toBe(false);
  });

  it("identifies the app to MusicBrainz, as its rules require", async () => {
    let ua: string | null = null;
    const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("musicbrainz.org")) { ua = new Headers(init?.headers).get("user-agent"); return groups(); }
      return art();
    }) as typeof fetch;
    await findCoverArt("Cindy Lee", "Diamond Jubilee", f);
    expect(ua).toMatch(/^Reshelved\//);
  });

  it("is null when no release group matches, or the match has no front cover", async () => {
    expect(await findCoverArt("Nobody", "Nothing", routeFetch([[/musicbrainz/, json({ "release-groups": [] })]]))).toBeNull();
    const noArt = routeFetch([[/musicbrainz/, groups], [/coverartarchive/, () => new Response("", { status: 404 })]]);
    expect(await findCoverArt("Cindy Lee", "Diamond Jubilee", noArt)).toBeNull();
  });

  it("throws when MusicBrainz refuses (rate limit), so a miss isn't remembered as 'no cover'", async () => {
    await expect(findCoverArt("Cindy Lee", "Diamond Jubilee", routeFetch([[/musicbrainz/, json({}, 503)]]))).rejects.toThrow();
  });
});

describe("GET /api/cover falls back to Cover Art Archive", () => {
  it("asks it only after Deezer and iTunes both miss, and caches the hit", async () => {
    const env = fakeEnv();
    const f = routeFetch([
      [/api\.deezer\.com/, json({ data: [] })],
      [/itunes\.apple\.com/, json({ results: [] })],
      [/musicbrainz\.org/, groups],
      [/coverartarchive\.org/, art],
    ]);
    const res = await createApp({ fetch: f }).request("/api/cover?artist=Cindy%20Lee&title=Diamond%20Jubilee", {}, env);
    expect(await res.json()).toEqual({ url: "https://archive.org/front-500.jpg" });
    expect(await env.KV.get("cover:cindy lee|diamond jubilee")).toContain("front-500");
  });

  it("never asks it when Deezer has the cover", async () => {
    const f = routeFetch([[/api\.deezer\.com/, json({ data: [{ id: 1, title: "Diamond Jubilee", artist: { name: "Cindy Lee" }, cover_xl: "https://dz/x.jpg" }] })]]);
    await createApp({ fetch: f }).request("/api/cover?artist=Cindy%20Lee&title=Diamond%20Jubilee", {}, fakeEnv());
    expect(f.calls.some((u) => u.includes("musicbrainz"))).toBe(false);
  });
});
