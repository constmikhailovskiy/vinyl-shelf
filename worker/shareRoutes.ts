import { Hono, type Context } from "hono";
import type { Env } from "./env";
import { deleteAllClaims, pruneClaims, registerClaimRoutes } from "./claimRoutes";
import { newOwnerKey, newShareId, parseShareInput, sameHash, sha256Hex, SHARE_ID, toPublic, type StoredShare } from "./shares";

export const YEAR = 365 * 24 * 60 * 60;
const MAX_BODY = 1_000_000;
const today = () => new Date().toISOString().slice(0, 10);
const counterKey = () => `share-writes:${today()}`;
export const shareKey = (id: string) => `share:${id}`;

export type C = Context<{ Bindings: Env }>;

/** POST/PUT/DELETE: 5 a minute per visitor. Reads are never limited. No binding (local dev) = no limit. */
export async function overLimit(c: C): Promise<boolean> {
  const limiter = c.env.SHARE_LIMITER;
  if (!limiter) return false;
  const { success } = await limiter.limit({ key: c.req.header("cf-connecting-ip") ?? "anon" });
  return !success;
}

/** The free plan has 1,000 KV writes a day for the whole site: share writes may use at most this many. */
export async function overDailyCap(c: C): Promise<boolean> {
  const cap = Number(c.env.SHARE_WRITES_PER_DAY ?? "100");
  return Number((await c.env.KV.get(counterKey())) ?? "0") >= cap;
}
/**
 * Counts a share write that already happened. A failure here is swallowed: the share is stored, and answering 503
 * would leave an orphan nobody holds the key to. The cap is approximate anyway (KV is not atomic).
 */
export async function countWrite(c: C): Promise<void> {
  try {
    const n = Number((await c.env.KV.get(counterKey())) ?? "0");
    await c.env.KV.put(counterKey(), String(n + 1), { expirationTtl: 2 * 24 * 60 * 60 });
  } catch { /* see above */ }
}

type Input = NonNullable<ReturnType<typeof parseShareInput>>;

/** The body as a share, or the status to answer: 415 not JSON, 413 over 1 MB (bytes), 400 invalid. */
async function readInput(c: C): Promise<Input | 400 | 413 | 415> {
  // JSON only: a form or text/plain POST from another site would skip the browser's preflight.
  if (!(c.req.header("content-type") ?? "").toLowerCase().startsWith("application/json")) return 415;
  if (Number(c.req.header("content-length") ?? "0") > MAX_BODY) return 413; // refuse before reading
  const bytes = await c.req.arrayBuffer();
  if (bytes.byteLength > MAX_BODY) return 413;
  try { return parseShareInput(JSON.parse(new TextDecoder().decode(bytes))) ?? 400; } catch { return 400; }
}

export const bearer = (c: C) => /^Bearer (.+)$/.exec(c.req.header("authorization") ?? "")?.[1] ?? null;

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
const refused = (c: C, status: 400 | 413 | 415) =>
  c.json({ error: status === 413 ? "too large" : status === 415 ? "json only" : "invalid" }, status);

/** Shared shelves: one KV entry per share, a one-year TTL renewed on every write, only the key's hash stored. */
export function shareRoutes() {
  const r = new Hono<{ Bindings: Env }>();
  r.use("*", async (c, next) => { await next(); c.header("X-Robots-Tag", "noindex"); });

  r.post("/", async (c) => {
    if (await overLimit(c)) return busy(c);
    const input = await readInput(c);
    if (typeof input === "number") return refused(c, input);
    try {
      if (await overDailyCap(c)) return busy(c);
      const id = newShareId();
      const ownerKey = newOwnerKey();
      const now = new Date().toISOString();
      const share: StoredShare = { v: 1, ...input, wishlist: input.wishlist ?? [], createdAt: now, updatedAt: now, keyHash: await sha256Hex(ownerKey) };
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
      if (typeof input === "number") return refused(c, input);
      if (await overDailyCap(c)) return busy(c);
      const updatedAt = new Date().toISOString();
      const wishlist = input.wishlist ?? s.wishlist ?? [];
      await c.env.KV.put(shareKey(c.req.param("id")), JSON.stringify({ ...s, ...input, wishlist, updatedAt }), { expirationTtl: YEAR });
      await countWrite(c);
      // "Got it" (or Remove) took a record off the wishlist: its claim goes too. Not counted towards the cap.
      // An update without a wishlist (an old tab) keeps everything, so nothing is pruned.
      if (input.wishlist) {
        try { await pruneClaims(c, c.req.param("id"), input.wishlist.map((a) => a.id)); } catch { /* next update */ }
      }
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
      try { await deleteAllClaims(c, c.req.param("id")); } catch { /* claims expire on their own within 60 days */ }
      return c.body(null, 204);
    } catch {
      return c.json({ error: "unavailable" }, 503);
    }
  });

  registerClaimRoutes(r);
  return r;
}
