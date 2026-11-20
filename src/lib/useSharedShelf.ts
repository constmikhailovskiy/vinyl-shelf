import { useCallback, useEffect, useState } from "react";
import type { PublicShare } from "../../shared/types";
import { loadLiked, markGone, refreshLiked, removeLiked, saveLiked, type LikedShelf } from "./sharedStore";
import { fetchShare } from "./shares";

export type SharedStatus = "loading" | "ok" | "gone" | "missing" | "offline";

// One fetch per shelf per page session: the shelf, its record pages and back again never refetch. A reload does.
const session = new Map<string, PublicShare | null>();

const fromLiked = (l: LikedShelf): PublicShare =>
  ({ name: l.name, albums: l.albums, wishlist: l.wishlist ?? [], createdAt: l.savedAt, updatedAt: l.updatedAt });

/**
 * Someone's shared shelf, by link id. "gone": the link is unknown now but a liked copy exists (shown).
 * "missing": unknown and never liked. "offline": the server could not be reached; a liked copy is shown if there is one.
 */
export function useSharedShelf(id: string) {
  const [status, setStatus] = useState<SharedStatus>("loading");
  const [shelf, setShelf] = useState<PublicShare | null>(null);
  const [liked, setLiked] = useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      const saved = (await loadLiked()).find((l) => l.id === id) ?? null;
      let result: PublicShare | null | "offline";
      try {
        result = session.has(id) ? session.get(id)! : await fetchShare(id);
        session.set(id, result);
      } catch {
        result = "offline"; // not remembered: the next visit tries again
      }
      if (!live) return;
      setLiked(!!saved);
      if (result === "offline") {
        setShelf(saved ? fromLiked(saved) : null);
        setStatus("offline");
      } else if (result === null) {
        if (saved) { await markGone(id); setShelf(fromLiked(saved)); setStatus("gone"); }
        else setStatus("missing");
      } else {
        if (saved) await refreshLiked(id, result);
        setShelf(result);
        setStatus("ok");
      }
    })();
    return () => { live = false; };
  }, [id]);

  const toggleLiked = useCallback(async () => {
    if (!shelf) return;
    if (liked) { await removeLiked(id); setLiked(false); }
    else { await saveLiked(id, shelf); if (status === "gone") await markGone(id); setLiked(true); }
  }, [id, liked, shelf, status]);

  return { status, shelf, liked, toggleLiked };
}
