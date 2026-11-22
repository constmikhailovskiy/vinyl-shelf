import { syncApi, type SyncApi } from "./api";
import { decodeDoc, encodeDoc } from "./codec";
import type { SyncResult } from "./engine";
import { merge3, type SyncDoc } from "./merge";
import { clearSync, loadSync, localStore, saveBackup, saveSync, type LocalStore, type SyncState } from "./state";

/** What joining would do, worked out before anything is written: the counts for the "Link and combine" question. */
export interface JoinPreview {
  key: string;
  here: number;
  there: number;
  combined: number;
  /** This device has nothing of its own: it links without asking. */
  empty: boolean;
  rev: number;
  remote: SyncDoc;
}

export interface LinkerDeps {
  store: LocalStore;
  api: SyncApi;
  state: { load(): Promise<SyncState | null>; save(s: SyncState): Promise<void>; clear(): Promise<void>; backup(d: SyncDoc): Promise<void> };
  now: () => Date;
  /** Run one sync (after joining, it uploads this device's records). */
  sync: () => Promise<SyncResult>;
}

const count = (d: SyncDoc) => d.shelf.length + d.wishlist.length;

/** 32 random bytes, base64url: the secret that links devices. */
function newKey(): string {
  let bin = "";
  for (const b of crypto.getRandomValues(new Uint8Array(32))) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function createLinker(d: LinkerDeps) {
  return {
    /**
     * "Link a device": on an unlinked device, make a key and upload this device's lists; then a fresh 10-minute code
     * and the QR address (the key after #, which browsers never send to the server).
     */
    async startLink(origin: string): Promise<{ code: string; expiresAt: string; url: string }> {
      let link = await d.state.load();
      if (!link) {
        const key = newKey();
        const local = await d.store.read();
        const put = await d.api.put(key, 0, await encodeDoc(local));
        if (!put.ok) throw new Error("couldn't create the synced copy");
        const at = d.now().toISOString();
        link = { key, rev: put.rev, base: local, linkedAt: at, lastSyncAt: at, lastError: null };
        await d.state.save(link);
      }
      const { code, expiresAt } = await d.api.code(link.key);
      return { code, expiresAt, url: `${origin}/link#k=${link.key}` };
    },

    /** The key behind a code (or from a QR), and what combining would give. Writes nothing, here or there. */
    async previewJoin(from: { code: string } | { key: string }): Promise<JoinPreview | "bad-code"> {
      const key = "key" in from ? from.key : await d.api.join(from.code);
      if (!key) return "bad-code";
      const got = await d.api.get(key);
      if (!got) return "bad-code";
      const remote = await decodeDoc(got.body);
      const local = await d.store.read();
      return { key, here: count(local), there: count(remote), combined: count(merge3(null, local, remote)), empty: count(local) === 0, rev: got.rev, remote };
    },

    /**
     * "Link and combine": back up this device's lists, write the union here, link, then sync, which uploads what this
     * device brought. The agreed copy (base) is the other device's, so this device's additions read as new.
     */
    async confirmJoin(p: JoinPreview): Promise<void> {
      for (;;) {
        const local = await d.store.read();
        if (count(local) > 0) await d.state.backup(local);
        if (await d.store.writeIf(local, merge3(null, local, p.remote))) break; // changed meanwhile: work it out again
      }
      const at = d.now().toISOString();
      await d.state.save({ key: p.key, rev: p.rev, base: p.remote, linkedAt: at, lastSyncAt: null, lastError: null });
      await d.sync();
    },

    /** Forget the key here; this device keeps its records, the others carry on. */
    async unlink(): Promise<void> {
      await d.state.clear();
    },

    /** Delete the synced copy; every other device unlinks itself on its next sync, keeping its records. */
    async stopEverywhere(): Promise<void> {
      const link = await d.state.load();
      if (link) await d.api.remove(link.key);
      await d.state.clear();
    },
  };
}

/** A scanned QR opens /link#k=<key>: take the key, and wipe it from the address bar before anything else. */
export function readKeyFromHash(): string | null {
  const m = /^#k=([A-Za-z0-9_-]{43})$/.exec(window.location.hash);
  if (!m) return null;
  window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  return m[1]!;
}

// The key from a scanned QR, held once it's read: React may render the page twice (StrictMode), and the address
// bar is wiped on the first read.
let launch: string | null = null;
/** The key a scanned QR brought, read (and wiped from the address) synchronously on first use. */
export function takeLaunchKey(): string | null {
  const fresh = readKeyFromHash();
  if (fresh) launch = fresh;
  return launch;
}
/** The QR's key has been acted on. */
export function forgetLaunchKey(): void { launch = null; }

/** The linker for this device (the app's real store, server and engine). */
export async function deviceLinker() {
  const { deviceEngine } = await import("./useSync");
  return createLinker({
    store: localStore,
    api: syncApi,
    state: { load: loadSync, save: saveSync, clear: clearSync, backup: saveBackup },
    now: () => new Date(),
    sync: deviceEngine.sync,
  });
}
