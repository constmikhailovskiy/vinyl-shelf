// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { clear } from "idb-keyval";
import { beforeEach, describe, expect, it } from "vitest";
import { localStore } from "../../src/lib/sync/state";
import { addToShelf, loadShelf, removeAlbum, saveShelf } from "../../src/lib/store";
import { addWish, loadWishlist, removeWish, takeWish } from "../../src/lib/wishlist";
import type { Album } from "../../shared/types";

const al = (id: string, title: string): Album =>
  ({ id, artist: "A", title, year: null, labels: [], catalogNos: [], format: "LP", discs: 1, dateAdded: null });

beforeEach(() => clear());

// A sync writing at the same moment as the person: neither may lose the other's record (a lost record would be read
// as a removal by the next sync, and removed on every device).
describe("the person's writes and a sync's write landing together", () => {
  it("Add to shelf never drops a record the sync just brought", async () => {
    await saveShelf([al("discogs:1", "One")]);
    const read = await localStore.read();
    const fromOtherDevice = { ...read, shelf: [...read.shelf, al("discogs:2", "From the other device")] };
    const [, wrote] = await Promise.all([addToShelf(al("deezer:3", "Added here")), localStore.writeIf(read, fromOtherDevice)]);
    const titles = (await loadShelf()).map((a) => a.title);
    expect(titles).toContain("Added here");
    if (wrote) expect(titles).toContain("From the other device");
  });

  it("removing a record never drops a record the sync just brought", async () => {
    await saveShelf([al("discogs:1", "One"), al("discogs:4", "Four")]);
    const read = await localStore.read();
    const fromOtherDevice = { ...read, shelf: [...read.shelf, al("discogs:2", "From the other device")] };
    const [, wrote] = await Promise.all([removeAlbum("discogs:4"), localStore.writeIf(read, fromOtherDevice)]);
    const titles = (await loadShelf()).map((a) => a.title);
    expect(titles).not.toContain("Four");
    if (wrote) expect(titles).toContain("From the other device");
  });

  it("wishing never drops a wish the sync just brought", async () => {
    const read = await localStore.read();
    const fromOtherDevice = { ...read, wishlist: [{ ...al("deezer:8", "Their wish"), wishedAt: "2026-01-01" }] };
    const [, wrote] = await Promise.all([addWish(al("deezer:9", "My wish")), localStore.writeIf(read, fromOtherDevice)]);
    const titles = (await loadWishlist()).map((w) => w.title);
    expect(titles).toContain("My wish");
    if (wrote) expect(titles).toContain("Their wish");
  });

  it("removing a wish and 'Got it' never drop a record the sync just brought", async () => {
    await addWish(al("deezer:9", "Wished"));
    await addWish(al("deezer:7", "Other"));
    let read = await localStore.read();
    let theirs = { ...read, shelf: [al("discogs:2", "From the other device")] };
    let [, wrote] = await Promise.all([removeWish("deezer:7"), localStore.writeIf(read, theirs)]);
    if (wrote) expect((await loadShelf()).map((a) => a.title)).toContain("From the other device");
    read = await localStore.read();
    theirs = { ...read, shelf: [...read.shelf, al("discogs:5", "Another from there")] };
    [, wrote] = await Promise.all([takeWish("deezer:9"), localStore.writeIf(read, theirs)]);
    const titles = (await loadShelf()).map((a) => a.title);
    expect(titles).toContain("Wished");
    if (wrote) expect(titles).toContain("Another from there");
  });
});
