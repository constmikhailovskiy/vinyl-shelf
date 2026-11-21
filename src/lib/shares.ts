import type { Album, PublicShare, SharedAlbum } from "../../shared/types";

export class ShareError extends Error {
  constructor(public status: number) { super(`share request failed (${status})`); }
}

const JSON_HEADERS = { "content-type": "application/json" };
const auth = (ownerKey: string) => ({ authorization: `Bearer ${ownerKey}` });

const cut = (s: string, n: number) => s.slice(0, n);
const cutList = (xs: string[]) => xs.slice(0, 10).map((x) => cut(x, 100));

/**
 * Only the shelf fields travel; anything else on an album stays in this browser. Free text from Discogs is trimmed
 * to the server's limits, so one odd box set can't make the whole shelf unshareable.
 */
export function toSharedAlbum(a: Album): SharedAlbum {
  const { id, year, dateAdded, discogsReleaseId, mbReleaseGroupId, deezerAlbumId, originalYear } = a;
  return {
    id, year, dateAdded,
    artist: cut(a.artist, 300),
    title: cut(a.title, 300),
    labels: cutList(a.labels),
    catalogNos: cutList(a.catalogNos),
    format: cut(a.format, 100),
    discs: Math.min(Math.max(a.discs, 1), 200),
    ...(discogsReleaseId !== undefined ? { discogsReleaseId } : {}),
    ...(mbReleaseGroupId !== undefined ? { mbReleaseGroupId } : {}),
    ...(deezerAlbumId !== undefined ? { deezerAlbumId } : {}),
    ...(originalYear !== undefined ? { originalYear } : {}),
  };
}

async function call<T>(url: string, init: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) throw new ShareError(res.status);
  return (res.status === 204 ? undefined : await res.json()) as T;
}

const body = (name: string, albums: Album[], wishlist: Album[]) =>
  JSON.stringify({ name, albums: albums.map(toSharedAlbum), wishlist: wishlist.map(toSharedAlbum) });

export const createShare = (name: string, albums: Album[], wishlist: Album[]) =>
  call<{ id: string; ownerKey: string }>("/api/shares", { method: "POST", headers: JSON_HEADERS, body: body(name, albums, wishlist) });

export const updateShare = (id: string, ownerKey: string, name: string, albums: Album[], wishlist: Album[]) =>
  call<{ updatedAt: string }>(`/api/shares/${id}`, {
    method: "PUT", headers: { ...JSON_HEADERS, ...auth(ownerKey) }, body: body(name, albums, wishlist),
  });

export const deleteShare = (id: string, ownerKey: string) =>
  call<void>(`/api/shares/${id}`, { method: "DELETE", headers: auth(ownerKey) });

/** The shared shelf, or null when the link is unknown or expired. Throws ShareError on other failures. */
export async function fetchShare(id: string): Promise<PublicShare | null> {
  try {
    return await call<PublicShare>(`/api/shares/${id}`, {});
  } catch (e) {
    if (e instanceof ShareError && e.status === 404) return null;
    if (e instanceof ShareError) throw e;
    throw new ShareError(0); // offline or the request never reached the server
  }
}

export const shareUrl = (id: string) => `${location.origin}/s/${id}`;

/** A share expires one year after its last create or update. */
export const expiresOn = (updatedAt: string) => new Date(new Date(updatedAt).getTime() + 365 * 24 * 60 * 60 * 1000);
