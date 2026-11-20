import { useEffect, useMemo, useState } from "react";
import { albumKey } from "../../shared/normalize";
import type { CoverInfo, SharedAlbum } from "../../shared/types";
import { getCoverByKey, setCoverByKey } from "./store";
import { findCoverWith } from "./useShelf";

/**
 * Covers for someone else's shelf. Cached under scover:<artist|title>, never cover:<id>: a shared album's id comes
 * from another person and could match one of yours with different details.
 */
export function useSharedCovers(albums: SharedAlbum[]): Record<string, CoverInfo> {
  const [covers, setCovers] = useState<Record<string, CoverInfo>>({});
  const ids = albums.map((a) => a.id).join("|");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const list = useMemo(() => albums, [ids]);

  useEffect(() => {
    let live = true;
    (async () => {
      for (const album of list) {
        if (!live) return;
        const key = `scover:${albumKey(album.artist, album.title)}`;
        const cached = await getCoverByKey(key);
        if (cached && live) setCovers((c) => ({ ...c, [album.id]: cached }));
        try {
          const cover = await findCoverWith(album, cached, (c) => setCoverByKey(key, c));
          if (live) setCovers((c) => ({ ...c, [album.id]: cover }));
        } catch {
          // A source failed: the next visit tries again.
        }
      }
    })();
    return () => { live = false; };
  }, [list]);

  return covers;
}
