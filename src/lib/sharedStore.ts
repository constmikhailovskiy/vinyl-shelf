import { del, get, set } from "idb-keyval";
import type { PublicShare, SharedAlbum } from "../../shared/types";

/** The share this browser created. The owner key proves it is ours; it never leaves this browser except to our API. */
export interface MyShare { id: string; ownerKey: string; name: string; createdAt: string; updatedAt: string }

/** A shelf someone shared with us, saved with its last copy so it still opens when the link is gone. */
export interface LikedShelf {
  id: string; name: string; count: number; updatedAt: string; savedAt: string; albums: SharedAlbum[]; gone?: true;
  /** Older saved copies have none. */
  wishlist?: SharedAlbum[];
}

const MY_SHARE = "myShare";
const LIKED = "liked";

export const loadMyShare = async (): Promise<MyShare | null> => (await get<MyShare>(MY_SHARE)) ?? null;
export const saveMyShare = (s: MyShare) => set(MY_SHARE, s);
export const clearMyShare = () => del(MY_SHARE);

const readLiked = async () => (await get<LikedShelf[]>(LIKED)) ?? [];
const fromShare = (id: string, s: PublicShare, savedAt: string): LikedShelf =>
  ({ id, name: s.name, count: s.albums.length, updatedAt: s.updatedAt, savedAt, albums: s.albums, wishlist: s.wishlist ?? [] });

/** Newest saved first. */
export async function loadLiked(): Promise<LikedShelf[]> {
  return [...(await readLiked())].sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export async function saveLiked(id: string, share: PublicShare): Promise<void> {
  const list = await readLiked();
  const old = list.find((l) => l.id === id);
  const entry = fromShare(id, share, old?.savedAt ?? new Date().toISOString());
  await set(LIKED, [...list.filter((l) => l.id !== id), entry]);
}

/** Updates the saved copy of a shelf that is already liked; does nothing otherwise. */
export async function refreshLiked(id: string, share: PublicShare): Promise<void> {
  const list = await readLiked();
  const old = list.find((l) => l.id === id);
  if (!old) return;
  await set(LIKED, list.map((l) => (l.id === id ? fromShare(id, share, old.savedAt) : l)));
}

export async function markGone(id: string): Promise<void> {
  const list = await readLiked();
  await set(LIKED, list.map((l) => (l.id === id ? { ...l, gone: true as const } : l)));
}

export async function removeLiked(id: string): Promise<void> {
  await set(LIKED, (await readLiked()).filter((l) => l.id !== id));
}
