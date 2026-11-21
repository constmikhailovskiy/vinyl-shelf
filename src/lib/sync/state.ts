import { createStore, del, get, set } from "idb-keyval";
import { SHELF_CHANGED, SYNC_APPLIED, WISHLIST } from "../store";
import { WISHLIST_CHANGED } from "../wishlist";
import { sameDoc, type SyncDoc } from "./merge";

/** This device's link: the secret key, the rev and copy it last agreed on with the server (the merge base). */
export interface SyncState {
  key: string;
  rev: number;
  base: SyncDoc;
  linkedAt: string;
  lastSyncAt: string | null;
  lastError: string | null;
}

const SYNC = "sync";
const BACKUP = "syncBackup";

export const loadSync = async (): Promise<SyncState | null> => (await get<SyncState>(SYNC)) ?? null;
export const saveSync = (s: SyncState) => set(SYNC, s);
/** Unlink: forget the key and the base; the lists stay as they are. */
export const clearSync = () => del(SYNC);
/** This device's lists just before its first combine: a safety net (restorable by hand), not a feature. */
export const saveBackup = (doc: SyncDoc) => set(BACKUP, { ...doc, at: new Date().toISOString() });

/** A change the person made here (not one a sync wrote): what sets off the next sync. */
export function onLocalEdit(fn: () => void): () => void {
  window.addEventListener(SHELF_CHANGED, fn);
  window.addEventListener(WISHLIST_CHANGED, fn);
  return () => { window.removeEventListener(SHELF_CHANGED, fn); window.removeEventListener(WISHLIST_CHANGED, fn); };
}

// idb-keyval's own database and store, opened once more for a transaction over both keys.
const keyval = createStore("keyval-store", "keyval");

/** The shelf and the wishlist as stored. */
export interface LocalStore {
  read(): Promise<SyncDoc>;
  /** Write both lists in one transaction, only if they still equal `expected`; false means start over. */
  writeIf(expected: SyncDoc, next: SyncDoc): Promise<boolean>;
}

export const localStore: LocalStore = {
  async read() {
    const [shelf, wishlist] = await Promise.all([get("shelf"), get(WISHLIST)]);
    return { shelf: shelf ?? [], wishlist: wishlist ?? [] };
  },
  async writeIf(expected, next) {
    const wrote = await keyval("readwrite", (store) => new Promise<boolean>((resolve, reject) => {
      const shelfReq = store.get("shelf");
      shelfReq.onsuccess = () => {
        const wishReq = store.get(WISHLIST);
        wishReq.onsuccess = () => {
          try {
            const now = { shelf: shelfReq.result ?? [], wishlist: wishReq.result ?? [] };
            if (!sameDoc(now, expected)) return resolve(false); // changed since the read: start over
            store.put(next.shelf, "shelf");
            store.put(next.wishlist, WISHLIST);
            store.transaction.oncomplete = () => resolve(true);
            store.transaction.onerror = () => reject(store.transaction.error);
          } catch (e) { reject(e); }
        };
        wishReq.onerror = () => reject(wishReq.error);
      };
      shelfReq.onerror = () => reject(shelfReq.error);
    }));
    if (wrote) { try { window.dispatchEvent(new Event(SYNC_APPLIED)); } catch { /* not in a browser */ } }
    return wrote;
  },
};
