import "fake-indexeddb/auto";
import { clear } from "idb-keyval";
import { beforeEach, describe, expect, it } from "vitest";
import { addWish, isWished, loadWishlist, removeWish, takeWish } from "../../src/lib/wishlist";
import { loadShelf, mergeAlbums, saveShelf } from "../../src/lib/store";
import type { Album } from "../../shared/types";

const dz = (n: number, artist: string, title: string): Album => ({
  id: `deezer:${n}`, artist, title, year: 1990, labels: [], catalogNos: [], format: "Album", discs: 1, dateAdded: null, deezerAlbumId: n,
});
const owned: Album = { ...dz(1, "Cocteau Twins", "Heaven Or Las Vegas"), id: "discogs:138667", discogsReleaseId: 138667 };

beforeEach(() => clear());

describe("wishlist", () => {
  it("adds a wish, and refuses one already on the shelf or already wished (by artist and title)", async () => {
    await saveShelf([owned]);
    expect(await addWish(dz(2, "Lush", "Spooky"))).toBe("added");
    expect(await addWish(dz(3, "LUSH", "spooky"))).toBe("wished");
    expect(await addWish(dz(4, "Cocteau Twins", "Heaven or Las Vegas"))).toBe("owned");
    expect((await loadWishlist()).map((w) => w.title)).toEqual(["Spooky"]);
  });

  it("caps the wishlist at 500", async () => {
    for (let i = 0; i < 500; i++) await addWish(dz(1000 + i, "A", `T${i}`));
    expect(await addWish(dz(9999, "B", "One too many"))).toBe("full");
  }, 20_000);

  it("lists wishes newest first, each with wishedAt", async () => {
    await addWish(dz(2, "Lush", "Spooky"));
    await new Promise((r) => setTimeout(r, 5));
    await addWish(dz(3, "Slowdive", "Souvlaki"));
    const list = await loadWishlist();
    expect(list.map((w) => w.title)).toEqual(["Souvlaki", "Spooky"]);
    expect(list[0]!.wishedAt).toMatch(/^\d{4}-\d\d-\d\dT/);
    expect(isWished(list, { artist: "slowdive", title: "SOUVLAKI" })).toBe(true);
  });

  it("takeWish moves the record onto the shelf with today's date and off the wishlist", async () => {
    await addWish(dz(2, "Lush", "Spooky"));
    await takeWish("deezer:2");
    const shelf = await loadShelf();
    expect(shelf.map((a) => a.id)).toEqual(["deezer:2"]);
    expect(shelf[0]!.dateAdded).toMatch(/^\d{4}-\d\d-\d\dT/);
    expect(shelf[0]).not.toHaveProperty("wishedAt");
    expect(await loadWishlist()).toEqual([]);
  });

  it("removes a wish", async () => {
    await addWish(dz(2, "Lush", "Spooky"));
    await removeWish("deezer:2");
    expect(await loadWishlist()).toEqual([]);
  });

  it("a Discogs import of a wished record removes the wish", async () => {
    await addWish(dz(2, "Cocteau Twins", "Heaven Or Las Vegas"));
    await saveShelf(mergeAlbums(await loadShelf(), [owned]));
    expect(await loadWishlist()).toEqual([]);
  });
});
