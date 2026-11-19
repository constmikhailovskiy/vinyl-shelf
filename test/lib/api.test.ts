import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchItunesArtwork } from "../../src/lib/api";

afterEach(() => vi.unstubAllGlobals());

describe("fetchItunesArtwork", () => {
  it("returns null only for a real miss", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ url: null })));
    expect(await fetchItunesArtwork("a", "b")).toBeNull();
  });
  it("throws on a failed lookup so the miss is not remembered", async () => {
    vi.stubGlobal("fetch", async () => new Response("", { status: 502 }));
    await expect(fetchItunesArtwork("a", "b")).rejects.toThrow();
  });
  it("throws when offline", async () => {
    vi.stubGlobal("fetch", async () => { throw new TypeError("Failed to fetch"); });
    await expect(fetchItunesArtwork("a", "b")).rejects.toThrow();
  });
});
