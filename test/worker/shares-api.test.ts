import { describe, expect, it, vi } from "vitest";
import { createApp } from "../../worker/index";
import type { SharedAlbum } from "../../shared/types";
import { fakeEnv } from "./fakes";

const album: SharedAlbum = {
  id: "discogs:138667", artist: "Cocteau Twins", title: "Heaven Or Las Vegas", year: 1990, labels: ["4AD"],
  catalogNos: ["RTD 120.1187.1"], format: "LP, Album", discs: 1, dateAdded: "2024-10-15T10:15:40", discogsReleaseId: 138667,
};
const valid = { name: "Olena", albums: [album] };
const day = () => new Date().toISOString().slice(0, 10);

function setup(overrides = {}) {
  const env = fakeEnv(overrides);
  const app = createApp();
  const json = (body: unknown) => ({ "content-type": "application/json", body: typeof body === "string" ? body : JSON.stringify(body) });
  return {
    env,
    post: (body: unknown) => { const { body: b, ...h } = json(body); return app.request("/api/shares", { method: "POST", headers: h, body: b }, env); },
    get: (id: string) => app.request(`/api/shares/${id}`, {}, env),
    put: (id: string, key: string, body: unknown) => {
      const { body: b, ...h } = json(body);
      return app.request(`/api/shares/${id}`, { method: "PUT", headers: { ...h, authorization: `Bearer ${key}` }, body: b }, env);
    },
    del: (id: string, key?: string) =>
      app.request(`/api/shares/${id}`, { method: "DELETE", headers: key ? { authorization: `Bearer ${key}` } : {} }, env),
  };
}

describe("share API", () => {
  it("creates, reads, updates and deletes a share", async () => {
    const s = setup();
    const created = await s.post(valid);
    expect(created.status).toBe(201);
    const { id, ownerKey } = (await created.json()) as { id: string; ownerKey: string };
    const read = await s.get(id);
    expect(read.status).toBe(200);
    expect(await read.json()).toMatchObject({ name: "Olena", albums: [album] });
    expect((await s.put(id, ownerKey, { name: "Olena B", albums: [] })).status).toBe(200);
    expect(await (await s.get(id)).json()).toMatchObject({ name: "Olena B", albums: [] });
    expect((await s.del(id, ownerKey)).status).toBe(204);
    expect((await s.get(id)).status).toBe(404);
  });

  it("stores only the key's hash, with a one-year TTL renewed on update", async () => {
    const s = setup();
    const { id, ownerKey } = (await (await s.post(valid)).json()) as { id: string; ownerKey: string };
    expect(s.env.KV.data.get(`share:${id}`)).not.toContain(ownerKey);
    expect(s.env.KV.ttls.get(`share:${id}`)).toBe(365 * 86400);
    s.env.KV.ttls.set(`share:${id}`, 1);
    await s.put(id, ownerKey, valid);
    expect(s.env.KV.ttls.get(`share:${id}`)).toBe(365 * 86400);
  });

  it("never sends the owner key or its hash to viewers", async () => {
    const s = setup();
    const { id, ownerKey } = (await (await s.post(valid)).json()) as { id: string; ownerKey: string };
    const body = await (await s.get(id)).text();
    expect(body).not.toContain(ownerKey);
    expect(body).not.toContain("keyHash");
  });

  it("refuses a wrong or missing key with 403 and an unknown id with 404", async () => {
    const s = setup();
    const { id } = (await (await s.post(valid)).json()) as { id: string };
    expect((await s.put(id, "wrong", valid)).status).toBe(403);
    expect((await s.del(id, "wrong")).status).toBe(403);
    expect((await s.del(id)).status).toBe(403);
    expect((await s.get("AbCdEfGhIj")).status).toBe(404);
    expect((await s.put("AbCdEfGhIj", "k", valid)).status).toBe(404);
    expect((await s.del("AbCdEfGhIj", "k")).status).toBe(404);
  });

  it("answers 404 to a badly formed id without reading KV", async () => {
    const s = setup();
    const spy = vi.spyOn(s.env.KV, "get");
    expect((await s.get("short")).status).toBe(404);
    expect((await s.get("has-dash-01")).status).toBe(404);
    expect(spy).not.toHaveBeenCalled();
  });

  it("answers 400 to bad JSON, a blank name or a body over 1 MB", async () => {
    const s = setup();
    expect((await s.post("{not json")).status).toBe(400);
    expect((await s.post({ name: "   ", albums: [] })).status).toBe(400);
    expect((await s.post({ name: "x", albums: [], pad: "p".repeat(1_000_001) })).status).toBe(400);
  });

  it("accepts an empty shelf", async () => {
    const s = setup();
    expect((await s.post({ name: "Empty", albums: [] })).status).toBe(201);
  });

  it("refuses the 101st write of the day with 429 busy, but still deletes", async () => {
    const s = setup();
    const { id, ownerKey } = (await (await s.post(valid)).json()) as { id: string; ownerKey: string };
    expect(s.env.KV.data.get(`share-writes:${day()}`)).toBe("1");
    await s.env.KV.put(`share-writes:${day()}`, "100");
    const busy = await s.post(valid);
    expect(busy.status).toBe(429);
    expect(await busy.json()).toEqual({ error: "busy" });
    expect((await s.put(id, ownerKey, valid)).status).toBe(429);
    expect((await s.del(id, ownerKey)).status).toBe(204);
  });

  it("takes the daily cap from SHARE_WRITES_PER_DAY", async () => {
    const s = setup({ SHARE_WRITES_PER_DAY: "1" });
    expect((await s.post(valid)).status).toBe(201);
    expect((await s.post(valid)).status).toBe(429);
  });

  it("applies SHARE_LIMITER to writes only", async () => {
    const limiter = { limit: vi.fn(async () => ({ success: false })) };
    const s = setup({ SHARE_LIMITER: limiter });
    expect((await s.post(valid)).status).toBe(429);
    expect((await s.get("AbCdEfGhIj")).status).toBe(404);
    expect(limiter.limit).toHaveBeenCalledTimes(1);
  });

  it("sends no-store on GET and noindex on every share answer", async () => {
    const s = setup();
    const created = await s.post(valid);
    expect(created.headers.get("x-robots-tag")).toBe("noindex");
    const { id } = (await created.json()) as { id: string };
    const read = await s.get(id);
    expect(read.headers.get("cache-control")).toBe("no-store");
    expect(read.headers.get("x-robots-tag")).toBe("noindex");
    expect((await s.get("AbCdEfGhIj")).headers.get("x-robots-tag")).toBe("noindex");
  });
});
