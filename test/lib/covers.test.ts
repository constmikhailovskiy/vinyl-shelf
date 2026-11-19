import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { createMb } from "../../src/lib/mb";
import { resolveCover } from "../../src/lib/covers";
import { colorFromString } from "../../shared/normalize";
import type { Album, CoverInfo } from "../../shared/types";

const fixture = (name: string) => readFileSync(`test/fixtures/${name}`, "utf8");
const json = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "application/json" } });
const now = () => new Date("2026-11-19T12:00:00Z");
const instant = async <T>(job: () => Promise<T>) => job();

const garlands: Album = {
  id: "discogs:62111", artist: "Cocteau Twins", title: "Garlands", year: 1982, labels: ["4AD"],
  catalogNos: ["CAD 211"], format: "LP, Album", discs: 1, dateAdded: null, discogsReleaseId: 62111,
};

describe("createMb", () => {
  it("finds the MusicBrainz release linked to a Discogs release", async () => {
    const fetchFn = vi.fn(async (_url: string) => json(fixture("mb-url-lookup.json")));
    const mb = createMb(fetchFn, instant);
    expect(await mb.forDiscogs(62111)).toEqual({ releaseId: "fa26e26a-2aa4-4767-a019-e0163606b3e5" });
    expect(String(fetchFn.mock.calls[0]![0])).toContain("resource=https%3A%2F%2Fwww.discogs.com%2Frelease%2F62111");
  });
  it("returns null when MusicBrainz has no link", async () => {
    const mb = createMb(async () => json(fixture("mb-url-notfound.json"), 404), instant);
    expect(await mb.forDiscogs(96049)).toBeNull();
  });
  it("throws when MusicBrainz is busy, so the miss is not cached", async () => {
    const mb = createMb(async () => json('{"error":"busy"}', 503), instant);
    await expect(mb.forDiscogs(1)).rejects.toThrow();
  });
  it("retries when MusicBrainz is busy and then succeeds", async () => {
    const answers = [json('{"error":"busy"}', 503), json(fixture("mb-url-lookup.json"))];
    const fetchFn = vi.fn(async (_url: string) => answers.shift()!);
    const mb = createMb(fetchFn, instant);
    expect(await mb.forDiscogs(62111)).toEqual({ releaseId: "fa26e26a-2aa4-4767-a019-e0163606b3e5" });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
  it("gives up after three busy answers", async () => {
    const fetchFn = vi.fn(async (_url: string) => json('{"error":"busy"}', 503));
    await expect(createMb(fetchFn, instant).forDiscogs(1)).rejects.toThrow();
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });
  it("searches release groups as albums", async () => {
    const mb = createMb(async () => json(fixture("mb-rg-search.json")), instant);
    const [first] = await mb.searchReleaseGroups("heaven or las vegas");
    expect(first!.id).toBe("mb-rg:2f3a83f1-e747-43f0-9a87-f89324b1bf23");
    expect(first!.mbReleaseGroupId).toBe("2f3a83f1-e747-43f0-9a87-f89324b1bf23");
    expect(first!.title).toBe("Heaven or Las Vegas");
  });
});

describe("resolveCover", () => {
  const base = {
    probe: async () => true,
    itunes: async () => "https://itunes.example/600x600bb.jpg",
    now,
  };
  const mb = {
    forDiscogs: async () => ({ releaseId: "rel-1" }),
    searchReleaseGroups: async () => [],
  };

  it("uses the Cover Art Archive image of the linked release first", async () => {
    const c = await resolveCover(garlands, { ...base, mb });
    expect(c.url).toBe("https://coverartarchive.org/release/rel-1/front-500");
  });

  it("falls back to iTunes when the archive has no image", async () => {
    const c = await resolveCover(garlands, { ...base, mb, probe: async () => false });
    expect(c.url).toBe("https://itunes.example/600x600bb.jpg");
  });

  it("searches MusicBrainz by name when the Discogs link is missing", async () => {
    const search = vi.fn(async () => [{ ...garlands, id: "mb-rg:rg-9", mbReleaseGroupId: "rg-9" }]);
    const c = await resolveCover(garlands, {
      ...base, mb: { forDiscogs: async () => null, searchReleaseGroups: search },
    });
    expect(c.url).toBe("https://coverartarchive.org/release-group/rg-9/front-500");
  });

  it("remembers a miss with the label colour", async () => {
    const c = await resolveCover(garlands, { ...base, mb, probe: async () => false, itunes: async () => null });
    expect(c).toEqual({ url: null, ...colorFromString("4AD"), resolvedAt: now().toISOString() });
  });

  it("does not look again for 7 days after a miss", async () => {
    const cached: CoverInfo = { url: null, ...colorFromString("4AD"), resolvedAt: "2026-11-15T12:00:00Z" };
    const forDiscogs = vi.fn(async () => ({ releaseId: "rel-1" }));
    const c = await resolveCover(garlands, { ...base, mb: { ...mb, forDiscogs } }, cached);
    expect(c).toBe(cached);
    expect(forDiscogs).not.toHaveBeenCalled();
  });

  it("looks again after 7 days", async () => {
    const cached: CoverInfo = { url: null, ...colorFromString("4AD"), resolvedAt: "2026-11-01T12:00:00Z" };
    const c = await resolveCover(garlands, { ...base, mb }, cached);
    expect(c.url).toContain("coverartarchive");
  });
});
