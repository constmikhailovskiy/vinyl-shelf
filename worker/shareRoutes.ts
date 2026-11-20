import { Hono, type Context } from "hono";
import type { Env } from "./env";
import { newOwnerKey, newShareId, parseShareInput, sameHash, sha256Hex, SHARE_ID, toPublic, type StoredShare } from "./shares";

const YEAR = 365 * 24 * 60 * 60;
const MAX_BODY = 1_000_000;
const today = () => new Date().toISOString().slice(0, 10);
const counterKey = () => `share-writes:${today()}`;
const shareKey = (id: string) => `share:${id}`;

type C = Context<{ Bindings: Env }>;

/** POST/PUT/DELETE: 5 a minute per visitor. Reads are never limited. No binding (local dev) = no limit. */
async function overLimit(c: C): Promise<boolean> {
  const limiter = c.env.SHARE_LIMITER;
  if (!limiter) return false;
  const { success } = await limiter.limit({ key: c.req.header("cf-connecting-ip") ?? "anon" });
  return !success;
}

/** The free plan has 1,000 KV writes a day for the whole site: share writes may use at most this many. */
async function overDailyCap(c: C): Promise<boolean> {
  const cap = Number(c.env.SHARE_WRITES_PER_DAY ?? "100");
  return Number((await c.env.KV.get(counterKey())) ?? "0") >= cap;
}
async function countWrite(c: C): Promise<void> {
  const n = Number((await c.env.KV.get(counterKey())) ?? "0");
  await c.env.KV.put(counterKey(), String(n + 1), { expirationTtl: 2 * 24 * 60 * 60 });
}

async function readInput(c: C) {
  const text = await c.req.text();
  if (text.length > MAX_BODY) return null;
  try { return parseShareInput(JSON.parse(text)); } catch { return null; }
}

const bearer = (c: C) => /^Bearer (.+)$/.exec(c.req.header("authorization") ?? "")?.[1] ?? null;

/** The stored share when the request's owner key matches it: "missing" (404) or "forbidden" (403) otherwise. */
async function owned(c: C, id: string): Promise<StoredShare | "missing" | "forbidden"> {
  if (!SHARE_ID.test(id)) return "missing";
  const s = await c.env.KV.get<StoredShare>(shareKey(id), "json");
  if (!s) return "missing";
  const key = bearer(c);
  if (!key || !sameHash(await sha256Hex(key), s.keyHash)) return "forbidden";
  return s;
}

const busy = (c: C) => c.json({ error: "busy" }, 429);
const invalid = (c: C) => c.json({ error: "invalid" }, 400);

/** Shared shelves: one KV entry per share, a one-year TTL renewed on every write, only the key's hash stored. */
export function shareRoutes() {
  const r = new Hono<{ Bindings: Env }>();
  r.use("*", async (c, next) => { await next(); c.header("X-Robots-Tag", "noindex"); });

  r.post("/", async (c) => {
    if (await overLimit(c)) return busy(c);
    const input = await readInput(c);
    if (!input) return invalid(c);
    try {
      if (await overDailyCap(c)) return busy(c);
      const id = newShareId();
      const ownerKey = newOwnerKey();
      const now = new Date().toISOString();
      const share: StoredShare = { v: 1, ...input, createdAt: now, updatedAt: now, keyHash: await sha256Hex(ownerKey) };
      await c.env.KV.put(shareKey(id), JSON.stringify(share), { expirationTtl: YEAR });
      await countWrite(c);
      return c.json({ id, ownerKey }, 201);
    } catch {
      return c.json({ error: "unavailable" }, 503);
    }
  });

  r.get("/:id", async (c) => {
    const id = c.req.param("id");
    if (!SHARE_ID.test(id)) return c.json({ error: "not found" }, 404);
    const s = await c.env.KV.get<StoredShare>(shareKey(id), "json");
    if (!s) return c.json({ error: "not found" }, 404);
    c.header("Cache-Control", "no-store");
    return c.json(toPublic(s));
  });

  r.put("/:id", async (c) => {
    if (await overLimit(c)) return busy(c);
    try {
      const s = await owned(c, c.req.param("id"));
      if (s === "missing") return c.json({ error: "not found" }, 404);
      if (s === "forbidden") return c.json({ error: "forbidden" }, 403);
      const input = await readInput(c);
      if (!input) return invalid(c);
      if (await overDailyCap(c)) return busy(c);
      const updatedAt = new Date().toISOString();
      await c.env.KV.put(shareKey(c.req.param("id")), JSON.stringify({ ...s, ...input, updatedAt }), { expirationTtl: YEAR });
      await countWrite(c);
      return c.json({ updatedAt });
    } catch {
      return c.json({ error: "unavailable" }, 503);
    }
  });

  r.delete("/:id", async (c) => {
    if (await overLimit(c)) return busy(c);
    try {
      const s = await owned(c, c.req.param("id"));
      if (s === "missing") return c.json({ error: "not found" }, 404);
      if (s === "forbidden") return c.json({ error: "forbidden" }, 403);
      await c.env.KV.delete(shareKey(c.req.param("id")));
      return c.body(null, 204);
    } catch {
      return c.json({ error: "unavailable" }, 503);
    }
  });

  return r;
}
