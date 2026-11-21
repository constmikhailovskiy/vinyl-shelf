import { useCallback, useEffect, useRef, useState } from "react";
import { inkFor } from "../../shared/normalize";
import type { Album, CoverInfo } from "../../shared/types";
import { fetchCover } from "./api";
import { coverColor, resolveCover, type CoverDeps } from "./covers";
import { createRateQueue } from "./queue";
import { fillMeta } from "./meta";
import { getCover, loadShelf, mergeAlbums, onShelfChange, patchAlbum, removeAlbum, saveShelf, setCover } from "./store";


// About 4 lookups a second: a 150-record import fills in within a minute, well under Deezer's limits.
const lookups = createRateQueue(250);
/** The one rate-limited cover lookup shared by your shelf and any shared shelf you open. */
export const coverDeps: CoverDeps = { cover: (artist, title) => lookups(() => fetchCover(artist, title)), now: () => new Date() };

/** Resolves and colours one album's cover; `store` saves it. Throws when a source failed (nothing stored). */
export async function findCoverWith(
  album: Album, cached: CoverInfo | undefined, store: (c: CoverInfo) => Promise<unknown>,
): Promise<CoverInfo> {
  let cover = await resolveCover(album, coverDeps, cached);
  if (cover === cached) return cover;
  if (cover.url) {
    const color = await coverColor(cover.url);
    if (color) cover = { ...cover, color, ink: inkFor(color) };
  }
  await store(cover);
  return cover;
}

const findCover = (album: Album, cached: CoverInfo | undefined) => findCoverWith(album, cached, (c) => setCover(album.id, c));

/** The shelf plus covers, resolved one by one in the background and kept in IndexedDB. */
export function useShelf() {
  const [albums, setAlbums] = useState<Album[]>([]);
  const [covers, setCovers] = useState<Record<string, CoverInfo>>({});
  const [loaded, setLoaded] = useState(false);
  const [attempted, setAttempted] = useState<Set<string>>(new Set());
  const markAttempted = (id: string) => setAttempted((s) => new Set(s).add(id));
  const run = useRef(0);
  // Bumped after an import: the loop below reloads the shelf and looks up covers for what's new.
  const [version, setVersion] = useState(0);
  const patched = (id: string, patch: Partial<Album>) => setAlbums((list) => list.map((a) => (a.id === id ? { ...a, ...patch } : a)));

  useEffect(() => {
    const token = ++run.current;
    (async () => {
      const shelf = await loadShelf();
      if (token !== run.current) return;
      setAlbums(shelf);
      setLoaded(true);
      // Original years and missing labels: their own slower lane, alongside the covers.
      void fillMeta(shelf, patchAlbum, patched, () => token === run.current);
      for (const album of shelf) {
        if (token !== run.current) return;
        const cached = await getCover(album.id);
        if (cached) setCovers((c) => ({ ...c, [album.id]: cached }));
        try {
          const cover = await findCover(album, cached);
          if (token === run.current) setCovers((c) => ({ ...c, [album.id]: cover }));
        } catch {
          // MusicBrainz busy or offline: leave it unresolved, the next visit tries again.
        }
        if (token === run.current) markAttempted(album.id);
      }
    })();
    return () => { run.current++; };
  }, [version]);

  const remove = useCallback(async (id: string) => setAlbums(await removeAlbum(id)), []);
  const add = useCallback(async (a: Album) => {
    const next = [...(await loadShelf()).filter((x) => x.id !== a.id), a];
    await saveShelf(next);
    setAlbums(next);
    // The background loop only walks the shelf it loaded, so look up the new album's cover here: in the background,
    // so the add is done (and can be undone) as soon as it's saved.
    void (async () => {
      try {
        const cover = await findCover(a, await getCover(a.id));
        setCovers((c) => ({ ...c, [a.id]: cover }));
      } catch {
        // A source failed; the next visit tries again.
      }
      markAttempted(a.id);
      await fillMeta([a], patchAlbum, patched);
    })();
  }, []);

  /** A Discogs collection merged in; says how many records were new and how many were already here. */
  const importAll = useCallback(async (incoming: Album[]) => {
    const before = await loadShelf();
    const had = new Set(before.map((a) => a.id));
    const ids = new Set(incoming.map((a) => a.id));
    const existing = [...ids].filter((id) => had.has(id)).length;
    await saveShelf(mergeAlbums(before, incoming));
    setVersion((v) => v + 1);
    return { added: ids.size - existing, existing };
  }, []);

  // Saves made elsewhere ("Got it" on a record page, "I own it" on the wishlist) show up without a reload.
  useEffect(() => onShelfChange(() => { loadShelf().then(setAlbums).catch(() => {}); }), []);

  const resolved = albums.filter((a) => attempted.has(a.id)).length;
  return { albums, covers, resolved, loaded, remove, add, importAll };
}
