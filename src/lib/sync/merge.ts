import { albumKey } from "../../../shared/normalize";
import type { Album } from "../../../shared/types";
import type { Wish } from "../wishlist";

/** What linked devices keep in step: the shelf and the wishlist. */
export interface SyncDoc { shelf: Album[]; wishlist: Wish[] }

const WISHLIST_MAX = 500;

/** Fields the app fills in by itself: carried along, but never an "edit" (so they can't undo a removal). */
const APP_FIELDS = ["originalYear", "metaAt"] as const;

/** What the person set, as a comparable string. A label going from none to one is the lookup filling it in. */
function userView(a: Album, ignoreLabels: boolean): string {
  const { artist, title, year, labels, catalogNos, format, discs, dateAdded } = a;
  const wishedAt = (a as Partial<Wish>).wishedAt ?? null;
  return JSON.stringify([artist, title, year, ignoreLabels ? null : labels, catalogNos, format, discs, dateAdded, wishedAt]);
}

/** Did the person change `now` since `then`? Background lookups (year, meta time, a filled-in label) don't count. */
export function changedByUser(then: Album, now: Album): boolean {
  return userView(then, then.labels.length === 0) !== userView(now, then.labels.length === 0);
}

/** Both sides hold it: take the side the person changed; if both did, the other's fields with this device's on top. */
function pickBoth<T extends Album>(base: T | undefined, local: T, remote: T): T {
  const lc = !base || changedByUser(base, local);
  const rc = !base || changedByUser(base, remote);
  // Neither side changed it (only lookups differ): keep the synced copy, so two devices don't take turns uploading
  // their own lookup times forever. A side the person changed wins; both changed: theirs, then this device's on top.
  const chosen = lc && !rc ? local : rc && !lc ? remote : lc && rc ? { ...remote, ...local } : remote;
  // App-filled fields: keep whichever side has them, so neither device repeats the lookup.
  const out = { ...chosen } as unknown as Record<string, unknown>;
  if ((out.labels as string[]).length === 0) out.labels = local.labels.length ? local.labels : remote.labels; // a lookup's fill
  for (const f of APP_FIELDS) {
    if (out[f] === undefined) {
      const v = (local as Record<string, unknown>)[f] ?? (remote as Record<string, unknown>)[f];
      if (v !== undefined) out[f] = v;
    }
  }
  return out as T;
}

/** One list, three ways: additions on either side kept, removals honoured unless the other side edited it. */
function mergeList<T extends Album>(base: T[], local: T[], remote: T[], key: (a: T) => string): T[] {
  const b = new Map(base.map((a) => [key(a), a]));
  const l = new Map(local.map((a) => [key(a), a]));
  const r = new Map(remote.map((a) => [key(a), a]));
  const out: T[] = [];
  const seen = new Set<string>();
  for (const k of [...l.keys(), ...r.keys()]) {
    if (seen.has(k)) continue;
    seen.add(k);
    const bv = b.get(k);
    const lv = l.get(k);
    const rv = r.get(k);
    if (lv && rv) out.push(pickBoth(bv, lv, rv));
    else if (lv) { if (!bv || changedByUser(bv, lv)) out.push(lv); } // new here, or the other side removed it
    else if (rv) { if (!bv || changedByUser(bv, rv)) out.push(rv); }
  }
  return out;
}

const wishKey = (w: Album) => albumKey(w.artist, w.title);

/**
 * Merge this device's lists with the synced copy, given the last copy both agreed on (`base`; null on a first link,
 * which makes it a union). Shelf records are matched by id (two pressings both stay), wishes by artist and title.
 * Then the store's rules: a search copy of a Discogs album goes, a shelf album leaves the wishlist, ≤ 500 wishes.
 */
export function merge3(base: SyncDoc | null, local: SyncDoc, remote: SyncDoc): SyncDoc {
  const b = base ?? { shelf: [], wishlist: [] };
  let shelf = mergeList(b.shelf, local.shelf, remote.shelf, (a) => a.id);
  const fromDiscogs = new Set(shelf.filter((a) => a.id.startsWith("discogs:")).map(wishKey));
  shelf = shelf.filter((a) => !(a.id.startsWith("deezer:") && fromDiscogs.has(wishKey(a))));
  const owned = new Set(shelf.map(wishKey));
  let wishlist = mergeList(b.wishlist, local.wishlist, remote.wishlist, wishKey).filter((w) => !owned.has(wishKey(w)));
  if (wishlist.length > WISHLIST_MAX) {
    const keep = new Set([...wishlist].sort((x, y) => y.wishedAt.localeCompare(x.wishedAt)).slice(0, WISHLIST_MAX));
    wishlist = wishlist.filter((w) => keep.has(w));
  }
  return { shelf, wishlist };
}

/** Same records in both, whatever the order (every field compared). */
export function sameDoc(x: SyncDoc, y: SyncDoc): boolean {
  const norm = (list: Album[], key: (a: Album) => string) =>
    JSON.stringify([...list].sort((p, q) => key(p).localeCompare(key(q))).map((a) => Object.entries(a).sort()));
  return norm(x.shelf, (a) => a.id) === norm(y.shelf, (a) => a.id) && norm(x.wishlist, wishKey) === norm(y.wishlist, wishKey);
}
