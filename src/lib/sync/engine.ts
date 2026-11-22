import { SyncOffline, SyncRejected, type SyncApi } from "./api";
import { decodeDoc, encodeDoc, SyncFormatError } from "./codec";
import { merge3, sameDoc } from "./merge";
import type { LocalStore, SyncState } from "./state";

/** "rejected": the copy was refused or unreadable for a reason retrying won't fix (too big, a bad format). */
export type SyncResult = "synced" | "unchanged" | "not-linked" | "offline" | "stopped" | "rejected" | "error";

export interface SyncDeps {
  store: LocalStore;
  api: SyncApi;
  state: { load(): Promise<SyncState | null>; save(s: SyncState): Promise<void>; clear(): Promise<void> };
  /** Only one sync at a time, across this device's tabs. */
  lock: <T>(fn: () => Promise<T>) => Promise<T>;
  now: () => Date;
}

const ATTEMPTS = 3;

/** One sync at a time within this tab (the fallback when the browser has no Web Locks). */
export function inTabLock() {
  let chain: Promise<unknown> = Promise.resolve();
  return <T>(fn: () => Promise<T>): Promise<T> => {
    const run = chain.then(fn, fn);
    chain = run.catch(() => {});
    return run;
  };
}

/** One sync at a time across every tab of this site in this browser (Web Locks), else within the tab. */
export function webLock(): <T>(fn: () => Promise<T>) => Promise<T> {
  const locks = typeof navigator !== "undefined" ? (navigator as Navigator & { locks?: LockManager }).locks : undefined;
  if (!locks) return inTabLock();
  return <T>(fn: () => Promise<T>) => locks.request("reshelved-sync", fn) as Promise<T>;
}

/**
 * Keeps this device's shelf and wishlist in step with the synced copy: read here, read there, merge against the last
 * agreed copy, write here (only if nothing changed meanwhile), write there (only over the rev it read), remember.
 */
export function createSyncEngine(d: SyncDeps) {
  async function once(): Promise<SyncResult> {
    const link = await d.state.load();
    if (!link) return "not-linked";
    let base = link.base; // the agreed copy; moves forward as this sync agrees on newer ones
    // Save against what is stored NOW: if the person unlinked (or joined another link) during this sync, its
    // result is dropped instead of bringing the old link back.
    const keep = async (patch: Partial<SyncState>): Promise<boolean> => {
      const cur = await d.state.load();
      if (!cur || cur.key !== link.key) return false;
      await d.state.save({ ...cur, ...patch });
      if (patch.base) base = patch.base;
      return true;
    };
    const fail = async (why: string, result: SyncResult): Promise<SyncResult> => {
      const cur = await d.state.load();
      if (cur) await d.state.save({ ...cur, lastError: why });
      return result;
    };
    try {
      for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
        const local = await d.store.read();
        const got = await d.api.get(link.key);
        if (!got) { await d.state.clear(); return "stopped"; } // stopped on another device: keep the records
        const remote = await decodeDoc(got.body);
        const merged = merge3(base, local, remote);
        const changedHere = !sameDoc(merged, local);
        if (changedHere && !(await d.store.writeIf(local, merged))) continue; // the person changed something: again
        // This device now holds everything the synced copy had: that copy is the agreed one, even if the upload below
        // fails. (Keeping the older base would read the other device's later removals as this device's additions.)
        if (changedHere && !(await keep({ rev: got.rev, base: remote }))) return "not-linked";
        let rev = got.rev;
        if (!sameDoc(merged, remote)) {
          const put = await d.api.put(link.key, got.rev, await encodeDoc(merged));
          if (!put.ok) continue; // another device wrote first: merge again
          rev = put.rev;
        }
        const changed = changedHere || rev !== got.rev;
        if (!(await keep({ rev, base: merged, lastSyncAt: d.now().toISOString(), lastError: null }))) return "not-linked";
        return changed ? "synced" : "unchanged";
      }
      return await fail("conflict", "error");
    } catch (e) {
      if (e instanceof SyncOffline) return fail("offline", "offline");
      if (e instanceof SyncRejected) return fail("rejected", "rejected");
      if (e instanceof SyncFormatError) return fail("format", "rejected");
      return fail(String(e), "error");
    }
  }
  return { sync: () => d.lock(once) };
}
