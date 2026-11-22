import { albumKey, stripEdition } from "../shared/normalize";
import type { Album, AlbumInfo, Candidate, SearchAlbum } from "../shared/types";
import type { FetchFn } from "./http";

const API = "https://api.deezer.com";

interface DzAlbum {
  id: number;
  title: string;
  record_type?: string;
  cover_xl?: string;
  cover_medium?: string;
  nb_tracks?: number;
  duration?: number;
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

/** The matching Deezer album: a strict artist/album search, then a looser one. `withCover`: only albums with a cover. */
async function findDeezerAlbum(artist: string, title: string, fetchFn: FetchFn, withCover: boolean): Promise<DzAlbum | null> {
  const want = albumKey(artist, stripEdition(title));
  const match = (list: DzAlbum[]) =>
    list.find((a) => (!withCover || a.cover_xl) && albumKey(a.artist?.name ?? "", stripEdition(a.title)) === want);
  const strict = match(await search(`artist:"${quoteless(artist)}" album:"${quoteless(title)}"`, fetchFn));
  if (strict) return strict;
  return match(await search(`${artist} ${title}`, fetchFn)) ?? null;
}

/** The 1000px Deezer cover for this album, or null when Deezer has no matching album. */
export async function findDeezerCover(artist: string, title: string, fetchFn: FetchFn): Promise<string | null> {
  return (await findDeezerAlbum(artist, title, fetchFn, true))?.cover_xl ?? null;
}

/** The label Deezer lists for one of its albums, or null. (Its date is that edition's, often a reissue: not used.) */
export async function deezerLabel(id: number, fetchFn: FetchFn): Promise<string | null> {
  const res = await fetchFn(`${API}/album/${id}`);
  if (!res.ok) throw new Error(`Deezer ${res.status}`);
  const label = ((await res.json()) as { label?: unknown }).label;
  return typeof label === "string" && label.trim() ? label.trim() : null;
}

/** One Deezer album as a record, or null when Deezer has none. Year left to /api/meta (Deezer dates an edition). */
export async function deezerAlbum(id: number, fetchFn: FetchFn): Promise<AlbumInfo | null> {
  const res = await fetchFn(`${API}/album/${id}`);
  if (!res.ok) throw new Error(`Deezer ${res.status}`);
  const a = (await res.json()) as DzAlbum & { label?: string; error?: unknown };
  if (a.error || !a.id || !a.artist?.name) return null;
  const album: Album = {
    id: `deezer:${a.id}`,
    artist: a.artist.name,
    title: a.title,
    year: null,
    labels: a.label?.trim() ? [a.label.trim()] : [],
    catalogNos: [],
    format: FORMAT[a.record_type ?? "album"] ?? "Album",
    discs: 1,
    dateAdded: null,
    deezerAlbumId: a.id,
  };
  return {
    album,
    ...(typeof a.nb_tracks === "number" ? { tracks: a.nb_tracks } : {}),
    ...(typeof a.duration === "number" ? { durationSec: a.duration } : {}),
  };
}

export const deezerAlbumUrl = (id: number | string) => `https://www.deezer.com/album/${id}`;

/** The album's Deezer page, or null when Deezer has no matching album. */
export async function findDeezerUrl(artist: string, title: string, fetchFn: FetchFn): Promise<string | null> {
  const hit = await findDeezerAlbum(artist, title, fetchFn, false);
  return hit ? deezerAlbumUrl(hit.id) : null;
}

const FORMAT: Record<string, string> = { album: "Album", ep: "EP", single: "Single", compile: "Compilation" };

/** Albums for "add to shelf". Remasters and deluxe editions of one album are folded into the first hit. */
export async function searchDeezer(q: string, fetchFn: FetchFn): Promise<SearchAlbum[]> {
  const seen = new Set<string>();
  const out: SearchAlbum[] = [];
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
      // Free with the search reply: a 250px cover and the track count, for the result rows.
      ...(a.cover_medium ? { cover: a.cover_medium } : {}),
      ...(typeof a.nb_tracks === "number" ? { tracks: a.nb_tracks } : {}),
    });
  }
  return out;
}

async function dz<T>(path: string, fetchFn: FetchFn): Promise<T[]> {
  const res = await fetchFn(`${API}${path}`);
  if (!res.ok) throw new Error(`Deezer ${res.status}`);
  const body = (await res.json()) as { data?: T[]; error?: { message?: string } };
  if (body.error) throw new Error(`Deezer: ${body.error.message ?? "error"}`);
  return body.data ?? [];
}

interface DzArtist { id: number; name: string }

/**
 * Albums by the 6 artists Deezer lists as related to this one (up to 5 albums each, singles and EPs left out,
 * editions folded): the candidates the model may recommend. No key needed. [] when Deezer has no such artist.
 */
export async function relatedCandidates(artist: string, fetchFn: FetchFn): Promise<Candidate[]> {
  const found = await dz<DzArtist>(`/search/artist?q=${encodeURIComponent(artist)}&limit=5`, fetchFn);
  const want = albumKey(artist, "");
  const seed = found.find((a) => albumKey(a.name, "") === want) ?? found[0];
  if (!seed) return [];
  const related = (await dz<DzArtist>(`/artist/${seed.id}/related?limit=6`, fetchFn)).slice(0, 6);
  const lists = await Promise.all(
    related.map(async (r) => ({ r, albums: await dz<DzAlbum>(`/artist/${r.id}/albums?limit=25`, fetchFn) })),
  );
  const seen = new Set<string>();
  const out: Candidate[] = [];
  for (const { r, albums } of lists) {
    let taken = 0;
    for (const a of albums) {
      if (taken === 5) break;
      if (a.record_type !== "album") continue;
      const title = stripEdition(a.title);
      const k = albumKey(r.name, title);
      if (seen.has(k)) continue;
      seen.add(k);
      taken++;
      out.push({ artist: r.name, title, ...(a.cover_xl ? { image: a.cover_xl } : {}) });
    }
  }
  return out;
}
