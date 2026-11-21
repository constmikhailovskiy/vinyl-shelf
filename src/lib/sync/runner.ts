import type { SyncResult } from "./engine";
import { onLocalEdit } from "./state";

/** How long after the person's last change the sync waits, so a burst of edits makes one upload. */
const AFTER_EDIT_MS = 3000;
/** While the server can't be reached (or a sync fails), try again this often. */
const RETRY_MS = 60_000;

export type SyncStatus = SyncResult | "syncing" | "idle";

/**
 * When to sync: at start, when the tab is visible again, when the device is back online, and 3 s after a change the
 * person made (never after a sync's own write). One sync at a time; a trigger during one runs one more afterwards.
 */
export function createSyncRunner(engine: { sync(): Promise<SyncResult> }, onStatus: (s: SyncStatus) => void = () => {}) {
  let running = false;
  let again = false;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  async function syncNow(): Promise<void> {
    if (running) { again = true; return; }
    running = true;
    clearTimeout(retry);
    onStatus("syncing");
    let result: SyncStatus;
    try {
      result = await engine.sync();
    } catch {
      result = "error";
    } finally {
      running = false;
    }
    onStatus(result);
    if ((result === "offline" || result === "error") && !stopped) retry = setTimeout(() => { void syncNow(); }, RETRY_MS);
    if (again) { again = false; await syncNow(); }
  }

  function start(): () => void {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onVisible = () => { if (document.visibilityState === "visible") void syncNow(); };
    const onOnline = () => { void syncNow(); };
    const offEdit = onLocalEdit(() => {
      clearTimeout(timer);
      timer = setTimeout(() => { void syncNow(); }, AFTER_EDIT_MS);
    });
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    void syncNow();
    stopped = false;
    return () => {
      stopped = true;
      clearTimeout(retry);
      clearTimeout(timer);
      offEdit();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
    };
  }

  return { start, syncNow };
}
