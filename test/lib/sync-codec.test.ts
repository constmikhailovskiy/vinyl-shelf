import { afterEach, describe, expect, it, vi } from "vitest";
import { decodeDoc, encodeDoc, SyncFormatError } from "../../src/lib/sync/codec";
import { syncApi, SyncOffline, SyncRejected } from "../../src/lib/sync/api";
import type { Album } from "../../shared/types";

const al = (i: number): Album => ({ id: `discogs:${i}`, artist: `Artist ${i}`, title: `Title ${i}`, year: 1990, labels: ["4AD"],
  catalogNos: [`CAT ${i}`], format: "LP, Album", discs: 1, dateAdded: "2026-01-01T00:00:00Z", discogsReleaseId: i });

afterEach(() => vi.unstubAllGlobals());

describe("document codec", () => {
  it("round-trips a 2,000-record shelf through gzip and base64, and shrinks it", async () => {
    const doc = { shelf: Array.from({ length: 2000 }, (_, i) => al(i)), wishlist: [] };
    const text = await encodeDoc(doc);
    expect(text).toMatch(/^[A-Za-z0-9+/]+=*$/);
    expect(text.length).toBeLessThan(JSON.stringify(doc).length / 3);
    expect(await decodeDoc(text)).toEqual(doc);
  });

  it("refuses garbage and documents of the wrong shape", async () => {
    await expect(decodeDoc("bm90IGd6aXA=")).rejects.toBeInstanceOf(SyncFormatError);
    const wrong = await encodeDoc({ shelf: [{ nope: 1 }], wishlist: [] } as never);
    await expect(decodeDoc(wrong)).rejects.toBeInstanceOf(SyncFormatError);
  });
});

describe("records that wouldn't fit the synced copy's rules", () => {
  it("are trimmed when encoded, so one long title can't block sync on every device", async () => {
    const long = { ...al(1), title: "T".repeat(500), artist: "A".repeat(400) };
    const back = await decodeDoc(await encodeDoc({ shelf: [long], wishlist: [] }));
    expect(back.shelf[0]!.title).toHaveLength(300);
    expect(back.shelf[0]!.artist).toHaveLength(300);
  });
});

describe("sync API client", () => {
  const KEY = "K".repeat(43);
  function stub(res: () => Response) {
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => { calls.push({ url: String(url), init }); return res(); }));
    return calls;
  }

  it("sends the key only in the Authorization header, never in the address", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
      calls.push({ url: String(url), init });
      return init.method === "PUT" ? new Response(JSON.stringify({ rev: 5 })) : new Response("abc", { headers: { "x-sync-rev": "4" } });
    }));
    expect(await syncApi.get(KEY)).toEqual({ rev: 4, body: "abc" });
    await syncApi.put(KEY, 4, "abc");
    await syncApi.code(KEY).catch(() => {});
    for (const c of calls) {
      expect(c.url).not.toContain(KEY);
      expect(new Headers(c.init.headers).get("authorization")).toBe(`Bearer ${KEY}`);
    }
  });

  it("reads 404 as no copy, 409 as a conflict with the current rev, and a network failure as offline", async () => {
    stub(() => new Response(JSON.stringify({ error: "none" }), { status: 404 }));
    expect(await syncApi.get(KEY)).toBeNull();
    // A 404 that isn't the sync route saying "no copy" (a deploy without it, say) must not unlink every device.
    stub(() => new Response("Not Found", { status: 404 }));
    await expect(syncApi.get(KEY)).rejects.toBeInstanceOf(SyncOffline);
    stub(() => new Response(JSON.stringify({ rev: 7 }), { status: 409 }));
    expect(await syncApi.put(KEY, 3, "x")).toEqual({ ok: false, rev: 7 });
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    await expect(syncApi.get(KEY)).rejects.toBeInstanceOf(SyncOffline);
    // Refusals that retrying can't fix (too big, bad key) are not "offline".
    stub(() => new Response(JSON.stringify({ error: "too big" }), { status: 413 }));
    await expect(syncApi.put(KEY, 1, "x")).rejects.toBeInstanceOf(SyncRejected);
  });

  it("normalises a typed code before sending it", async () => {
    const calls = stub(() => new Response(JSON.stringify({ key: KEY })));
    expect(await syncApi.join(" k7q-4mzp ")).toBe(KEY);
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ code: "K7Q4MZP" });
  });
});
