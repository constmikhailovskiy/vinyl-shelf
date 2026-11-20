import { z } from "zod";
import type { PublicShare, SharedAlbum } from "../shared/types";

/** A share id: 10 characters from [A-Za-z0-9], about 59 bits of randomness. */
export const SHARE_ID = /^[A-Za-z0-9]{10}$/;
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

export function newShareId(): string {
  // 62 does not divide 256: draw again above 247 so every character is equally likely.
  let out = "";
  while (out.length < 10) {
    for (const b of crypto.getRandomValues(new Uint8Array(16))) {
      if (b < 248 && out.length < 10) out += ALPHABET[b % 62];
    }
  }
  return out;
}

/** 32 random bytes, base64url: the owner's proof that a share is theirs. Only its hash is stored. */
export function newOwnerKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function sha256Hex(s: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Compares two hashes without stopping at the first difference. */
export function sameHash(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** An album id on a shelf or wishlist: the shapes recordIdFromPath understands. */
export const ALBUM_ID = /^(discogs|deezer|mb-rg):[A-Za-z0-9-]{1,64}$/;

const short = (max: number) => z.string().max(max);
const AlbumSchema = z.object({
  id: z.string().regex(ALBUM_ID),
  artist: short(300),
  title: short(300),
  year: z.number().int().nullable(),
  labels: z.array(short(100)).max(10),
  catalogNos: z.array(short(100)).max(10),
  format: short(100),
  discs: z.number().int().min(1).max(200), // box sets: "36xCD, Box Set"
  dateAdded: short(40).nullable(),
  discogsReleaseId: z.number().int().optional(),
  mbReleaseGroupId: short(64).optional(),
  deezerAlbumId: z.number().int().optional(),
});

const unique = (list: { id: string }[]) => new Set(list.map((a) => a.id)).size === list.length;

const InputSchema = z.object({
  name: z.string().trim().min(1).max(60),
  albums: z.array(AlbumSchema).max(5000).refine(unique),
  // Records the owner would love as presents. A body from before wishlists has none.
  wishlist: z.array(AlbumSchema).max(500).refine(unique).default([]),
});

export interface ShareInput { name: string; albums: SharedAlbum[]; wishlist: SharedAlbum[] }

/** What a create or update may contain. Unknown fields are dropped; anything off-limits gives null. */
export function parseShareInput(body: unknown): ShareInput | null {
  const r = InputSchema.safeParse(body);
  return r.success ? (r.data as ShareInput) : null;
}

/** As stored in KV. `wishlist` is missing on shares created before wishlists. */
export interface StoredShare extends Omit<PublicShare, "wishlist"> { v: 1; keyHash: string; wishlist?: SharedAlbum[] }

export function toPublic(s: StoredShare): PublicShare {
  return { name: s.name, albums: s.albums, wishlist: s.wishlist ?? [], createdAt: s.createdAt, updatedAt: s.updatedAt };
}
