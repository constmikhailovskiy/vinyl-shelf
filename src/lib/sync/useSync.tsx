import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { syncApi } from "./api";
import { createSyncEngine, webLock } from "./engine";
import { createSyncRunner, type SyncStatus } from "./runner";
import { clearSync, loadSync, localStore, saveSync } from "./state";

export interface SyncContext { status: SyncStatus; syncNow(): Promise<void> }

/** The sync status for any page; "idle" (and a no-op) outside the provider, as in most tests. */
export const SyncStatusContext = createContext<SyncContext>({ status: "idle", syncNow: async () => {} });

export const useSync = () => useContext(SyncStatusContext);

/** The engine every page shares: this device's lists, the Worker, one sync at a time across tabs. */
export const deviceEngine = createSyncEngine({
  store: localStore,
  api: syncApi,
  state: { load: loadSync, save: saveSync, clear: clearSync },
  lock: webLock(),
  now: () => new Date(),
});

/** Runs sync for the whole app (mounted once, at the root). */
export function SyncProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SyncStatus>("idle");
  const runner = useMemo(() => createSyncRunner(deviceEngine, setStatus), []);
  useEffect(() => runner.start(), [runner]);
  const value = useMemo(() => ({ status, syncNow: runner.syncNow }), [status, runner]);
  return <SyncStatusContext.Provider value={value}>{children}</SyncStatusContext.Provider>;
}
