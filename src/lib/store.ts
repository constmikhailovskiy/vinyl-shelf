import { get, set, update } from "idb-keyval";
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
  // A re-import replaces the Discogs fields but keeps what was looked up since (original year, filled label time).
  const merged = existing.map((a) => {
    const f = fresh.get(a.id);
    if (!f) return a;
    return { ...f, ...(a.originalYear !== undefined ? { originalYear: a.originalYear } : {}), ...(a.metaAt ? { metaAt: a.metaAt } : {}) };
  });
  const known = new Set(existing.map((a) => a.id));
  return [...merged, ...incoming.filter((a) => !known.has(a.id))];
}

/** Change one record by id against a fresh read, so adds or removes made meanwhile are kept. */
export async function patchAlbum(id: string, patch: Partial<Album>): Promise<void> {
  // One transaction (read and write together), so a save landing meanwhile is never overwritten by a stale copy.
  await update<Album[]>(SHELF, (list) => (list ?? []).map((a) => (a.id === id ? { ...a, ...patch } : a)));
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
  const owned = new Set(albums.map((a) => albumKey(a.artist, a.title)));
  await update<StoredWish[]>(WISHLIST, (wishes) => (wishes ?? []).filter((w) => !owned.has(albumKey(w.artist, w.title))));
  // The header and the wish buttons depend on "does the shelf have a record?": tell them without a reload.
  try { window.dispatchEvent(new Event(SHELF_CHANGED)); } catch { /* not in a browser */ }
}

/** One record onto the shelf (it leaves the wishlist if it was wished, as with any save). */
export async function addToShelf(a: Album): Promise<void> {
  const shelf = (await get<Album[]>(SHELF)) ?? [];
  await saveShelf([...shelf.filter((x) => x.id !== a.id), a]);
}

export const SHELF_CHANGED = "vs:shelf-changed";
/** A sync wrote merged lists: pages reload, but it isn't a local edit (so it never sets off another sync). */
export const SYNC_APPLIED = "vs:sync-applied";

/** Calls `fn` whenever the shelf is saved in this tab, by the person or by a sync; returns the unsubscribe. */
export function onShelfChange(fn: () => void): () => void {
  window.addEventListener(SHELF_CHANGED, fn);
  window.addEventListener(SYNC_APPLIED, fn);
  return () => { window.removeEventListener(SHELF_CHANGED, fn); window.removeEventListener(SYNC_APPLIED, fn); };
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
