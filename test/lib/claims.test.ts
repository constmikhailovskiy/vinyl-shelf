import "fake-indexeddb/auto";
import { clear } from "idb-keyval";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { claim, dropMyClaim, fetchClaims, loadMyClaims, mine, unclaim } from "../../src/lib/claims";
import { sha256Hex } from "../../shared/hash";

let calls: { url: string; init?: RequestInit }[] = [];
const stub = (res: () => Response) => {
  calls = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => { calls.push({ url, init }); return res(); }));
};

beforeEach(() => clear());
afterEach(() => vi.unstubAllGlobals());

describe("claims client", () => {
  it("claims with a JSON body, keeps the key, and recognises its own claim by fingerprint", async () => {
    stub(() => new Response(JSON.stringify({ claimKey: "k".repeat(43) }), { status: 201 }));
    await claim("AbCdEfGhIj", "deezer:101");
    expect(calls[0]!.url).toBe("/api/shares/AbCdEfGhIj/claims/deezer-101");
    expect(new Headers(calls[0]!.init!.headers).get("content-type")).toBe("application/json");
    const [entry] = await loadMyClaims("AbCdEfGhIj");
    expect(entry).toMatchObject({ albumId: "deezer:101", claimKey: "k".repeat(43) });
    const fp = (await sha256Hex("k".repeat(43))).slice(0, 8);
    expect(await mine(entry!, { "deezer:101": fp })).toBe(true);
  });

  it("a stored claim the server no longer lists with our fingerprint is not ours", async () => {
    stub(() => new Response(JSON.stringify({ claimKey: "k".repeat(43) }), { status: 201 }));
    await claim("AbCdEfGhIj", "deezer:101");
    const [entry] = await loadMyClaims("AbCdEfGhIj");
    expect(await mine(entry!, {})).toBe(false);
    expect(await mine(entry!, { "deezer:101": "00000000" })).toBe(false);
  });

  it("a claim older than 60 days is not ours any more", async () => {
    const old = { shareId: "AbCdEfGhIj", albumId: "deezer:101", claimKey: "k", at: new Date(Date.now() - 61 * 86400e3).toISOString() };
    expect(await mine(old, { "deezer:101": (await sha256Hex("k")).slice(0, 8) })).toBe(false);
  });

  it("throws ShareError 409 when the record is already taken", async () => {
    stub(() => new Response("{}", { status: 409 }));
    await expect(claim("AbCdEfGhIj", "deezer:101")).rejects.toMatchObject({ status: 409 });
    expect(await loadMyClaims("AbCdEfGhIj")).toEqual([]);
  });

  it("undoes with the key in the Authorization header and forgets it", async () => {
    stub(() => new Response(JSON.stringify({ claimKey: "secret" }), { status: 201 }));
    await claim("AbCdEfGhIj", "deezer:101");
    stub(() => new Response(null, { status: 204 }));
    await unclaim("AbCdEfGhIj", "deezer:101");
    expect(new Headers(calls[0]!.init!.headers).get("authorization")).toBe("Bearer secret");
    expect(calls[0]!.url).not.toContain("secret");
    expect(await loadMyClaims("AbCdEfGhIj")).toEqual([]);
  });

  it("fetchClaims returns the claimed map and throws on failure", async () => {
    stub(() => new Response(JSON.stringify({ claimed: { "deezer:101": "abcd1234" } })));
    expect(await fetchClaims("AbCdEfGhIj")).toEqual({ "deezer:101": "abcd1234" });
    stub(() => new Response("{}", { status: 500 }));
    await expect(fetchClaims("AbCdEfGhIj")).rejects.toMatchObject({ status: 500 });
  });

  it("dropMyClaim forgets one claim", async () => {
    stub(() => new Response(JSON.stringify({ claimKey: "k" }), { status: 201 }));
    await claim("AbCdEfGhIj", "deezer:101");
    await dropMyClaim("AbCdEfGhIj", "deezer:101");
    expect(await loadMyClaims("AbCdEfGhIj")).toEqual([]);
  });
});
