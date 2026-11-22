import { get, set, update } from "idb-keyval";
import { albumKey } from "../../shared/normalize";
import type { Album } from "../../shared/types";
import { SHELF_CHANGED, SYNC_APPLIED, tidyWishlist, transactLists, WISHLIST, type StoredWish } from "./store";

/** A record you'd love to receive as a present. Never on the shelf, never counted with it. */
export type Wish = StoredWish;

const MAX = 500;

/** Wishes changed in this tab (added, removed, imported): every page reading the wishlist reloads. */
export const WISHLIST_CHANGED = "vs:wishlist-changed";
const changed = () => { try { window.dispatchEvent(new Event(WISHLIST_CHANGED)); } catch { /* not in a browser */ } };
export function onWishlistChange(fn: () => void): () => void {
  window.addEventListener(WISHLIST_CHANGED, fn);
  window.addEventListener(SYNC_APPLIED, fn);
  return () => { window.removeEventListener(WISHLIST_CHANGED, fn); window.removeEventListener(SYNC_APPLIED, fn); };
}
const key = (a: Pick<Album, "artist" | "title">) => albumKey(a.artist, a.title);

/** Newest wished first. */
export async function loadWishlist(): Promise<Wish[]> {
  const list = (await get<Wish[]>(WISHLIST)) ?? [];
  return [...list].sort((a, b) => b.wishedAt.localeCompare(a.wishedAt));
}

/** Matched by artist and title, so another edition of a wished or owned record counts as the same record. */
export const isWished = (list: Wish[], a: Pick<Album, "artist" | "title">) => list.some((w) => key(w) === key(a));

export async function addWish(a: Album): Promise<"added" | "owned" | "wished" | "full"> {
  let result: "added" | "owned" | "wished" | "full" = "added";
  // Read and write in one transaction (see transactLists): a sync landing meanwhile is never overwritten.
  await transactLists((now) => {
    if (now.shelf.some((s) => key(s) === key(a))) { result = "owned"; return null; }
    if (isWished(now.wishlist, a)) { result = "wished"; return null; }
    if (now.wishlist.length >= MAX) { result = "full"; return null; }
    return { shelf: now.shelf, wishlist: [...now.wishlist, { ...a, wishedAt: new Date().toISOString() }] };
  });
  if (result === "added") changed();
  return result;
}

export interface WishImport { added: number; owned: number; wished: number; full: number }

/**
 * A Discogs wantlist, merged in one write: records already on the shelf or already wished (also twice in the file)
 * are skipped, the rest go on up to the 500 limit. A wish is dated from the file when it has a date, otherwise now.
 */
export async function importWishes(albums: Album[]): Promise<WishImport> {
  let r: WishImport = { added: 0, owned: 0, wished: 0, full: 0 };
  await transactLists((cur) => {
    const shelf = new Set(cur.shelf.map(key));
    const list = cur.wishlist;
    const seen = new Set(list.map(key));
    const now = new Date().toISOString();
    r = { added: 0, owned: 0, wished: 0, full: 0 };
    const added: Wish[] = [];
    for (const a of albums) {
      const k = key(a);
      if (shelf.has(k)) r.owned++;
      else if (seen.has(k)) r.wished++;
      else if (list.length + added.length >= MAX) r.full++;
      else {
        seen.add(k);
        // dateAdded means "on the shelf since"; a wish isn't on the shelf, so the file's date goes to wishedAt.
        added.push({ ...a, dateAdded: null, wishedAt: a.dateAdded ?? now });
        r.added++;
      }
    }
    return added.length ? { shelf: cur.shelf, wishlist: [...list, ...added] } : null;
  });
  if (r.added) changed();
  return r;
}

/** Change one wish by id against a fresh read. */
export async function patchWish(id: string, patch: Partial<Album>): Promise<void> {
  // One transaction, so a "Got it" landing meanwhile can't be undone by a stale copy.
  await update<Wish[]>(WISHLIST, (list) => (list ?? []).map((w) => (w.id === id ? { ...w, ...patch } : w)));
}

export async function removeWish(id: string): Promise<void> {
  await transactLists((now) => ({ shelf: now.shelf, wishlist: now.wishlist.filter((w) => w.id !== id) }));
  changed();
}

/** "Got it": the record goes onto the shelf, dated today; saveShelf takes it off the wishlist. */
export async function takeWish(id: string): Promise<void> {
  const took = await transactLists((now) => {
    const wish = now.wishlist.find((w) => w.id === id);
    if (!wish) return null;
    const { wishedAt: _wishedAt, ...album } = wish;
    const shelf = [...now.shelf.filter((a) => a.id !== id), { ...album, dateAdded: new Date().toISOString() }];
    return { shelf, wishlist: tidyWishlist(shelf, now.wishlist) };
  });
  if (took) { try { window.dispatchEvent(new Event(SHELF_CHANGED)); } catch { /* not in a browser */ } changed(); }
}
