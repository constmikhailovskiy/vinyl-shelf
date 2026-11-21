import { useCallback, useEffect, useState } from "react";
import { albumKey } from "../../shared/normalize";
import type { Album, Rec } from "../../shared/types";
import { searchAlbums } from "./api";
import { onShelfChange } from "./store";
import { addWish, isWished, loadWishlist, type Wish } from "./wishlist";

/**
 * Wishing from anywhere: search results and suggestions (also on a friend's shared record page, into *your* wishlist).
 * Always on, even with an empty shelf. A suggestion is looked up on Deezer only when you tap "＋ Wish".
 */
export function useWishActions() {
  const [wishes, setWishes] = useState<Wish[]>([]);

  const reload = useCallback(async () => {
    setWishes(await loadWishlist());
  }, []);
  useEffect(() => {
    reload().catch(() => {});
    return onShelfChange(() => { reload().catch(() => {}); }); // a record reaching the shelf leaves the wishlist
  }, [reload]);

  const has = useCallback((a: { artist: string; title: string }) => isWished(wishes, a), [wishes]);

  const addAlbum = useCallback(async (a: Album) => {
    const r = await addWish(a);
    await reload();
    return r;
  }, [reload]);

  const addRec = useCallback(async (rec: Rec): Promise<"added" | "nomatch"> => {
    const want = albumKey(rec.artist, rec.title);
    const found = (await searchAlbums(`${rec.artist} ${rec.title}`)).find((a) => albumKey(a.artist, a.title) === want);
    if (!found) return "nomatch";
    await addAlbum(found);
    return "added";
  }, [addAlbum]);

  return { has, addAlbum, addRec };
}
