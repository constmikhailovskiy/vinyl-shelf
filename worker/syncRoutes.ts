import type { Context, Hono } from "hono";
import type { Env } from "./env";
import { sha256Hex } from "./shares";

/**
 * Link this phone: one synced copy per sync key, stored under the key's hash, plus 10-minute single-use pairing
 * codes. The copy is the device's base64 of its gzipped document, stored and returned as text, never parsed here.
 */
type C = Context<{ Bindings: Env }>;

const KEY = /^[A-Za-z0-9_-]{43}$/;
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // 31 letters and digits, no 0/O, 1/I/L
const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_BODY = 1_400_000; // 1 MB of gzip as base64

const noStore = { "cache-control": "no-store", "x-robots-tag": "noindex" };

function bearerKey(c: C): string | null {
  const m = /^Bearer (.+)$/.exec(c.req.header("authorization") ?? "");
  return m && KEY.test(m[1]!) ? m[1]! : null;
}

async function limited(c: C, limiter = c.env.SYNC_LIMITER): Promise<boolean> {
  if (!limiter) return false;
  const { success } = await limiter.limit({ key: c.req.header("cf-connecting-ip") ?? "anon" });
  return !success;
}

function newCode(): string {
  const out: string[] = [];
  while (out.length < 8) {
    for (const b of crypto.getRandomValues(new Uint8Array(16))) {
      if (b < 248 && out.length < 8) out.push(CODE_ALPHABET[b % 31]!); // 248 = 8 × 31: no bias
    }
  }
  return out.join("");
}

/** "k7q-4mzp" → "K7Q4MZP…": case and dashes don't matter when typing a code. */
const normalCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");

export function registerSyncRoutes(r: Hono<{ Bindings: Env }>, now: () => Date = () => new Date()) {
  // Every sync answer: never cached, never indexed; and "try later" until the D1 database is bound.
  const guard = async (c: C, next: () => Promise<void>) => {
    if (!c.env.DB) { c.res = c.json({ error: "sync is not set up yet" }, 503); }
    else await next();
    for (const [k, v] of Object.entries(noStore)) c.res.headers.set(k, v);
  };
  r.use("/api/sync", guard);
  r.use("/api/sync/*", guard);

  r.get("/api/sync", async (c) => {
    const key = bearerKey(c);
    if (!key) return c.json({ error: "key" }, 401);
    if (await limited(c)) return c.json({ error: "slow down" }, 429);
    const row = await c.env.DB!.prepare("SELECT rev, body FROM sync_docs WHERE key_hash = ?").bind(await sha256Hex(key))
      .first<{ rev: number; body: string }>();
    if (!row) return c.json({ error: "none" }, 404);
    return c.body(row.body, 200, { "content-type": "text/plain", "x-sync-rev": String(row.rev) });
  });

  r.put("/api/sync", async (c) => {
    const key = bearerKey(c);
    if (!key) return c.json({ error: "key" }, 401);
    if (await limited(c)) return c.json({ error: "slow down" }, 429);
    if (Number(c.req.header("content-length") ?? 0) > MAX_BODY) return c.json({ error: "too big" }, 413);
    const body = await c.req.text();
    if (body.length > MAX_BODY) return c.json({ error: "too big" }, 413);
    const expected = Number(c.req.header("if-match"));
    if (!Number.isInteger(expected) || expected < 0) return c.json({ error: "if-match" }, 428);
    const hash = await sha256Hex(key);
    const at = now().toISOString();
    // New copies are capped site-wide per day (anyone can make one with any key); updates never are.
    const day = `synccreates:${at.slice(0, 10)}`;
    if (expected === 0) {
      const exists = await c.env.DB!.prepare("SELECT 1 AS x FROM sync_docs WHERE key_hash = ?").bind(hash).first();
      const made = Number((await c.env.KV.get(day)) ?? 0);
      if (!exists && made >= Number(c.env.SYNC_CREATES_PER_DAY ?? "200")) return c.json({ error: "busy, try tomorrow" }, 503);
    }
    // Compare-and-set: only the device that saw the latest rev may write; the others merge again and retry.
    const res = expected === 0
      ? await c.env.DB!.prepare("INSERT OR IGNORE INTO sync_docs (key_hash, rev, body, updated_at) VALUES (?, 1, ?, ?)")
        .bind(hash, body, at).run()
      : await c.env.DB!.prepare("UPDATE sync_docs SET rev = rev + 1, body = ?, updated_at = ? WHERE key_hash = ? AND rev = ?")
        .bind(body, at, hash, expected).run();
    const row = await c.env.DB!.prepare("SELECT rev FROM sync_docs WHERE key_hash = ?").bind(hash).first<{ rev: number }>();
    if (!res.meta.changes) return c.json({ rev: row?.rev ?? 0 }, 409);
    if (expected === 0) {
      try { await c.env.KV.put(day, String(Number((await c.env.KV.get(day)) ?? 0) + 1), { expirationTtl: 2 * 86_400 }); } catch { /* approximate */ }
    }
    return c.json({ rev: row!.rev });
  });

  r.delete("/api/sync", async (c) => {
    const key = bearerKey(c);
    if (!key) return c.json({ error: "key" }, 401);
    if (await limited(c)) return c.json({ error: "slow down" }, 429);
    await c.env.DB!.batch([
      c.env.DB!.prepare("DELETE FROM sync_docs WHERE key_hash = ?").bind(await sha256Hex(key)),
      c.env.DB!.prepare("DELETE FROM sync_codes WHERE sync_key = ?").bind(key),
    ]);
    return c.body(null, 204);
  });

  r.post("/api/sync/codes", async (c) => {
    const key = bearerKey(c);
    if (!key) return c.json({ error: "key" }, 401);
    if (await limited(c)) return c.json({ error: "slow down" }, 429);
    await c.env.DB!.prepare("DELETE FROM sync_codes WHERE expires_at <= ?").bind(now().toISOString()).run();
    const has = await c.env.DB!.prepare("SELECT 1 AS x FROM sync_docs WHERE key_hash = ?").bind(await sha256Hex(key)).first();
    if (!has) return c.json({ error: "none" }, 404);
    const code = newCode();
    const expiresAt = new Date(now().getTime() + CODE_TTL_MS).toISOString();
    await c.env.DB!.prepare("INSERT INTO sync_codes (code, sync_key, expires_at) VALUES (?, ?, ?)").bind(code, key, expiresAt).run();
    return c.json({ code, expiresAt }, 201);
  });

  r.post("/api/sync/join", async (c) => {
    // 10 tries a minute per visitor: with 31^8 codes alive for 10 minutes, guessing one is hopeless.
    if (await limited(c) || await limited(c, c.env.SYNC_JOIN_LIMITER)) return c.json({ error: "slow down" }, 429);
    if (!(c.req.header("content-type") ?? "").includes("application/json")) return c.json({ error: "json" }, 415);
    const code = normalCode(String(((await c.req.json().catch(() => ({}))) as { code?: unknown }).code ?? ""));
    const at = now().toISOString();
    await c.env.DB!.prepare("DELETE FROM sync_codes WHERE expires_at <= ?").bind(at).run();
    const row = code.length === 8
      ? await c.env.DB!.prepare("SELECT sync_key FROM sync_codes WHERE code = ?").bind(code).first<{ sync_key: string }>()
      : null;
    if (!row) return c.json({ error: "unknown" }, 404);
    await c.env.DB!.prepare("DELETE FROM sync_codes WHERE code = ?").bind(code).run(); // single use
    return c.json({ key: row.sync_key });
  });
}
