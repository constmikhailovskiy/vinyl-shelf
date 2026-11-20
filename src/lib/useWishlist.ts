import { useCallback, useEffect, useState } from "react";
import type { Album, CoverInfo } from "../../shared/types";
import { getCover, loadShelf, setCover } from "./store";
import { findCoverWith } from "./useShelf";
import { addWish, loadWishlist, removeWish, takeWish, type Wish } from "./wishlist";

/** The owner's wishlist with covers (same cover cache as the shelf: wishes have their own deezer: ids). */
export function useWishlist() {
  const [wishes, setWishes] = useState<Wish[]>([]);
  const [covers, setCovers] = useState<Record<string, CoverInfo>>({});
  const [shelfCount, setShelfCount] = useState(0);
  const [loaded, setLoaded] = useState(false);

  const reload = useCallback(async () => {
    const [list, shelf] = await Promise.all([loadWishlist(), loadShelf()]);
    setWishes(list);
    setShelfCount(shelf.length);
    setLoaded(true);
    return list;
  }, []);

  useEffect(() => {
    let live = true;
    (async () => {
      for (const w of await reload()) {
        if (!live) return;
        const cached = await getCover(w.id);
        if (cached) setCovers((c) => ({ ...c, [w.id]: cached }));
        try {
          const cover = await findCoverWith(w, cached, (c) => setCover(w.id, c));
          if (live) setCovers((c) => ({ ...c, [w.id]: cover }));
        } catch { /* a source failed: next visit */ }
      }
    })();
    return () => { live = false; };
  }, [reload]);

  return {
    wishes, covers, shelfCount, loaded,
    add: async (a: Album) => { const r = await addWish(a); await reload(); return r; },
    remove: async (id: string) => { await removeWish(id); await reload(); },
    take: async (id: string) => { await takeWish(id); },
    reload,
  };
}
