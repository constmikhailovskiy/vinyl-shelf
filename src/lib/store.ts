import { get, set } from "idb-keyval";
import { albumKey } from "../../shared/normalize";
import type { Album, CoverInfo } from "../../shared/types";

// The shelf lives only in this browser (IndexedDB); there are no accounts.
const SHELF = "shelf";
const coverKey = (id: string) => `cover:${id}`;

/** Import wins on the same id; albums only in `existing` (e.g. added by search) are kept. */
export function mergeAlbums(existing: Album[], incoming: Album[]): Album[] {
  // Discogs exports one row per copy: keep one album per release.
  const fresh = new Map(incoming.map((a) => [a.id, a]));
  incoming = [...fresh.values()];
  const merged = existing.map((a) => fresh.get(a.id) ?? a);
  const known = new Set(existing.map((a) => a.id));
  return [...merged, ...incoming.filter((a) => !known.has(a.id))];
}

export async function loadShelf(): Promise<Album[]> {
  return (await get<Album[]>(SHELF)) ?? [];
}

/** Wishlist records as stored: an Album plus when it was wished. Managed by wishlist.ts; kept here so saveShelf can tidy it. */
export type StoredWish = Album & { wishedAt: string };
export const WISHLIST = "wishlist";

export async function saveShelf(albums: Album[]): Promise<void> {
  await set(SHELF, albums);
  // A record that reached the shelf, however it got there (search, import, "Got it"), leaves the wishlist.
  const wishes = (await get<StoredWish[]>(WISHLIST)) ?? [];
  if (wishes.length) {
    const owned = new Set(albums.map((a) => albumKey(a.artist, a.title)));
    const left = wishes.filter((w) => !owned.has(albumKey(w.artist, w.title)));
    if (left.length !== wishes.length) await set(WISHLIST, left);
  }
}

export async function removeAlbum(id: string): Promise<Album[]> {
  const next = (await loadShelf()).filter((a) => a.id !== id);
  await saveShelf(next);
  return next;
}

export async function getCover(id: string): Promise<CoverInfo | undefined> {
  return get<CoverInfo>(coverKey(id));
}

export async function setCover(id: string, cover: CoverInfo): Promise<void> {
  await set(coverKey(id), cover);
}

/** The shelf and this browser's share credentials as JSON, for a manual backup. */
export async function exportShelf(): Promise<string> {
  return JSON.stringify({ shelf: await loadShelf(), wishlist: (await get(WISHLIST)) ?? [], myShare: (await get("myShare")) ?? null }, null, 2);
}

/** A cover stored under any key: shared shelves keep theirs under their own keys. */
export const getCoverByKey = (key: string) => get<CoverInfo>(key);
export const setCoverByKey = (key: string, cover: CoverInfo) => set(key, cover);
