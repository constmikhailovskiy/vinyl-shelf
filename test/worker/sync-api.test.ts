import { describe, expect, it } from "vitest";
import { createApp } from "../../worker/index";
import { fakeEnv } from "./fakes";

const KEY = "A".repeat(43);
const OTHER = "B".repeat(43);
const auth = (k = KEY) => ({ authorization: `Bearer ${k}` });
const put = (app: ReturnType<typeof createApp>, env: ReturnType<typeof fakeEnv>, rev: number, body = "Z3ppcA==", k = KEY) =>
  app.request("/api/sync", { method: "PUT", headers: { ...auth(k), "if-match": String(rev), "content-type": "text/plain" }, body }, env);

function setup(start = new Date("2026-11-21T10:00:00Z")) {
  let now = start;
  const env = fakeEnv();
  const app = createApp({ now: () => now });
  return { env, app, advance: (ms: number) => { now = new Date(now.getTime() + ms); } };
}

describe("sync copies", () => {
  it("creates with If-Match 0, reads back the same text with its rev, and refuses a stale rev with the current one", async () => {
    const { env, app } = setup();
    expect(await (await put(app, env, 0)).json()).toEqual({ rev: 1 });
    const got = await app.request("/api/sync", { headers: auth() }, env);
    expect(got.status).toBe(200);
    expect(got.headers.get("x-sync-rev")).toBe("1");
    expect(await got.text()).toBe("Z3ppcA==");
    const stale = await put(app, env, 0, "bmV3");
    expect(stale.status).toBe(409);
    expect(await stale.json()).toEqual({ rev: 1 });
    expect((await put(app, env, 1, "bmV3")).status).toBe(200);
  });

  it("needs a well-formed key in the Authorization header", async () => {
    const { env, app } = setup();
    expect((await app.request("/api/sync", {}, env)).status).toBe(401);
    expect((await app.request("/api/sync", { headers: { authorization: "Bearer short" } }, env)).status).toBe(401);
  });

  it("refuses a copy over the size limit", async () => {
    const { env, app } = setup();
    expect((await put(app, env, 0, "A".repeat(1_400_001))).status).toBe(413);
  });

  it("Stop syncing everywhere deletes the copy and its codes", async () => {
    const { env, app } = setup();
    await put(app, env, 0);
    const code = (await (await app.request("/api/sync/codes", { method: "POST", headers: auth() }, env)).json()) as { code: string };
    expect((await app.request("/api/sync", { method: "DELETE", headers: auth() }, env)).status).toBe(204);
    expect((await app.request("/api/sync", { headers: auth() }, env)).status).toBe(404);
    const join = await app.request("/api/sync/join", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: code.code }) }, env);
    expect(join.status).toBe(404);
  });

  it("never stores the key itself with the copy, and is never cached", async () => {
    const { env, app } = setup();
    const res = await put(app, env, 0);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const rows = await env.DB!.prepare("SELECT * FROM sync_docs").all<Record<string, unknown>>();
    expect(JSON.stringify(rows.results)).not.toContain(KEY);
  });

  it("keeps copies of different keys apart", async () => {
    const { env, app } = setup();
    await put(app, env, 0, "b25l");
    await put(app, env, 0, "dHdv", OTHER);
    expect(await (await app.request("/api/sync", { headers: auth() }, env)).text()).toBe("b25l");
  });
});

describe("pairing codes", () => {
  const join = (app: ReturnType<typeof createApp>, env: ReturnType<typeof fakeEnv>, code: string, ip = "1.1.1.1") =>
    app.request("/api/sync/join", { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": ip }, body: JSON.stringify({ code }) }, env);

  it("makes an 8-character code that gives the key once, for 10 minutes", async () => {
    const { env, app, advance } = setup();
    await put(app, env, 0);
    const made = await app.request("/api/sync/codes", { method: "POST", headers: auth() }, env);
    expect(made.status).toBe(201);
    const { code, expiresAt } = (await made.json()) as { code: string; expiresAt: string };
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(expiresAt).toBe("2026-11-21T10:10:00.000Z");
    expect(await (await join(app, env, code.toLowerCase().replace(/^(.{3})/, "$1-"))).json()).toEqual({ key: KEY });
    expect((await join(app, env, code)).status).toBe(404);
    const late = ((await (await app.request("/api/sync/codes", { method: "POST", headers: auth() }, env)).json()) as { code: string }).code;
    advance(10 * 60 * 1000 + 1);
    expect((await join(app, env, late)).status).toBe(404);
  });

  it("clears expired codes on the next codes or join call", async () => {
    const { env, app, advance } = setup();
    await put(app, env, 0);
    await app.request("/api/sync/codes", { method: "POST", headers: auth() }, env);
    advance(11 * 60 * 1000);
    await join(app, env, "ZZZZZZZZ");
    const left = await env.DB!.prepare("SELECT COUNT(*) AS n FROM sync_codes").first<{ n: number }>();
    expect(Number(left!.n)).toBe(0);
  });

  it("only makes codes for a key that has a copy", async () => {
    const { env, app } = setup();
    expect((await app.request("/api/sync/codes", { method: "POST", headers: auth() }, env)).status).toBe(404);
  });

  it("limits code guesses with a rate limit, spending no KV writes", async () => {
    const env = fakeEnv({ SYNC_JOIN_LIMITER: fakeLimiter(10) });
    const app = createApp({ now: () => new Date("2026-11-21T10:00:00Z") });
    for (let i = 0; i < 10; i++) expect((await join(app, env, "ZZZZZZZZ")).status).toBe(404);
    expect((await join(app, env, "ZZZZZZZZ")).status).toBe(429);
    expect((await join(app, env, "ZZZZZZZZ", "2.2.2.2")).status).toBe(404);
    expect(env.KV.data.size).toBe(0);
  });
});

describe("before the database exists", () => {
  it("answers 503 (try later) instead of failing, so a deploy without D1 can't break the site", async () => {
    const env = fakeEnv({ DB: undefined });
    const res = await createApp().request("/api/sync", { headers: { authorization: `Bearer ${"A".repeat(43)}` } }, env);
    expect(res.status).toBe(503);
  });
});

describe("site-wide limits", () => {
  it("caps how many new synced copies can be made in a day (protects D1's storage)", async () => {
    const env = fakeEnv({ SYNC_CREATES_PER_DAY: "2" });
    const app = createApp();
    const create = (k: string) => app.request("/api/sync", { method: "PUT", headers: { authorization: `Bearer ${k}`, "if-match": "0", "content-type": "text/plain" }, body: "eA==" }, env);
    expect((await create("C".repeat(43))).status).toBe(200);
    expect((await create("D".repeat(43))).status).toBe(200);
    expect((await create("E".repeat(43))).status).toBe(503);
    // updates to existing copies are never capped
    const upd = await app.request("/api/sync", { method: "PUT", headers: { authorization: `Bearer ${"C".repeat(43)}`, "if-match": "1", "content-type": "text/plain" }, body: "eQ==" }, env);
    expect(upd.status).toBe(200);
  });

  it("rate-limits deletes like every other sync route", async () => {
    const env = fakeEnv({ SYNC_LIMITER: fakeLimiter(0) });
    const res = await createApp().request("/api/sync", { method: "DELETE", headers: { authorization: `Bearer ${"C".repeat(43)}` } }, env);
    expect(res.status).toBe(429);
  });
});

/** A rate-limit binding that allows `n` calls per key. */
function fakeLimiter(n: number): RateLimit {
  const seen = new Map<string, number>();
  return { async limit({ key }: { key: string }) { const c = (seen.get(key) ?? 0) + 1; seen.set(key, c); return { success: c <= n }; } } as RateLimit;
}
