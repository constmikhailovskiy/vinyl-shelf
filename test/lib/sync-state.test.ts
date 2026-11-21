// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { clear } from "idb-keyval";
import { beforeEach, describe, expect, it } from "vitest";
import { clearSync, loadSync, localStore, onLocalEdit, saveBackup, saveSync } from "../../src/lib/sync/state";
import { loadShelf, onShelfChange, saveShelf } from "../../src/lib/store";
import { addWish, loadWishlist, onWishlistChange } from "../../src/lib/wishlist";
import type { Album } from "../../shared/types";

const al = (id: string, title: string): Album =>
  ({ id, artist: "A", title, year: null, labels: [], catalogNos: [], format: "LP", discs: 1, dateAdded: null });

beforeEach(() => clear());

describe("sync state", () => {
  it("keeps and forgets the link (key, rev, base)", async () => {
    expect(await loadSync()).toBeNull();
    const s = { key: "k", rev: 2, base: { shelf: [], wishlist: [] }, linkedAt: "x", lastSyncAt: null, lastError: null };
    await saveSync(s);
    expect(await loadSync()).toEqual(s);
    await saveBackup({ shelf: [al("discogs:1", "One")], wishlist: [] });
    await clearSync();
    expect(await loadSync()).toBeNull();
  });
});

describe("localStore.writeIf", () => {
  it("writes the shelf and the wishlist together when nothing changed since the read", async () => {
    await saveShelf([al("discogs:1", "One")]);
    const read = await localStore.read();
    const next = { shelf: [...read.shelf, al("discogs:2", "Two")], wishlist: [{ ...al("deezer:3", "Three"), wishedAt: "2026-01-01" }] };
    expect(await localStore.writeIf(read, next)).toBe(true);
    expect((await loadShelf()).map((a) => a.title)).toEqual(["One", "Two"]);
    expect((await loadWishlist()).map((w) => w.title)).toEqual(["Three"]);
  });

  it("refuses when a record was added after the read, and leaves it there", async () => {
    await saveShelf([al("discogs:1", "One")]);
    const read = await localStore.read();
    await addWish(al("deezer:9", "Added meanwhile"));
    expect(await localStore.writeIf(read, { shelf: [], wishlist: [] })).toBe(false);
    expect((await loadWishlist()).map((w) => w.title)).toEqual(["Added meanwhile"]);
    expect((await loadShelf()).map((a) => a.title)).toEqual(["One"]);
  });

  it("tells pages to reload, but doesn't look like a local edit (so it can't set off another sync)", async () => {
    let edits = 0, shelfReloads = 0, wishReloads = 0;
    const off = [onLocalEdit(() => edits++), onShelfChange(() => shelfReloads++), onWishlistChange(() => wishReloads++)];
    const read = await localStore.read();
    await localStore.writeIf(read, { shelf: [al("discogs:1", "One")], wishlist: [] });
    off.forEach((f) => f());
    expect(edits).toBe(0);
    expect(shelfReloads).toBe(1);
    expect(wishReloads).toBe(1);
  });

  it("counts a person's own saves as local edits", async () => {
    let edits = 0;
    const off = onLocalEdit(() => edits++);
    await saveShelf([al("discogs:1", "One")]);
    await addWish(al("deezer:2", "Two"));
    off();
    expect(edits).toBe(2);
  });
});
