import { describe, expect, it, vi } from "vitest";
import { resolveCover } from "../../src/lib/covers";
import { colorFromString } from "../../shared/normalize";
import type { Album, CoverInfo } from "../../shared/types";

const now = () => new Date("2026-11-19T12:00:00Z");
const garlands: Album = {
  id: "discogs:62111", artist: "Cocteau Twins", title: "Garlands", year: 1982, labels: ["4AD"],
  catalogNos: ["CAD 211"], format: "LP, Album", discs: 1, dateAdded: null, discogsReleaseId: 62111,
};

describe("resolveCover", () => {
  it("uses the cover our Worker finds", async () => {
    const c = await resolveCover(garlands, { cover: async () => "https://cdn.example/1000.jpg", now });
    expect(c).toEqual({ url: "https://cdn.example/1000.jpg", ...colorFromString("4AD"), resolvedAt: now().toISOString() });
  });
  it("remembers a miss with the label colour", async () => {
    const c = await resolveCover(garlands, { cover: async () => null, now });
    expect(c).toEqual({ url: null, ...colorFromString("4AD"), resolvedAt: now().toISOString() });
  });
  it("does not look again for 7 days after a miss", async () => {
    const cached: CoverInfo = { url: null, ...colorFromString("4AD"), resolvedAt: "2026-11-15T12:00:00Z" };
    const cover = vi.fn(async () => "x");
    expect(await resolveCover(garlands, { cover, now }, cached)).toBe(cached);
    expect(cover).not.toHaveBeenCalled();
  });
  it("looks again after 7 days", async () => {
    const cached: CoverInfo = { url: null, ...colorFromString("4AD"), resolvedAt: "2026-11-01T12:00:00Z" };
    expect((await resolveCover(garlands, { cover: async () => "https://cdn.example/a.jpg", now }, cached)).url).toBe("https://cdn.example/a.jpg");
  });
  it("throws when the lookup failed, so nothing is remembered", async () => {
    await expect(resolveCover(garlands, { cover: async () => { throw new Error("502"); }, now })).rejects.toThrow();
  });
});
