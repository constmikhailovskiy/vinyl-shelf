import { get, set } from "idb-keyval";
import { sha256Hex } from "../../shared/hash";
import { ShareError } from "./shares";

/** A claim this browser made: only it holds the key that can undo it. */
export interface MyClaim { shareId: string; albumId: string; claimKey: string; at: string }

const MY_CLAIMS = "myClaims";
const MAX_AGE_MS = 60 * 24 * 60 * 60 * 1000;
const path = (shareId: string, albumId: string) => `/api/shares/${shareId}/claims/${albumId.replace(":", "-")}`;

async function all(): Promise<MyClaim[]> { return (await get<MyClaim[]>(MY_CLAIMS)) ?? []; }

export async function loadMyClaims(shareId: string): Promise<MyClaim[]> {
  return (await all()).filter((c) => c.shareId === shareId);
}
async function saveMyClaim(c: MyClaim): Promise<void> {
  await set(MY_CLAIMS, [...(await all()).filter((x) => !(x.shareId === c.shareId && x.albumId === c.albumId)), c]);
}
export async function dropMyClaim(shareId: string, albumId: string): Promise<void> {
  await set(MY_CLAIMS, (await all()).filter((x) => !(x.shareId === shareId && x.albumId === albumId)));
}

/** Which wishlist records are taken: album id → a short fingerprint of the claim's key hash. Throws ShareError. */
export async function fetchClaims(shareId: string): Promise<Record<string, string>> {
  let res: Response;
  try { res = await fetch(`/api/shares/${shareId}/claims`); } catch { throw new ShareError(0); }
  if (!res.ok) throw new ShareError(res.status);
  return ((await res.json()) as { claimed?: Record<string, string> }).claimed ?? {};
}

/** "I'll bring this". Throws ShareError(409) when someone got there first. */
export async function claim(shareId: string, albumId: string): Promise<{ claimKey: string }> {
  let res: Response;
  try {
    res = await fetch(path(shareId, albumId), { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  } catch { throw new ShareError(0); }
  if (!res.ok) throw new ShareError(res.status);
  const { claimKey } = (await res.json()) as { claimKey: string };
  await saveMyClaim({ shareId, albumId, claimKey, at: new Date().toISOString() });
  return { claimKey };
}

/** Undo: the key goes only in the Authorization header. A claim the server no longer has is simply forgotten. */
export async function unclaim(shareId: string, albumId: string): Promise<void> {
  const mineEntry = (await loadMyClaims(shareId)).find((c) => c.albumId === albumId);
  if (!mineEntry) return;
  let res: Response;
  try {
    res = await fetch(path(shareId, albumId), { method: "DELETE", headers: { authorization: `Bearer ${mineEntry.claimKey}` } });
  } catch { throw new ShareError(0); }
  if (!res.ok && res.status !== 404) throw new ShareError(res.status);
  await dropMyClaim(shareId, albumId);
}

/** Ours only if the server still lists this record with our key's fingerprint, and the claim is under 60 days old. */
export async function mine(entry: MyClaim, claimed: Record<string, string>): Promise<boolean> {
  if (Date.now() - new Date(entry.at).getTime() >= MAX_AGE_MS) return false;
  const fp = claimed[entry.albumId];
  return !!fp && fp === (await sha256Hex(entry.claimKey)).slice(0, 8);
}
