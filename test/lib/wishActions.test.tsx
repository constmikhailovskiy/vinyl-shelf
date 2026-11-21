// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { clear } from "idb-keyval";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Album } from "../../shared/types";

const searchAlbums = vi.hoisted(() => vi.fn(async (_q: string): Promise<Album[]> => []));
vi.mock("../../src/lib/api", () => ({ searchAlbums }));

import { useWishActions } from "../../src/lib/useWishActions";
import { loadWishlist } from "../../src/lib/wishlist";
import { saveShelf } from "../../src/lib/store";

const dz = (n: number, artist: string, title: string): Album => ({
  id: `deezer:${n}`, artist, title, year: 1992, labels: [], catalogNos: [], format: "Album", discs: 1, dateAdded: null, deezerAlbumId: n,
});
const owned: Album = { ...dz(1, "Cocteau Twins", "Heaven Or Las Vegas"), id: "discogs:1" };

beforeEach(async () => { await clear(); searchAlbums.mockReset(); searchAlbums.mockResolvedValue([]); });

describe("useWishActions", () => {
  it("is off while the shelf is empty", async () => {
    const { result } = renderHook(() => useWishActions());
    await new Promise((r) => setTimeout(r, 20));
    expect(result.current.enabled).toBe(false);
  });

  it("looks a suggestion up on tap and saves the Deezer match", async () => {
    await saveShelf([owned]);
    searchAlbums.mockResolvedValue([dz(7, "Lush", "Spooky (Remastered)"), dz(8, "Lush", "Spooky")]);
    const { result } = renderHook(() => useWishActions());
    await waitFor(() => expect(result.current.enabled).toBe(true));
    expect(searchAlbums).not.toHaveBeenCalled();
    expect(await result.current.addRec({ artist: "Lush", title: "Spooky", why: "w" })).toBe("added");
    expect(searchAlbums).toHaveBeenCalledWith("Lush Spooky");
    expect((await loadWishlist()).map((w) => w.id)).toEqual(["deezer:8"]);
    await waitFor(() => expect(result.current.has({ artist: "lush", title: "spooky" })).toBe(true));
  });

  it("reports no match and saves nothing when Deezer has no such album", async () => {
    await saveShelf([owned]);
    searchAlbums.mockResolvedValue([dz(9, "Someone Else", "Spooky")]);
    const { result } = renderHook(() => useWishActions());
    await waitFor(() => expect(result.current.enabled).toBe(true));
    expect(await result.current.addRec({ artist: "Lush", title: "Spooky", why: "w" })).toBe("nomatch");
    expect(await loadWishlist()).toEqual([]);
  });

  it("adds a search result straight away", async () => {
    await saveShelf([owned]);
    const { result } = renderHook(() => useWishActions());
    await waitFor(() => expect(result.current.enabled).toBe(true));
    await result.current.addAlbum(dz(2, "Slowdive", "Souvlaki"));
    await waitFor(() => expect(result.current.has({ artist: "Slowdive", title: "Souvlaki" })).toBe(true));
  });

  it("turns on as soon as the first record lands on the shelf, without a reload", async () => {
    const { result } = renderHook(() => useWishActions());
    await new Promise((r) => setTimeout(r, 20));
    expect(result.current.enabled).toBe(false);
    await saveShelf([{ id: "deezer:1", artist: "A", title: "B", year: null, labels: [], catalogNos: [], format: "Album", discs: 1, dateAdded: null }]);
    await waitFor(() => expect(result.current.enabled).toBe(true));
  });
});
