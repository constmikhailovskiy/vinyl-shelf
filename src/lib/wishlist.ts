import { get, set } from "idb-keyval";
import { albumKey } from "../../shared/normalize";
import type { Album } from "../../shared/types";
import { loadShelf, saveShelf, WISHLIST, type StoredWish } from "./store";

/** A record you'd love to receive as a present. Never on the shelf, never counted with it. */
export type Wish = StoredWish;

const MAX = 500;
const key = (a: Pick<Album, "artist" | "title">) => albumKey(a.artist, a.title);

/** Newest wished first. */
export async function loadWishlist(): Promise<Wish[]> {
  const list = (await get<Wish[]>(WISHLIST)) ?? [];
  return [...list].sort((a, b) => b.wishedAt.localeCompare(a.wishedAt));
}

/** Matched by artist and title, so another edition of a wished or owned record counts as the same record. */
export const isWished = (list: Wish[], a: Pick<Album, "artist" | "title">) => list.some((w) => key(w) === key(a));

export async function addWish(a: Album): Promise<"added" | "owned" | "wished" | "full"> {
  if ((await loadShelf()).some((s) => key(s) === key(a))) return "owned";
  const list = (await get<Wish[]>(WISHLIST)) ?? [];
  if (isWished(list, a)) return "wished";
  if (list.length >= MAX) return "full";
  await set(WISHLIST, [...list, { ...a, wishedAt: new Date().toISOString() }]);
  return "added";
}

export async function removeWish(id: string): Promise<void> {
  await set(WISHLIST, ((await get<Wish[]>(WISHLIST)) ?? []).filter((w) => w.id !== id));
}

/** "Got it": the record goes onto the shelf, dated today; saveShelf takes it off the wishlist. */
export async function takeWish(id: string): Promise<void> {
  const wish = ((await get<Wish[]>(WISHLIST)) ?? []).find((w) => w.id === id);
  if (!wish) return;
  const { wishedAt: _wishedAt, ...album } = wish;
  const shelf = await loadShelf();
  await saveShelf([...shelf.filter((a) => a.id !== id), { ...album, dateAdded: new Date().toISOString() }]);
}
