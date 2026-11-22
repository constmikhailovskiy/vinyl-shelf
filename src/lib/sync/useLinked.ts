import { useEffect, useState } from "react";
import { loadSync, type SyncState } from "./state";
import { useSync } from "./useSync";

/** This device's link (null when not linked, undefined while loading), read again whenever sync reports something. */
export function useLinked(): SyncState | null | undefined {
  const { status } = useSync();
  const [link, setLink] = useState<SyncState | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    loadSync().then((l) => { if (live) setLink(l); }).catch(() => { if (live) setLink(null); });
    return () => { live = false; };
  }, [status]);
  return link;
}
