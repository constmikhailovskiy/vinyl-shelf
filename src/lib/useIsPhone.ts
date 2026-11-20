import { useSyncExternalStore } from "react";

/** Phone = a viewport 640 px wide or narrower. Above that the site looks as on desktop. */
export const PHONE_QUERY = "(max-width: 640px)";

const query = () => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia(PHONE_QUERY) : null);

function subscribe(onChange: () => void) {
  const mq = query();
  if (!mq) return () => {};
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribe, () => query()?.matches ?? false, () => false);
}
