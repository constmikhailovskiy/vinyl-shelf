import type { Hono } from "hono";
import { recordIdFromPath } from "../shared/paths";
import type { Env } from "./env";
import { bearer, countWrite, overDailyCap, overLimit, shareKey, type C } from "./shareRoutes";
import { ALBUM_ID, newOwnerKey, sameHash, sha256Hex, SHARE_ID, type StoredShare } from "./shares";

/**
 * "I'll bring this": friends claim records on a shared wishlist, without signing in. Claims live apart from the
 * share (one KV entry per claim, `claims:<shareId>:<albumId>`), so the owner's updates never wipe them; the owner's browser never asks for them.
 * Only a hash of each claim's undo key is stored. A claim is gone after 60 days.
 */
type Claim = { at: string; keyHash: string };

const MAX_AGE_MS = 60 * 24 * 60 * 60 * 1000;
const MAX_AGE_S = 60 * 24 * 60 * 60;
// One KV entry per claim, so a claim (or an Undo, or an owner's prune) only ever writes its own key: two friends
// claiming different records at once can't erase each other, whatever KV's eventual consistency serves.
const prefix = (id: string) => `claims:${id}:`;
const claimKey = (id: string, albumId: string) => `${prefix(id)}${albumId}`;
const alive = (c: Claim | null | undefined): c is Claim => !!c && Date.now() - new Date(c.at).getTime() < MAX_AGE_MS;

/** Live claims of one share: album id → claim. */
async function readClaims(c: C, id: string): Promise<Record<string, Claim>> {
  const out: Record<string, Claim> = {};
  let cursor: string | undefined;
  do {
    const page = await c.env.KV.list<Claim>({ prefix: prefix(id), ...(cursor ? { cursor } : {}) });
    for (const k of page.keys) if (alive(k.metadata)) out[k.name.slice(prefix(id).length)] = k.metadata;
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return out;
}

async function readClaim(c: C, id: string, albumId: string): Promise<Claim | null> {
  const { metadata } = await c.env.KV.getWithMetadata<Claim>(claimKey(id, albumId));
  return alive(metadata) ? metadata : null;
}

/** Called by the owner's PUT: only the claims of records that left the wishlist are deleted. */
export async function pruneClaims(c: C, id: string, wishlistIds: string[]): Promise<void> {
  const keep = new Set(wishlistIds);
  for (const albumId of Object.keys(await readClaims(c, id))) {
    if (!keep.has(albumId)) await c.env.KV.delete(claimKey(id, albumId));
  }
}

/** Stop sharing: every claim of the share goes. */
export async function deleteAllClaims(c: C, id: string): Promise<void> {
  for (const albumId of Object.keys(await readClaims(c, id))) await c.env.KV.delete(claimKey(id, albumId));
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
      if (await readClaim(c, t.id, t.albumId)) return c.json({ error: "taken" }, 409);
      const key = newOwnerKey();
      const claim: Claim = { at: new Date().toISOString(), keyHash: await sha256Hex(key) };
      await c.env.KV.put(claimKey(t.id, t.albumId), "", { metadata: claim, expirationTtl: MAX_AGE_S });
      await countWrite(c);
      return c.json({ claimKey: key }, 201);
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
      const claim = await readClaim(c, t.id, t.albumId);
      if (!claim) return notFound(c);
      const key = bearer(c);
      if (!key || !sameHash(await sha256Hex(key), claim.keyHash)) return c.json({ error: "forbidden" }, 403);
      await c.env.KV.delete(claimKey(t.id, t.albumId));
      return c.body(null, 204);
    } catch {
      return c.json({ error: "unavailable" }, 503);
    }
  });
}
