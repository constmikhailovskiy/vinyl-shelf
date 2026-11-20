import type { Hono } from "hono";
import { recordIdFromPath } from "../shared/paths";
import type { Env } from "./env";
import { bearer, countWrite, overDailyCap, overLimit, shareKey, YEAR, type C } from "./shareRoutes";
import { ALBUM_ID, newOwnerKey, sameHash, sha256Hex, SHARE_ID, type StoredShare } from "./shares";

/**
 * "I'll bring this": friends claim records on a shared wishlist, without signing in. Claims live apart from the
 * share (KV `claims:<shareId>`), so the owner's updates never wipe them; the owner's browser never asks for them.
 * Only a hash of each claim's undo key is stored. A claim is gone after 60 days.
 */
type Claim = { at: string; keyHash: string };
type Claims = Record<string, Claim>;

const MAX_AGE_MS = 60 * 24 * 60 * 60 * 1000;
export const claimsKey = (id: string) => `claims:${id}`;

const alive = (claims: Claims, now = Date.now()): Claims =>
  Object.fromEntries(Object.entries(claims).filter(([, c]) => now - new Date(c.at).getTime() < MAX_AGE_MS));

async function readClaims(c: C, id: string): Promise<Claims> {
  return alive((await c.env.KV.get<Claims>(claimsKey(id), "json")) ?? {});
}
async function writeClaims(c: C, id: string, claims: Claims): Promise<void> {
  if (Object.keys(claims).length === 0) await c.env.KV.delete(claimsKey(id));
  else await c.env.KV.put(claimsKey(id), JSON.stringify(claims), { expirationTtl: YEAR });
}

/** Called by the owner's PUT: claims on records that left the wishlist go (one write, only if something changed). */
export async function pruneClaims(c: C, id: string, wishlistIds: string[]): Promise<void> {
  const raw = (await c.env.KV.get<Claims>(claimsKey(id), "json")) ?? {};
  const keep = new Set(wishlistIds);
  const next = Object.fromEntries(Object.entries(alive(raw)).filter(([albumId]) => keep.has(albumId)));
  if (Object.keys(next).length !== Object.keys(raw).length) await writeClaims(c, id, next);
}

const notFound = (c: C) => c.json({ error: "not found" }, 404);

/** The share and the claimed record's id, or null when either doesn't exist (404). */
async function target(c: C): Promise<{ id: string; albumId: string; share: StoredShare } | null> {
  const id = c.req.param("id") ?? "";
  const albumId = recordIdFromPath(c.req.param("album") ?? "");
  if (!SHARE_ID.test(id) || !ALBUM_ID.test(albumId)) return null;
  const share = await c.env.KV.get<StoredShare>(shareKey(id), "json");
  if (!share || !(share.wishlist ?? []).some((a) => a.id === albumId)) return null;
  return { id, albumId, share };
}

export function registerClaimRoutes(r: Hono<{ Bindings: Env }>) {
  r.get("/:id/claims", async (c) => {
    const id = c.req.param("id");
    if (!SHARE_ID.test(id) || !(await c.env.KV.get(shareKey(id)))) return notFound(c);
    const claims = await readClaims(c, id);
    c.header("Cache-Control", "no-store");
    // Only "claimed" plus a short fingerprint, so a browser can recognise its own claim. No times, no hashes.
    return c.json({ claimed: Object.fromEntries(Object.entries(claims).map(([k, v]) => [k, v.keyHash.slice(0, 8)])) });
  });

  r.post("/:id/claims/:album", async (c) => {
    if (await overLimit(c)) return c.json({ error: "busy" }, 429);
    // JSON only, so another site's form can't claim from its visitors' browsers.
    if (!(c.req.header("content-type") ?? "").toLowerCase().startsWith("application/json")) return c.json({ error: "json only" }, 415);
    try {
      const t = await target(c);
      if (!t) return notFound(c);
      if (await overDailyCap(c)) return c.json({ error: "busy" }, 429);
      const claims = await readClaims(c, t.id);
      if (claims[t.albumId]) return c.json({ error: "taken" }, 409);
      const claimKey = newOwnerKey();
      claims[t.albumId] = { at: new Date().toISOString(), keyHash: await sha256Hex(claimKey) };
      await writeClaims(c, t.id, claims);
      await countWrite(c);
      return c.json({ claimKey }, 201);
    } catch {
      return c.json({ error: "unavailable" }, 503);
    }
  });

  // Undo: only with the claim's own key. Never refused by the daily cap.
  r.delete("/:id/claims/:album", async (c) => {
    if (await overLimit(c)) return c.json({ error: "busy" }, 429);
    try {
      const t = await target(c);
      if (!t) return notFound(c);
      const claims = await readClaims(c, t.id);
      const claim = claims[t.albumId];
      if (!claim) return notFound(c);
      const key = bearer(c);
      if (!key || !sameHash(await sha256Hex(key), claim.keyHash)) return c.json({ error: "forbidden" }, 403);
      delete claims[t.albumId];
      await writeClaims(c, t.id, claims);
      return c.body(null, 204);
    } catch {
      return c.json({ error: "unavailable" }, 503);
    }
  });
}
