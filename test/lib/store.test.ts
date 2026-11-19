import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { clear } from "idb-keyval";
import { getCover, loadShelf, mergeAlbums, removeAlbum, saveShelf, setCover } from "../../src/lib/store";
import type { Album } from "../../shared/types";

const album = (id: string, title = id): Album => ({
  id, artist: "A", title, year: null, labels: [], catalogNos: [], format: "LP", discs: 1, dateAdded: null,
});

beforeEach(() => clear());

describe("mergeAlbums", () => {
  it("lets the import win on the same id, keeps search-added albums and appends new ones", () => {
    const a1 = album("discogs:1", "old");
    const s1 = album("mb-rg:x");
    const a1v2 = album("discogs:1", "new");
    const a2 = album("discogs:2");
    expect(mergeAlbums([a1, s1], [a1v2, a2])).toEqual([a1v2, s1, a2]);
  });
});

describe("shelf storage", () => {
  it("round-trips the shelf", async () => {
    await saveShelf([album("discogs:1")]);
    expect(await loadShelf()).toEqual([album("discogs:1")]);
  });
  it("starts empty", async () => {
    expect(await loadShelf()).toEqual([]);
  });
  it("removes one album", async () => {
    await saveShelf([album("discogs:1"), album("discogs:2")]);
    expect(await removeAlbum("discogs:1")).toEqual([album("discogs:2")]);
    expect(await loadShelf()).toEqual([album("discogs:2")]);
  });
  it("stores covers per album", async () => {
    expect(await getCover("discogs:1")).toBeUndefined();
    const c = { url: null, color: "#000000", ink: "#F4F3EF" as const, resolvedAt: "2026-11-19T00:00:00Z" };
    await setCover("discogs:1", c);
    expect(await getCover("discogs:1")).toEqual(c);
  });
});

describe("mergeAlbums with duplicate rows", () => {
  it("keeps one album per id from a single import", () => {
    const a = album("discogs:1", "first copy");
    const b = album("discogs:1", "second copy");
    expect(mergeAlbums([], [a, b])).toEqual([b]);
  });
});
