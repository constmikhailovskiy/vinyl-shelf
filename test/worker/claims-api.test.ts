import { describe, expect, it, vi } from "vitest";
import { createApp } from "../../worker/index";
import type { SharedAlbum } from "../../shared/types";
import { fakeEnv } from "./fakes";

const rec = (n: number, title: string): SharedAlbum => ({
  id: `deezer:${n}`, artist: "Cocteau Twins", title, year: 1990, labels: [], catalogNos: [], format: "Album", discs: 1, dateAdded: null, deezerAlbumId: n,
});
const w1 = rec(101, "Treasure");
const w2 = rec(102, "Victorialand");
const day = () => new Date().toISOString().slice(0, 10);
const JSON_H = { "content-type": "application/json" };

async function setup(overrides = {}) {
  const env = fakeEnv(overrides);
  const app = createApp();
  const created = await app.request("/api/shares", { method: "POST", headers: JSON_H, body: JSON.stringify({ name: "Olena", albums: [], wishlist: [w1, w2] }) }, env);
  const { id, ownerKey } = (await created.json()) as { id: string; ownerKey: string };
  const req = (path: string, init: RequestInit = {}) => app.request(`/api/shares/${id}${path}`, init, env);
  return {
    env, id, ownerKey, req,
    claim: (albumPath: string, headers: Record<string, string> = JSON_H) => req(`/claims/${albumPath}`, { method: "POST", headers, body: "{}" }),
    unclaim: (albumPath: string, key?: string) => req(`/claims/${albumPath}`, { method: "DELETE", headers: key ? { authorization: `Bearer ${key}` } : {} }),
    claimed: async () => ((await (await req("/claims")).json()) as { claimed: Record<string, string> }).claimed,
    update: (wishlist: SharedAlbum[]) => req("", { method: "PUT", headers: { ...JSON_H, authorization: `Bearer ${ownerKey}` }, body: JSON.stringify({ name: "Olena", albums: [], wishlist }) }),
  };
}

describe("claims API", () => {
  it("claims a wishlist record once: 201 then 409", async () => {
    const s = await setup();
    const first = await s.claim("deezer-101");
    expect(first.status).toBe(201);
    expect(((await first.json()) as { claimKey: string }).claimKey).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect((await s.claim("deezer-101")).status).toBe(409);
  });

  it("lists live claims as id → 8-hex fingerprint of the key hash, never hashes or times", async () => {
    const s = await setup();
    await s.claim("deezer-101");
    const res = await s.req("/claims");
    const text = await res.text();
    const body = JSON.parse(text) as { claimed: Record<string, string> };
    expect(Object.keys(body.claimed)).toEqual(["deezer:101"]);
    expect(body.claimed["deezer:101"]).toMatch(/^[0-9a-f]{8}$/);
    expect(text).not.toMatch(/keyHash|"at"|20\d\d-/);
  });

  it("undoes with the right key (204) and refuses a wrong or missing one (403)", async () => {
    const s = await setup();
    const { claimKey } = (await (await s.claim("deezer-101")).json()) as { claimKey: string };
    expect((await s.unclaim("deezer-101", "wrong")).status).toBe(403);
    expect((await s.unclaim("deezer-101")).status).toBe(403);
    expect((await s.unclaim("deezer-101", claimKey)).status).toBe(204);
    expect(await s.claimed()).toEqual({});
  });

  it("answers 404 for an unknown share, a record not on its wishlist, or a bad album path", async () => {
    const s = await setup();
    const app = createApp();
    expect((await app.request("/api/shares/Nope000000/claims", {}, s.env)).status).toBe(404);
    expect((await app.request("/api/shares/Nope000000/claims/deezer-101", { method: "POST", headers: JSON_H, body: "{}" }, s.env)).status).toBe(404);
    expect((await s.claim("deezer-999")).status).toBe(404);
    expect((await s.claim("spotify-1")).status).toBe(404);
    expect((await s.unclaim("deezer-102", "k")).status).toBe(404);
  });

  it("treats a claim older than 60 days as gone", async () => {
    const s = await setup();
    const old = new Date(Date.now() - 61 * 86400e3).toISOString();
    await s.env.KV.put(`claims:${s.id}:deezer:101`, "", { metadata: { at: old, keyHash: "a".repeat(64) } });
    expect(await s.claimed()).toEqual({});
    expect((await s.claim("deezer-101")).status).toBe(201);
  });

  it("refuses a claim that isn't JSON with 415", async () => {
    const s = await setup();
    expect((await s.claim("deezer-101", { "content-type": "text/plain" })).status).toBe(415);
    expect(await s.claimed()).toEqual({});
  });

  it("counts claims toward the daily cap but never refuses Undo", async () => {
    const s = await setup();
    const { claimKey } = (await (await s.claim("deezer-101")).json()) as { claimKey: string };
    await s.env.KV.put(`share-writes:${day()}`, "100");
    expect((await s.claim("deezer-102")).status).toBe(429);
    expect((await s.unclaim("deezer-101", claimKey)).status).toBe(204);
  });

  it("applies the share limiter to claim writes", async () => {
    const limiter = { limit: vi.fn(async () => ({ success: true })) };
    const s = await setup({ SHARE_LIMITER: limiter });
    limiter.limit.mockResolvedValue({ success: false });
    expect((await s.claim("deezer-101")).status).toBe(429);
  });

  it("prunes the claim of a record the owner's update removed from the wishlist", async () => {
    const s = await setup();
    await s.claim("deezer-101");
    await s.claim("deezer-102");
    expect((await s.update([w2])).status).toBe(200);
    expect(Object.keys(await s.claimed())).toEqual(["deezer:102"]);
  });

  it("an update without a wishlist (a tab from before wishlists) keeps the wishlist and its claims", async () => {
    const s = await setup();
    await s.claim("deezer-101");
    const res = await s.req("", { method: "PUT", headers: { ...JSON_H, authorization: `Bearer ${s.ownerKey}` }, body: JSON.stringify({ name: "Olena", albums: [] }) });
    expect(res.status).toBe(200);
    const share = (await (await s.req("")).json()) as { wishlist: { id: string }[] };
    expect(share.wishlist.map((w) => w.id)).toEqual(["deezer:101", "deezer:102"]);
    expect(Object.keys(await s.claimed())).toEqual(["deezer:101"]);
  });

  it("deletes the claims when sharing stops", async () => {
    const s = await setup();
    await s.claim("deezer-101");
    expect((await s.req("", { method: "DELETE", headers: { authorization: `Bearer ${s.ownerKey}` } })).status).toBe(204);
    expect([...s.env.KV.data.keys()].filter((k) => k.startsWith(`claims:${s.id}`))).toEqual([]);
  });

  it("stores each claim under its own key, so a claim never rewrites another friend's", async () => {
    const s = await setup();
    await s.claim("deezer-101");
    const puts: string[] = [];
    const put = s.env.KV.put.bind(s.env.KV);
    s.env.KV.put = async (k: string, v: string, o?: { expirationTtl?: number; metadata?: unknown }) => { puts.push(k); return put(k, v, o); };
    await s.claim("deezer-102");
    expect(puts.filter((k) => k.startsWith("claims:"))).toEqual([`claims:${s.id}:deezer:102`]);
    expect(Object.keys(await s.claimed()).sort()).toEqual(["deezer:101", "deezer:102"]);
  });

  it("an owner's update deletes only the claims of records it removed", async () => {
    const s = await setup();
    await s.claim("deezer-101");
    await s.claim("deezer-102");
    const touched: string[] = [];
    const del = s.env.KV.delete.bind(s.env.KV);
    const put = s.env.KV.put.bind(s.env.KV);
    s.env.KV.delete = async (k: string) => { touched.push(`del ${k}`); return del(k); };
    s.env.KV.put = async (k: string, v: string, o?: { expirationTtl?: number; metadata?: unknown }) => { if (k.startsWith("claims:")) touched.push(`put ${k}`); return put(k, v, o); };
    await s.update([w2]);
    expect(touched).toEqual([`del claims:${s.id}:deezer:101`]);
  });

  it("a claim expires on its own after 60 days (KV TTL)", async () => {
    const s = await setup();
    await s.claim("deezer-101");
    expect(s.env.KV.ttls.get(`claims:${s.id}:deezer:101`)).toBe(60 * 86400);
  });

  it("sends noindex, and no-store on GET", async () => {
    const s = await setup();
    const res = await s.req("/claims");
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});
