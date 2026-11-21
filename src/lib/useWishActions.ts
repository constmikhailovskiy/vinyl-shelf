import { useCallback, useEffect, useState } from "react";
import { albumKey } from "../../shared/normalize";
import type { Album, Rec } from "../../shared/types";
import { searchAlbums } from "./api";
import { onShelfChange } from "./store";
import { addWish, isWished, loadWishlist, onWishlistChange, type Wish } from "./wishlist";

/**
 * Wishing from anywhere: search results and suggestions (also on a friend's shared record page, into *your* wishlist).
 * Always on, even with an empty shelf. A suggestion is looked up on Deezer only when you tap "＋ Wish".
 */
/** A suggestion's album on Deezer (looked up on tap only), matched by artist and title; null with no match. */
export async function findRecAlbum(rec: Pick<Rec, "artist" | "title">): Promise<Album | null> {
  const want = albumKey(rec.artist, rec.title);
  return (await searchAlbums(`${rec.artist} ${rec.title}`)).find((a) => albumKey(a.artist, a.title) === want) ?? null;
}

export function useWishActions() {
  const [wishes, setWishes] = useState<Wish[]>([]);

  const reload = useCallback(async () => {
    setWishes(await loadWishlist());
  }, []);
  useEffect(() => {
    reload().catch(() => {});
    const offShelf = onShelfChange(() => { reload().catch(() => {}); }); // a record reaching the shelf leaves the wishlist
    const offWishes = onWishlistChange(() => { reload().catch(() => {}); }); // wishes added or removed on another part of the page
    return () => { offShelf(); offWishes(); };
  }, [reload]);

  const has = useCallback((a: { artist: string; title: string }) => isWished(wishes, a), [wishes]);

  const addAlbum = useCallback(async (a: Album) => {
    const r = await addWish(a);
    await reload();
    return r;
  }, [reload]);

  const addRec = useCallback(async (rec: Rec): Promise<"added" | "nomatch"> => {
    const found = await findRecAlbum(rec);
    if (!found) return "nomatch";
    await addAlbum(found);
    return "added";
  }, [addAlbum]);

  return { has, addAlbum, addRec };
}
