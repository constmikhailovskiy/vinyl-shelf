import "fake-indexeddb/auto";
import { clear } from "idb-keyval";
import { beforeEach, describe, expect, it } from "vitest";
import { applyMeta, needsMeta, shownYear } from "../../src/lib/meta";
import { loadShelf, mergeAlbums, patchAlbum, saveShelf } from "../../src/lib/store";
import { addWish, loadWishlist, patchWish } from "../../src/lib/wishlist";
import { toSharedAlbum } from "../../src/lib/shares";
import { groupAlbums } from "../../src/lib/group";
import { parseShareInput } from "../../worker/shares";
import type { Album } from "../../shared/types";

const now = new Date("2026-11-21T10:00:00Z");
const album = (over: Partial<Album> = {}): Album => ({
  id: "discogs:1", artist: "Slowdive", title: "Souvlaki", year: 2008, labels: ["Cherry Red"], catalogNos: [], format: "LP",
  discs: 1, dateAdded: null, ...over,
});

beforeEach(() => clear());

describe("which year to show", () => {
  it("shows the original release year when known, the pressing year otherwise", () => {
    expect(shownYear(album({ originalYear: 1993 }))).toBe(1993);
    expect(shownYear(album())).toBe(2008);
    expect(shownYear(album({ year: null, originalYear: null }))).toBeNull();
  });

  it("sorts and groups by decade on the original year: a 2008 reissue of a 1993 album sits in the 1990s", () => {
    const groups = groupAlbums([album({ originalYear: 1993 })], "year");
    expect(groups.map((g) => g.name)).toEqual(["1990s"]);
  });
});

describe("needsMeta", () => {
  it("asks once; a miss is asked again after 30 days", () => {
    expect(needsMeta(album(), now)).toBe(true);
    expect(needsMeta(album({ originalYear: 1993, metaAt: "2026-01-01T00:00:00Z" }), now)).toBe(false);
    expect(needsMeta(album({ originalYear: null, metaAt: "2026-11-01T00:00:00Z" }), now)).toBe(false);
    expect(needsMeta(album({ originalYear: null, metaAt: "2026-10-01T00:00:00Z" }), now)).toBe(true);
  });
});

describe("applyMeta", () => {
  it("adds the original year and the time it looked, and fills a label only where there was none", () => {
    expect(applyMeta(album(), { originalYear: 1993, label: "Creation Records" }, now))
      .toEqual({ originalYear: 1993, metaAt: now.toISOString() });
    expect(applyMeta(album({ id: "deezer:224401", year: null, labels: [] }), { originalYear: 1993, label: "Creation Records" }, now))
      .toEqual({ originalYear: 1993, labels: ["Creation Records"], metaAt: now.toISOString() });
  });

  it("refuses an 'original' year after the pressing year: that match was the wrong album", () => {
    expect(applyMeta(album({ year: 1990 }), { originalYear: 2017, label: null }, now)).toEqual({ originalYear: null, metaAt: now.toISOString() });
  });
});

describe("storing the details", () => {
  it("patches one record against a fresh read, so a record added meanwhile isn't lost", async () => {
    const stale = [album()];
    await saveShelf(stale);
    await saveShelf([...stale, album({ id: "discogs:2", title: "Pygmalion" })]); // added while the lookup ran
    await patchAlbum("discogs:1", { originalYear: 1993, metaAt: now.toISOString() });
    const shelf = await loadShelf();
    expect(shelf.map((a) => a.title)).toEqual(["Souvlaki", "Pygmalion"]);
    expect(shelf[0]!.originalYear).toBe(1993);
  });

  it("patches a wish the same way", async () => {
    await saveShelf([album({ id: "discogs:9", title: "Pygmalion" })]);
    await addWish(album({ id: "deezer:224401", year: null, labels: [] }));
    await patchWish("deezer:224401", { originalYear: 1993, labels: ["Creation Records"] });
    expect((await loadWishlist())[0]).toMatchObject({ originalYear: 1993, labels: ["Creation Records"] });
  });

  it("a details patch racing a 'Got it' can't bring the wish back", async () => {
    await saveShelf([album({ id: "discogs:9", title: "Pygmalion" })]);
    const wish = album({ id: "deezer:224401", year: null, labels: [] });
    await addWish(wish);
    // The lookup's write lands while the record moves to the shelf (which takes it off the wishlist).
    await Promise.all([
      patchWish("deezer:224401", { originalYear: 1993 }),
      saveShelf([album({ id: "discogs:9", title: "Pygmalion" }), { ...wish, id: "deezer:224401" }]),
    ]);
    expect(await loadWishlist()).toEqual([]);
  });

  it("a details patch racing an add can't drop the new record", async () => {
    await saveShelf([album()]);
    await Promise.all([
      patchAlbum("discogs:1", { originalYear: 1993 }),
      saveShelf([album(), album({ id: "discogs:2", title: "Pygmalion" })]),
    ]);
    expect((await loadShelf()).map((a) => a.title)).toEqual(["Souvlaki", "Pygmalion"]);
  });

  it("keeps the details when the Discogs collection is imported again", () => {
    const enriched = album({ originalYear: 1993, metaAt: now.toISOString() });
    expect(mergeAlbums([enriched], [album()])[0]).toMatchObject({ originalYear: 1993, metaAt: now.toISOString() });
  });

  it("shares the original year, and the server keeps it", () => {
    const shared = toSharedAlbum(album({ originalYear: 1993, metaAt: now.toISOString() }));
    expect(shared).toMatchObject({ originalYear: 1993 });
    expect(shared).not.toHaveProperty("metaAt");
    expect(parseShareInput({ name: "O", albums: [shared] })!.albums[0]).toMatchObject({ originalYear: 1993 });
  });
});
