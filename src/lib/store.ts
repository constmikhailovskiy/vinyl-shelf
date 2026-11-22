import { createStore, get, set, update } from "idb-keyval";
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

/** Both lists as stored. */
export interface Lists { shelf: Album[]; wishlist: StoredWish[] }

// idb-keyval's own database and store, opened once more for transactions over both keys.
const keyval = createStore("keyval-store", "keyval");

/**
 * Read both lists and write what `change` returns, in ONE IndexedDB transaction, so nothing (a sync, another tab)
 * can land between the read and the write. `change` returns null to write nothing. Resolves to whether it wrote.
 * Every writer of the shelf or the wishlist goes through here: a stale whole-list write would otherwise erase a
 * record a sync just brought, and the next sync would remove it on every device.
 */
export async function transactLists(change: (now: Lists) => Lists | null): Promise<boolean> {
  return keyval("readwrite", (store) => new Promise<boolean>((resolve, reject) => {
    const tx = store.transaction;
    tx.onabort = () => reject(tx.error ?? new Error("transaction aborted"));
    tx.onerror = () => reject(tx.error);
    const shelfReq = store.get(SHELF);
    shelfReq.onsuccess = () => {
      const wishReq = store.get(WISHLIST);
      wishReq.onsuccess = () => {
        try {
          const next = change({ shelf: shelfReq.result ?? [], wishlist: wishReq.result ?? [] });
          if (!next) return resolve(false);
          store.put(next.shelf, SHELF);
          store.put(next.wishlist, WISHLIST);
          tx.oncomplete = () => resolve(true);
        } catch (e) { reject(e); }
      };
    };
  }));
}

/** A record on the shelf leaves the wishlist, however it got there (search, import, "Got it", a sync). */
export function tidyWishlist(shelf: Album[], wishlist: StoredWish[]): StoredWish[] {
  const owned = new Set(shelf.map((a) => albumKey(a.artist, a.title)));
  return wishlist.filter((w) => !owned.has(albumKey(w.artist, w.title)));
}

const shelfChanged = () => { try { window.dispatchEvent(new Event(SHELF_CHANGED)); } catch { /* not in a browser */ } };

/** Replace the whole shelf (start over, tests). Everything else changes it record by record. */
export async function saveShelf(albums: Album[]): Promise<void> {
  await transactLists((now) => ({ shelf: albums, wishlist: tidyWishlist(albums, now.wishlist) }));
  shelfChanged();
}

/** Change the shelf from what is stored right now (in the same transaction as the write). */
export async function changeShelf(change: (shelf: Album[]) => Album[]): Promise<Album[]> {
  let result: Album[] = [];
  await transactLists((now) => { result = change(now.shelf); return { shelf: result, wishlist: tidyWishlist(result, now.wishlist) }; });
  shelfChanged();
  return result;
}

/** One record onto the shelf (it leaves the wishlist if it was wished, as with any save). */
export async function addToShelf(a: Album): Promise<void> {
  await changeShelf((shelf) => [...shelf.filter((x) => x.id !== a.id), a]);
}

/** A Discogs collection merged in; how many records were new and how many were already here. */
export async function importShelf(incoming: Album[]): Promise<{ added: number; existing: number }> {
  const ids = new Set(incoming.map((a) => a.id));
  let existing = 0;
  await changeShelf((shelf) => {
    const had = new Set(shelf.map((a) => a.id));
    existing = [...ids].filter((id) => had.has(id)).length;
    return mergeAlbums(shelf, incoming);
  });
  return { added: ids.size - existing, existing };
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
  return changeShelf((shelf) => shelf.filter((a) => a.id !== id));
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
