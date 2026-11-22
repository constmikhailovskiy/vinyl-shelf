import { SyncOffline, type SyncApi } from "../../src/lib/sync/api";
import { sameDoc, type SyncDoc } from "../../src/lib/sync/merge";
import type { LocalStore, SyncState } from "../../src/lib/sync/state";

/** One server's sync copies, in memory, with the same compare-and-set as the Worker. */
export function fakeServer() {
  const docs = new Map<string, { rev: number; body: string }>();
  const log: string[] = [];
  let offline = false;
  let beforePut: (() => void) | null = null;
  const api: SyncApi = {
    async get(key) { log.push("get"); if (offline) throw new SyncOffline("off"); return docs.get(key) ?? null; },
    async put(key, rev, body) {
      log.push("put");
      beforePut?.(); // a test's hook runs first: it may land another device's write, or cut the network
      if (offline) throw new SyncOffline("off");
      const cur = docs.get(key);
      if ((cur?.rev ?? 0) !== rev) return { ok: false, rev: cur?.rev ?? 0 };
      docs.set(key, { rev: rev + 1, body });
      return { ok: true, rev: rev + 1 };
    },
    async remove(key) { docs.delete(key); },
    async code() { return { code: "ABCDEFGH", expiresAt: "x" }; },
    async join() { return null; },
  };
  return { api, docs, log, setOffline: (v: boolean) => { offline = v; }, onBeforePut: (f: (() => void) | null) => { beforePut = f; } };
}

/** One device: its lists and its link, in memory. `afterRead` lets a test land an edit in the middle of a sync. */
export function fakeDevice(doc: SyncDoc = { shelf: [], wishlist: [] }, link: SyncState | null = null) {
  let lists: SyncDoc = structuredClone(doc);
  let state = link;
  let afterRead: (() => void) | null = null;
  const store: LocalStore = {
    async read() { const r = structuredClone(lists); const f = afterRead; afterRead = null; f?.(); return r; },
    async writeIf(expected, next) { if (!sameDoc(lists, expected)) return false; lists = structuredClone(next); return true; },
  };
  return {
    store,
    state: { load: async () => state, save: async (s: SyncState) => { state = s; }, clear: async () => { state = null; } },
    lists: () => lists,
    link: () => state,
    edit: (f: (d: SyncDoc) => SyncDoc) => { lists = f(structuredClone(lists)); },
    onNextRead: (f: () => void) => { afterRead = f; },
  };
}
