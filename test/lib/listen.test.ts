import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchListen, listenLinks } from "../../src/lib/listen";

const album = { artist: "Cindy Lee", title: "Diamond Jubilee" };

afterEach(() => vi.unstubAllGlobals());

describe("listenLinks", () => {
  it("offers five services in a fixed order, searching where there is no exact page", () => {
    const links = listenLinks(album, { apple: null, deezer: null });
    expect(links.map((l) => l.label)).toEqual(["Apple Music", "Spotify", "YouTube Music", "Deezer", "Bandcamp"]);
    const q = encodeURIComponent("Cindy Lee Diamond Jubilee");
    expect(links.map((l) => l.href)).toEqual([
      `https://music.apple.com/search?term=${q}`,
      `https://open.spotify.com/search/${q}`,
      `https://music.youtube.com/search?q=${q}`,
      `https://www.deezer.com/search/${q}/album`,
      `https://bandcamp.com/search?q=${q}&item_type=a`,
    ]);
    expect(links.every((l) => l.exact === false)).toBe(true);
  });

  it("uses the album's own Apple Music and Deezer pages when they were found", () => {
    const links = listenLinks(album, { apple: "https://music.apple.com/us/album/x/1", deezer: "https://www.deezer.com/album/2" });
    expect(links.find((l) => l.label === "Apple Music")).toMatchObject({ href: "https://music.apple.com/us/album/x/1", exact: true });
    expect(links.find((l) => l.label === "Deezer")).toMatchObject({ href: "https://www.deezer.com/album/2", exact: true });
  });

  it("only trusts exact links on the services' own hosts", () => {
    const links = listenLinks(album, { apple: "https://evil.example/x", deezer: "javascript:alert(1)" });
    expect(links.find((l) => l.label === "Apple Music")!.exact).toBe(false);
    expect(links.find((l) => l.label === "Deezer")!.exact).toBe(false);
  });
});

describe("fetchListen", () => {
  it("asks the Worker, passing a known Deezer album id", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (u: string) => { calls.push(u); return new Response(JSON.stringify({ apple: "a", deezer: "d" })); }));
    expect(await fetchListen({ ...album, deezerAlbumId: 42 })).toEqual({ apple: "a", deezer: "d" });
    expect(calls[0]).toBe("/api/listen?artist=Cindy+Lee&title=Diamond+Jubilee&deezerId=42");
  });

  it("never throws: a failure means no exact links", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    expect(await fetchListen(album)).toEqual({ apple: null, deezer: null });
  });
});
