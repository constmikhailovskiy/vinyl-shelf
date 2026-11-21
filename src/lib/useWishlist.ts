import { useCallback, useEffect, useRef, useState } from "react";
import type { Album, CoverInfo } from "../../shared/types";
import { fillMeta } from "./meta";
import { getCover, loadShelf, onShelfChange, setCover } from "./store";
import { findCoverWith } from "./useShelf";
import { addWish, importWishes, loadWishlist, onWishlistChange, patchWish, removeWish, takeWish, type Wish } from "./wishlist";

/** The owner's wishlist with covers (same cover cache as the shelf, keyed by the record's own id). */
export function useWishlist() {
  const [wishes, setWishes] = useState<Wish[]>([]);
  const [covers, setCovers] = useState<Record<string, CoverInfo>>({});
  const [shelfCount, setShelfCount] = useState(0);
  const [loaded, setLoaded] = useState(false);
  // Ids whose cover was already looked up, so a reload (an add, an import) only looks up the new ones.
  const asked = useRef(new Set<string>());

  const reload = useCallback(async () => {
    const [list, shelf] = await Promise.all([loadWishlist(), loadShelf()]);
    setWishes(list);
    setShelfCount(shelf.length);
    setLoaded(true);
    return list;
  }, []);

  // A save to the shelf can take records off the wishlist ("I own it", an import): show that straight away.
  useEffect(() => {
    void reload();
    const offShelf = onShelfChange(() => { void reload(); });
    const offWishes = onWishlistChange(() => { void reload(); }); // a ＋ Wish elsewhere on the page shows here too
    return () => { offShelf(); offWishes(); };
  }, [reload]);

  // Not cancelled on a re-run: each id is looked up once, and a lookup still running finishes its own record.
  useEffect(() => {
    const fresh = wishes.filter((w) => !asked.current.has(w.id));
    fresh.forEach((w) => asked.current.add(w.id));
    void (async () => {
      for (const w of fresh) {
        const cached = await getCover(w.id);
        if (cached) setCovers((c) => ({ ...c, [w.id]: cached }));
        try {
          const cover = await findCoverWith(w, cached, (c) => setCover(w.id, c));
          setCovers((c) => ({ ...c, [w.id]: cover }));
        } catch { asked.current.delete(w.id); /* a source failed: try again on the next reload */ }
      }
    })();
    void fillMeta(fresh, patchWish, (id, patch) => setWishes((list) => list.map((w) => (w.id === id ? { ...w, ...patch } : w))));
  }, [wishes]);

  return {
    wishes, covers, shelfCount, loaded,
    add: async (a: Album) => { const r = await addWish(a); await reload(); return r; },
    importAll: async (albums: Album[]) => { const r = await importWishes(albums); await reload(); return r; },
    remove: async (id: string) => { await removeWish(id); await reload(); },
    take: async (id: string) => { await takeWish(id); },
    reload,
  };
}
