import { useCallback, useEffect, useRef, useState } from "react";
import { inkFor } from "../../shared/normalize";
import type { Album, CoverInfo } from "../../shared/types";
import { fetchItunesArtwork } from "./api";
import { dominantColor, probeImage, resolveCover, type CoverDeps } from "./covers";
import { createMb } from "./mb";
import { getCover, loadShelf, removeAlbum, saveShelf, setCover } from "./store";

const mb = createMb();
const deps: CoverDeps = { mb, probe: probeImage, itunes: fetchItunesArtwork, now: () => new Date() };

/** Loads an image with CORS so its average colour can be read; null when blocked. */
function colorOf(url: string): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(dominantColor(img));
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/** The shelf plus covers, resolved one by one in the background and kept in IndexedDB. */
export function useShelf() {
  const [albums, setAlbums] = useState<Album[]>([]);
  const [covers, setCovers] = useState<Record<string, CoverInfo>>({});
  const [loaded, setLoaded] = useState(false);
  const [attempted, setAttempted] = useState<Set<string>>(new Set());
  const markAttempted = (id: string) => setAttempted((s) => new Set(s).add(id));
  const run = useRef(0);

  useEffect(() => {
    const token = ++run.current;
    (async () => {
      const shelf = await loadShelf();
      if (token !== run.current) return;
      setAlbums(shelf);
      setLoaded(true);
      for (const album of shelf) {
        if (token !== run.current) return;
        const cached = await getCover(album.id);
        if (cached) setCovers((c) => ({ ...c, [album.id]: cached }));
        try {
          let cover = await resolveCover(album, deps, cached);
          if (cover !== cached && cover.url) {
            const color = await colorOf(cover.url);
            if (color) cover = { ...cover, color, ink: inkFor(color) };
          }
          if (cover !== cached) await setCover(album.id, cover);
          if (token === run.current) setCovers((c) => ({ ...c, [album.id]: cover }));
        } catch {
          // MusicBrainz busy or offline: leave it unresolved, the next visit tries again.
        }
        if (token === run.current) markAttempted(album.id);
      }
    })();
    return () => { run.current++; };
  }, []);

  const remove = useCallback(async (id: string) => setAlbums(await removeAlbum(id)), []);
  const add = useCallback(async (a: Album) => {
    const next = [...(await loadShelf()).filter((x) => x.id !== a.id), a];
    await saveShelf(next);
    setAlbums(next);
  }, []);

  const resolved = albums.filter((a) => attempted.has(a.id)).length;
  return { albums, covers, resolved, loaded, remove, add };
}
