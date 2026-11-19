import { albumKey, stripEdition } from "../shared/normalize";
import type { Album } from "../shared/types";
import type { FetchFn } from "./http";

const API = "https://api.deezer.com";

interface DzAlbum {
  id: number;
  title: string;
  record_type?: string;
  cover_xl?: string;
  artist?: { name: string };
}

async function search(q: string, fetchFn: FetchFn): Promise<DzAlbum[]> {
  const res = await fetchFn(`${API}/search/album?q=${encodeURIComponent(q)}&limit=10`);
  if (!res.ok) throw new Error(`Deezer ${res.status}`);
  const body = (await res.json()) as { data?: DzAlbum[]; error?: { message?: string } };
  // Deezer reports quota and other errors with HTTP 200 and an `error` object.
  if (body.error) throw new Error(`Deezer: ${body.error.message ?? "error"}`);
  return body.data ?? [];
}

const quoteless = (s: string) => s.replace(/"/g, " ");

/** The 1000px Deezer cover for this album, or null when Deezer has no matching album. */
export async function findDeezerCover(artist: string, title: string, fetchFn: FetchFn): Promise<string | null> {
  const want = albumKey(artist, stripEdition(title));
  const match = (list: DzAlbum[]) =>
    list.find((a) => a.cover_xl && albumKey(a.artist?.name ?? "", stripEdition(a.title)) === want);
  const strict = match(await search(`artist:"${quoteless(artist)}" album:"${quoteless(title)}"`, fetchFn));
  if (strict) return strict.cover_xl!;
  const loose = match(await search(`${artist} ${title}`, fetchFn));
  return loose?.cover_xl ?? null;
}

const FORMAT: Record<string, string> = { album: "Album", ep: "EP", single: "Single", compile: "Compilation" };

/** Albums for "add to shelf". Remasters and deluxe editions of one album are folded into the first hit. */
export async function searchDeezer(q: string, fetchFn: FetchFn): Promise<Album[]> {
  const seen = new Set<string>();
  const out: Album[] = [];
  for (const a of await search(q, fetchFn)) {
    const artist = a.artist?.name ?? "";
    const key = albumKey(artist, stripEdition(a.title));
    if (!artist || seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: `deezer:${a.id}`,
      artist,
      title: a.title,
      year: null,
      labels: [],
      catalogNos: [],
      format: FORMAT[a.record_type ?? "album"] ?? "Album",
      discs: 1,
      dateAdded: null,
      deezerAlbumId: a.id,
    });
  }
  return out;
}
