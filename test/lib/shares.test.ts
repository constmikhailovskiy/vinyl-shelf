import "fake-indexeddb/auto";
import { clear } from "idb-keyval";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createShare, deleteShare, expiresOn, fetchShare, ShareError, toSharedAlbum, updateShare } from "../../src/lib/shares";
import { clearMyShare, loadLiked, loadMyShare, markGone, refreshLiked, removeLiked, saveLiked, saveMyShare } from "../../src/lib/sharedStore";
import { exportShelf, saveShelf } from "../../src/lib/store";
import type { Album, PublicShare } from "../../shared/types";

const album: Album = {
  id: "discogs:1", artist: "A", title: "T", year: 1990, labels: ["L"], catalogNos: ["C"], format: "LP", discs: 1,
  dateAdded: "2024-01-01T00:00:00", discogsReleaseId: 1,
};
const share = (name: string, updatedAt = "2026-11-20T00:00:00Z"): PublicShare =>
  ({ name, albums: [album], wishlist: [], createdAt: "2026-11-01T00:00:00Z", updatedAt });
const mine = { id: "AbCdEfGhIj", ownerKey: "k".repeat(43), name: "Me", createdAt: "2026-11-20T00:00:00Z", updatedAt: "2026-11-20T00:00:00Z" };

let calls: { url: string; init?: RequestInit }[] = [];
function stubFetch(res: () => Response) {
  calls = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => { calls.push({ url, init }); return res(); }));
}

beforeEach(() => clear());
afterEach(() => vi.unstubAllGlobals());

describe("share client", () => {
  it("creates a share with the shelf's albums", async () => {
    stubFetch(() => new Response(JSON.stringify({ id: "AbCdEfGhIj", ownerKey: "key" }), { status: 201 }));
    const wish = { ...album, id: "deezer:9", wishedAt: "2026-11-21T00:00:00Z" };
    expect(await createShare("Me", [album], [wish])).toEqual({ id: "AbCdEfGhIj", ownerKey: "key" });
    expect(calls[0]!.url).toBe("/api/shares");
    // The wishlist travels without the local wishedAt.
    expect(JSON.parse(String(calls[0]!.init!.body))).toEqual({ name: "Me", albums: [album], wishlist: [{ ...album, id: "deezer:9" }] });
  });

  it("sends the owner key only in the Authorization header", async () => {
    stubFetch(() => new Response(JSON.stringify({ updatedAt: "2026-11-21T00:00:00Z" })));
    await updateShare("AbCdEfGhIj", "secret-key", "Me", [album], []);
    expect(calls[0]!.url).toBe("/api/shares/AbCdEfGhIj");
    expect(calls[0]!.url).not.toContain("secret-key");
    expect(new Headers(calls[0]!.init!.headers).get("authorization")).toBe("Bearer secret-key");
    expect(String(calls[0]!.init!.body)).not.toContain("secret-key");
    stubFetch(() => new Response(null, { status: 204 }));
    await deleteShare("AbCdEfGhIj", "secret-key");
    expect(new Headers(calls[0]!.init!.headers).get("authorization")).toBe("Bearer secret-key");
  });

  it("throws ShareError with the status on failure", async () => {
    stubFetch(() => new Response("{}", { status: 403 }));
    await expect(updateShare("AbCdEfGhIj", "k", "Me", [], [])).rejects.toMatchObject({ status: 403 });
    await expect(updateShare("AbCdEfGhIj", "k", "Me", [], [])).rejects.toBeInstanceOf(ShareError);
  });

  it("fetchShare returns null on 404 and throws ShareError(500) on 500", async () => {
    stubFetch(() => new Response("{}", { status: 404 }));
    expect(await fetchShare("AbCdEfGhIj")).toBeNull();
    stubFetch(() => new Response("{}", { status: 500 }));
    await expect(fetchShare("AbCdEfGhIj")).rejects.toMatchObject({ status: 500 });
  });

  it("strips albums to the shared fields", () => {
    const extra = { ...album, secretNote: "x" } as Album;
    expect(toSharedAlbum(extra)).toEqual(album);
  });

  it("trims free-text Discogs fields to the server's limits, so one odd record can't block sharing", () => {
    const odd = {
      ...album, artist: "a".repeat(400), title: "t".repeat(400), format: "f".repeat(150), discs: 500,
      labels: Array.from({ length: 12 }, () => "l".repeat(120)), catalogNos: Array.from({ length: 12 }, () => "c".repeat(120)),
    };
    const out = toSharedAlbum(odd);
    expect(out.artist).toHaveLength(300);
    expect(out.title).toHaveLength(300);
    expect(out.format).toHaveLength(100);
    expect(out.discs).toBe(200);
    expect(out.labels).toHaveLength(10);
    expect(out.labels[0]).toHaveLength(100);
    expect(out.catalogNos).toHaveLength(10);
  });

  it("expires a year after the last update", () =>
    expect(expiresOn("2026-11-20T10:00:00Z").toISOString()).toBe("2027-11-20T10:00:00.000Z"));
});

describe("share storage", () => {
  it("keeps myShare until cleared", async () => {
    expect(await loadMyShare()).toBeNull();
    await saveMyShare(mine);
    expect(await loadMyShare()).toEqual(mine);
    await clearMyShare();
    expect(await loadMyShare()).toBeNull();
  });

  it("saves, refreshes, lists newest first, marks gone and removes liked shelves", async () => {
    await saveLiked("AAAAAAAAAA", share("First"));
    await new Promise((r) => setTimeout(r, 5));
    await saveLiked("BBBBBBBBBB", share("Second"));
    expect((await loadLiked()).map((l) => l.name)).toEqual(["Second", "First"]);
    const savedAt = (await loadLiked())[1]!.savedAt;
    await refreshLiked("AAAAAAAAAA", { ...share("First, renamed", "2026-11-22T00:00:00Z"), wishlist: [album] });
    const first = (await loadLiked()).find((l) => l.id === "AAAAAAAAAA")!;
    expect(first).toMatchObject({ name: "First, renamed", count: 1, updatedAt: "2026-11-22T00:00:00Z", savedAt, wishlist: [album] });
    await markGone("AAAAAAAAAA");
    expect((await loadLiked()).find((l) => l.id === "AAAAAAAAAA")!.gone).toBe(true);
    await removeLiked("AAAAAAAAAA");
    expect((await loadLiked()).map((l) => l.id)).toEqual(["BBBBBBBBBB"]);
  });

  it("refreshLiked ignores shelves that are not in the list", async () => {
    await refreshLiked("CCCCCCCCCC", share("Not saved"));
    expect(await loadLiked()).toEqual([]);
  });

  it("puts myShare in the backup", async () => {
    await saveShelf([album]);
    await saveMyShare(mine);
    expect(JSON.parse(await exportShelf())).toEqual({ shelf: [album], wishlist: [], myShare: mine });
  });
});
