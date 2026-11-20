import { albumKey, stripEdition } from "../shared/normalize";

type FetchFn = (input: string) => Promise<Response>;

interface ItunesAlbum { artistName: string; collectionName: string; artworkUrl100?: string; collectionViewUrl?: string }


/** The matching album from the iTunes Search API (remasters and editions match the original), or null. */
async function findAlbum(artist: string, title: string, fetchFn: FetchFn): Promise<ItunesAlbum | null> {
  const term = encodeURIComponent(`${artist} ${title}`);
  const res = await fetchFn(`https://itunes.apple.com/search?entity=album&limit=10&term=${term}`);
  if (!res.ok) throw new Error(`iTunes ${res.status}`);
  const data = (await res.json()) as { results?: ItunesAlbum[] };
  const want = albumKey(artist, title);
  return (data.results ?? []).find((r) => albumKey(r.artistName, stripEdition(r.collectionName)) === want) ?? null;
}

/** 600px artwork from the iTunes Search API, or null. */
export async function findArtwork(artist: string, title: string, fetchFn: FetchFn = fetch): Promise<string | null> {
  const hit = await findAlbum(artist, title, fetchFn);
  return hit?.artworkUrl100 ? hit.artworkUrl100.replace("100x100bb", "600x600bb") : null;
}

/** The album's Apple Music page, without Apple's tracking parameter, or null. */
export async function findAppleMusicUrl(artist: string, title: string, fetchFn: FetchFn = fetch): Promise<string | null> {
  const hit = await findAlbum(artist, title, fetchFn);
  return hit?.collectionViewUrl ? hit.collectionViewUrl.replace(/\?.*$/, "") : null;
}
