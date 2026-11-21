import { describe, expect, it } from "vitest";
import { newOwnerKey, newShareId, parseShareInput, sameHash, sha256Hex, SHARE_ID, toPublic } from "../../worker/shares";
import type { SharedAlbum } from "../../shared/types";

const album: SharedAlbum = {
  id: "discogs:138667", artist: "Cocteau Twins", title: "Heaven Or Las Vegas", year: 1990, labels: ["4AD", "Rough Trade"],
  catalogNos: ["RTD 120.1187.1"], format: "LP, Album, Pau", discs: 1, dateAdded: "2024-10-15T10:15:40", discogsReleaseId: 138667,
};
const stored = { v: 1 as const, name: "Olena", albums: [album], createdAt: "2026-11-20T00:00:00Z", updatedAt: "2026-11-20T00:00:00Z" };

describe("share model", () => {
  it("makes 10-character ids and 43-character base64url owner keys, all different", () => {
    const ids = new Set(Array.from({ length: 200 }, newShareId));
    expect(ids.size).toBe(200);
    for (const id of ids) expect(id).toMatch(SHARE_ID);
    expect(newOwnerKey()).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newOwnerKey()).not.toBe(newOwnerKey());
  });

  it("hashes and compares owner keys", async () => {
    const h = await sha256Hex("k");
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(sameHash(h, await sha256Hex("k"))).toBe(true);
    expect(sameHash(h, await sha256Hex("x"))).toBe(false);
    expect(sameHash(h, h.slice(1))).toBe(false);
  });

  it("accepts a valid shelf, trims the name and drops unknown fields", () => {
    const out = parseShareInput({ name: "  Olena  ", albums: [{ ...album, secret: 1 }] })!;
    expect(out.name).toBe("Olena");
    expect(out.albums[0]).toEqual(album);
    expect(out.albums[0]).not.toHaveProperty("secret");
  });

  it("accepts an empty shelf", () => expect(parseShareInput({ name: "x", albums: [] })).not.toBeNull());

  it("leaves a missing wishlist undefined (an update then keeps the stored one) and keeps a given one", () => {
    expect(parseShareInput({ name: "x", albums: [] })!.wishlist).toBeUndefined();
    expect(parseShareInput({ name: "x", albums: [], wishlist: [album] })!.wishlist).toEqual([album]);
  });

  it.each([
    ["a blank name", { name: "   ", albums: [] }],
    ["a 61-character name", { name: "n".repeat(61), albums: [] }],
    ["no albums field", { name: "x" }],
    ["5,001 albums", { name: "x", albums: Array.from({ length: 5001 }, (_, i) => ({ ...album, id: `discogs:${i}` })) }],
    ["a bad id", { name: "x", albums: [{ ...album, id: "spotify:1" }] }],
    ["duplicate ids", { name: "x", albums: [album, album] }],
    ["a 301-character title", { name: "x", albums: [{ ...album, title: "t".repeat(301) }] }],
    ["11 labels", { name: "x", albums: [{ ...album, labels: Array(11).fill("4AD") }] }],
    ["a 101-character label", { name: "x", albums: [{ ...album, labels: ["l".repeat(101)] }] }],
    ["201 discs", { name: "x", albums: [{ ...album, discs: 201 }] }],
    ["not an object", "nope"],
    ["501 wishlist records", { name: "x", albums: [], wishlist: Array.from({ length: 501 }, (_, i) => ({ ...album, id: `deezer:${i}` })) }],
    ["duplicate wishlist ids", { name: "x", albums: [], wishlist: [album, album] }],
  ])("rejects %s", (_, body) => expect(parseShareInput(body)).toBeNull());

  it("never exposes keyHash", () => {
    const pub = toPublic({ ...stored, keyHash: "h" });
    expect(pub).not.toHaveProperty("keyHash");
    expect(pub).not.toHaveProperty("v");
    expect(pub).toEqual({ name: "Olena", albums: [album], wishlist: [], createdAt: stored.createdAt, updatedAt: stored.updatedAt });
  });
});
