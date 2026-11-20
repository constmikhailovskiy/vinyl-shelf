/** Small per-browser preferences in localStorage; private mode or blocked storage falls back quietly. */
export function readPref<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return allowed.includes(v as T) ? (v as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writePref(key: string, v: string) {
  try { localStorage.setItem(key, v); } catch { /* private mode: keep in memory only */ }
}

export const PHONE_VIEWS = ["crate", "spines", "grid"] as const;
export const readPhoneView = () => readPref("vs:view:phone", PHONE_VIEWS, "crate");
