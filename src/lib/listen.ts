import type { Album } from "../../shared/types";

export interface ListenExact { apple: string | null; deezer: string | null }
export interface ListenLink { label: string; href: string; exact: boolean }

const NONE: ListenExact = { apple: null, deezer: null };

/** The album's own Apple Music and Deezer pages, from our Worker. Never throws: a failure means search links. */
export async function fetchListen(a: Pick<Album, "artist" | "title" | "deezerAlbumId">): Promise<ListenExact> {
  const q = new URLSearchParams({ artist: a.artist, title: a.title });
  if (a.deezerAlbumId !== undefined) q.set("deezerId", String(a.deezerAlbumId));
  try {
    const res = await fetch(`/api/listen?${q}`);
    if (!res.ok) return NONE;
    const body = (await res.json()) as Partial<ListenExact>;
    return { apple: body.apple ?? null, deezer: body.deezer ?? null };
  } catch {
    return NONE;
  }
}

// An exact link is used only if it really points at that service.
const onHost = (url: string | null, host: string) => {
  if (!url) return false;
  try { const u = new URL(url); return u.protocol === "https:" && u.hostname === host; } catch { return false; }
};

/**
 * Five places to listen, always in this order. Apple Music and Deezer link to the album itself when we found it;
 * otherwise, and for Spotify, YouTube Music and Bandcamp (no free lookup), they open a search for "artist title".
 */
export function listenLinks(a: Pick<Album, "artist" | "title">, exact: ListenExact): ListenLink[] {
  const q = encodeURIComponent(`${a.artist} ${a.title}`);
  const apple = onHost(exact.apple, "music.apple.com");
  const deezer = onHost(exact.deezer, "www.deezer.com");
  return [
    { label: "Apple Music", href: apple ? exact.apple! : `https://music.apple.com/search?term=${q}`, exact: apple },
    { label: "Spotify", href: `https://open.spotify.com/search/${q}`, exact: false },
    { label: "YouTube Music", href: `https://music.youtube.com/search?q=${q}`, exact: false },
    { label: "Deezer", href: deezer ? exact.deezer! : `https://www.deezer.com/search/${q}/album`, exact: deezer },
    { label: "Bandcamp", href: `https://bandcamp.com/search?q=${q}&item_type=a`, exact: false },
  ];
}
