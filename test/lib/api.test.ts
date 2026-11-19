import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchCover, searchAlbums } from "../../src/lib/api";

afterEach(() => vi.unstubAllGlobals());

describe("fetchCover", () => {
  it("returns null only for a real miss", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ url: null })));
    expect(await fetchCover("a", "b")).toBeNull();
  });
  it("throws on a failed lookup so the miss is not remembered", async () => {
    vi.stubGlobal("fetch", async () => new Response("", { status: 502 }));
    await expect(fetchCover("a", "b")).rejects.toThrow();
  });
  it("throws when offline", async () => {
    vi.stubGlobal("fetch", async () => { throw new TypeError("Failed to fetch"); });
    await expect(fetchCover("a", "b")).rejects.toThrow();
  });
});

describe("searchAlbums", () => {
  it("throws when the search fails", async () => {
    vi.stubGlobal("fetch", async () => new Response("", { status: 429 }));
    await expect(searchAlbums("spooky")).rejects.toThrow();
  });
});
