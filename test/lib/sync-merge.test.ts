import { describe, expect, it } from "vitest";
import { merge3, sameDoc, type SyncDoc } from "../../src/lib/sync/merge";
import type { Album } from "../../shared/types";
import type { Wish } from "../../src/lib/wishlist";

const al = (id: string, artist: string, title: string, over: Partial<Album> = {}): Album =>
  ({ id, artist, title, year: 1990, labels: ["4AD"], catalogNos: [], format: "LP", discs: 1, dateAdded: "2026-01-01T00:00:00Z", ...over });
const wish = (id: string, artist: string, title: string, wishedAt = "2026-02-01T00:00:00Z"): Wish =>
  ({ ...al(id, artist, title, { dateAdded: null }), wishedAt });
const doc = (shelf: Album[] = [], wishlist: Wish[] = []): SyncDoc => ({ shelf, wishlist });
const titles = (d: SyncDoc) => ({ shelf: d.shelf.map((a) => a.title).sort(), wishlist: d.wishlist.map((w) => w.title).sort() });

const heaven = al("discogs:1", "Cocteau Twins", "Heaven Or Las Vegas");
const blue = al("discogs:2", "Joni Mitchell", "Blue");
const spooky = wish("deezer:3", "Lush", "Spooky");

describe("merge3", () => {
  it("first link (no base) is a union of both devices", () => {
    const m = merge3(null, doc([heaven]), doc([blue], [spooky]));
    expect(titles(m)).toEqual({ shelf: ["Blue", "Heaven Or Las Vegas"], wishlist: ["Spooky"] });
  });

  it("a removal on one device, with no change on the other, removes it", () => {
    const base = doc([heaven, blue]);
    expect(titles(merge3(base, doc([heaven]), base)).shelf).toEqual(["Heaven Or Las Vegas"]);
    expect(titles(merge3(base, base, doc([blue]))).shelf).toEqual(["Blue"]);
  });

  it("an edit the person made beats a removal on the other device", () => {
    const base = doc([heaven]);
    const edited = doc([{ ...heaven, year: 1991 }]);
    expect(merge3(base, doc([]), edited).shelf.map((a) => a.year)).toEqual([1991]);
  });

  it("a background lookup (original year, meta time, a filled-in label) never brings back a removed record", () => {
    const base = doc([{ ...heaven, labels: [] }]);
    const looked = doc([{ ...heaven, labels: ["4AD"], originalYear: 1990, metaAt: "2026-11-21T00:00:00Z" }]);
    expect(merge3(base, doc([]), looked).shelf).toEqual([]);
    expect(merge3(base, looked, doc([])).shelf).toEqual([]);
  });

  it("keeps two pressings of one album (two Discogs ids)", () => {
    const repress = al("discogs:9", "Cocteau Twins", "Heaven Or Las Vegas", { year: 2014 });
    expect(merge3(null, doc([heaven]), doc([repress])).shelf.map((a) => a.id).sort()).toEqual(["discogs:1", "discogs:9"]);
  });

  it("drops a search-added copy of an album that is on the shelf from Discogs", () => {
    const searched = al("deezer:77", "Cocteau Twins", "Heaven or Las Vegas");
    expect(merge3(null, doc([heaven]), doc([searched])).shelf.map((a) => a.id)).toEqual(["discogs:1"]);
  });

  it("'Got it' on one device ends on the shelf only, on every device", () => {
    const base = doc([], [spooky]);
    const gotIt = doc([{ ...spooky, dateAdded: "2026-11-21T00:00:00Z" }], []);
    const m = merge3(base, gotIt, base);
    expect(titles(m)).toEqual({ shelf: ["Spooky"], wishlist: [] });
    expect(titles(merge3(base, base, gotIt))).toEqual({ shelf: ["Spooky"], wishlist: [] });
  });

  it("wished on one device and shelved on the other ends on the shelf only", () => {
    const m = merge3(doc(), doc([], [spooky]), doc([al("discogs:5", "Lush", "Spooky")]));
    expect(titles(m)).toEqual({ shelf: ["Spooky"], wishlist: [] });
  });

  it("matches wishes by artist and title, whatever their ids", () => {
    const same = wish("discogs:44", "LUSH", "spooky");
    expect(merge3(null, doc([], [spooky]), doc([], [same])).wishlist).toHaveLength(1);
  });

  it("keeps the wishlist at 500, newest wishes first", () => {
    const many = Array.from({ length: 300 }, (_, i) => wish(`deezer:${i}`, "A", `T${i}`, `2026-01-${String((i % 28) + 1).padStart(2, "0")}T00:00:00Z`));
    const more = Array.from({ length: 300 }, (_, i) => wish(`deezer:${1000 + i}`, "B", `U${i}`, "2026-06-01T00:00:00Z"));
    const m = merge3(null, doc([], many), doc([], more));
    expect(m.wishlist).toHaveLength(500);
    expect(m.wishlist.filter((w) => w.artist === "B")).toHaveLength(300);
  });

  it("merging a result with itself changes nothing", () => {
    const m = merge3(null, doc([heaven, blue], [spooky]), doc([al("discogs:9", "X", "Y")]));
    expect(sameDoc(merge3(m, m, m), m)).toBe(true);
  });

  it("the first-link union has the same records whichever device joins", () => {
    const a = doc([heaven], [spooky]);
    const b = doc([blue, al("deezer:77", "Cocteau Twins", "Heaven or Las Vegas")]);
    expect(titles(merge3(null, a, b))).toEqual(titles(merge3(null, b, a)));
  });

  it("sameDoc ignores order", () => {
    expect(sameDoc(doc([heaven, blue], [spooky]), doc([blue, heaven], [spooky]))).toBe(true);
    expect(sameDoc(doc([heaven]), doc([blue]))).toBe(false);
  });
});
