import type { Album, AlbumInfo, Details, FactsData, Rec, SearchAlbum, Section } from "../../shared/types";

async function section<T>(url: string): Promise<Section<T>> {
  try {
    const res = await fetch(url);
    if (!res.ok && res.status !== 200) return { status: "error" };
    return (await res.json()) as Section<T>;
  } catch {
    return { status: "error" };
  }
}

const q = (artist: string, title: string) => new URLSearchParams({ artist, title }).toString();

export const fetchDetails = (releaseId: number) => section<Details>(`/api/details/${releaseId}`);
export const fetchFacts = (artist: string, title: string) => section<FactsData>(`/api/facts?${q(artist, title)}`);
export const fetchRecs = (artist: string, title: string) => section<{ recs: Rec[] }>(`/api/recs?${q(artist, title)}`);

/**
 * A cover from our Worker (Deezer, then iTunes; neither can be called from the browser directly).
 * `null` means both answered without a match; a failed lookup throws, so it is not remembered as a miss.
 */
export async function fetchCover(artist: string, title: string): Promise<string | null> {
  const res = await fetch(`/api/cover?${q(artist, title)}`);
  if (!res.ok) throw new Error(`cover lookup ${res.status}`);
  return ((await res.json()) as { url: string | null }).url;
}

export interface Meta { originalYear: number | null; label: string | null }

/** Original release year and (when `wantLabel`) a label, via our Worker from MusicBrainz/Deezer. Throws on failure. */
export async function fetchMeta(a: Pick<Album, "artist" | "title" | "deezerAlbumId">, wantLabel: boolean): Promise<Meta> {
  const p = new URLSearchParams({ artist: a.artist, title: a.title });
  if (wantLabel) p.set("label", "1");
  if (wantLabel && a.deezerAlbumId) p.set("deezer", String(a.deezerAlbumId));
  const res = await fetch(`/api/meta?${p}`);
  if (!res.ok) throw new Error(`meta lookup ${res.status}`);
  return (await res.json()) as Meta;
}

/** One Deezer album by id (a suggestion's page opened by link or reload); null when Deezer has none. */
export async function fetchAlbum(deezerId: string): Promise<Album | null> {
  return (await fetchAlbumInfo(deezerId))?.album ?? null;
}

/** The same, with what Deezer's album page adds (track count, length): for a search result's details. */
export async function fetchAlbumInfo(deezerId: string): Promise<AlbumInfo | null> {
  const res = await fetch(`/api/album/${encodeURIComponent(deezerId)}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`album lookup ${res.status}`);
  const body = (await res.json()) as AlbumInfo | { album: null };
  return body.album ? (body as AlbumInfo) : null;
}

/** Albums to add to the shelf, from Deezer via our Worker. Throws when the search fails. */
export async function searchAlbums(query: string): Promise<SearchAlbum[]> {
  const res = await fetch(`/api/search?${new URLSearchParams({ q: query })}`);
  if (!res.ok) throw new Error(`search ${res.status}`);
  return ((await res.json()) as { albums: SearchAlbum[] }).albums;
}
