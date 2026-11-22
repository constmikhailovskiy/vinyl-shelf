/** The server couldn't be reached, or answered with a passing failure (rate limit, 5xx): try again later. */
export class SyncOffline extends Error {}
/** The server refused for a reason retrying won't fix (too big, a bad key): say so instead of "offline". */
export class SyncRejected extends Error {}

const auth = (key: string) => ({ authorization: `Bearer ${key}` });

async function call(url: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try { res = await fetch(url, init); } catch (e) { throw new SyncOffline(String(e)); }
  if (res.status === 429 || res.status >= 500) throw new SyncOffline(`sync ${res.status}`);
  return res;
}

/** The Worker's sync routes. The key only ever travels in the Authorization header. */
export const syncApi = {
  /** The synced copy and its rev, or null when there is none (never made, or stopped everywhere). */
  async get(key: string): Promise<{ rev: number; body: string } | null> {
    const res = await call("/api/sync", { headers: auth(key) });
    if (res.status === 404) {
      // Only the sync route saying "no copy for this key" means stopped; any other 404 (a deploy without the route)
      // is a passing failure, or every linked device would unlink itself.
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      if (body?.error === "none") return null;
      throw new SyncOffline("sync 404");
    }
    if (!res.ok) throw new SyncRejected(`sync ${res.status}`);
    return { rev: Number(res.headers.get("x-sync-rev")), body: await res.text() };
  },
  /** Write over `rev` (0 creates). A conflict answers with the rev to merge against. */
  async put(key: string, rev: number, body: string): Promise<{ ok: true; rev: number } | { ok: false; rev: number }> {
    const res = await call("/api/sync", { method: "PUT", headers: { ...auth(key), "if-match": String(rev), "content-type": "text/plain" }, body });
    if (res.status === 409) return { ok: false, rev: ((await res.json()) as { rev: number }).rev };
    if (!res.ok) throw new SyncRejected(`sync ${res.status}`);
    return { ok: true, rev: ((await res.json()) as { rev: number }).rev };
  },
  /** "Stop syncing everywhere". */
  async remove(key: string): Promise<void> {
    await call("/api/sync", { method: "DELETE", headers: auth(key) });
  },
  /** A 10-minute, single-use code another device can type. */
  async code(key: string): Promise<{ code: string; expiresAt: string }> {
    const res = await call("/api/sync/codes", { method: "POST", headers: auth(key) });
    if (!res.ok) throw new SyncRejected(`codes ${res.status}`);
    return (await res.json()) as { code: string; expiresAt: string };
  },
  /** The key behind a typed code, or null when the code is wrong or has expired. */
  async join(code: string): Promise<string | null> {
    const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const res = await call("/api/sync/join", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: clean }) });
    if (res.status === 404 || res.status === 415) return null;
    if (!res.ok) throw new SyncOffline(`join ${res.status}`);
    return ((await res.json()) as { key: string }).key;
  },
};
export type SyncApi = typeof syncApi;
