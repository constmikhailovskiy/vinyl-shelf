import { albumKey } from "../shared/normalize";

type FetchFn = (input: string) => Promise<Response>;

interface ItunesAlbum { artistName: string; collectionName: string; artworkUrl100?: string }

// "Heaven Or Las Vegas (Remastered)" and "[Deluxe Edition]" should still match the plain title.
const stripEdition = (title: string) => title.replace(/\s*[([][^)\]]*[)\]]\s*/g, " ").trim();

/** 600px artwork from the iTunes Search API, or null. */
export async function findArtwork(artist: string, title: string, fetchFn: FetchFn = fetch): Promise<string | null> {
  const term = encodeURIComponent(`${artist} ${title}`);
  const res = await fetchFn(`https://itunes.apple.com/search?entity=album&limit=10&term=${term}`);
  if (!res.ok) throw new Error(`iTunes ${res.status}`);
  const data = (await res.json()) as { results?: ItunesAlbum[] };
  const want = albumKey(artist, title);
  const hit = (data.results ?? []).find((r) => albumKey(r.artistName, stripEdition(r.collectionName)) === want);
  return hit?.artworkUrl100 ? hit.artworkUrl100.replace("100x100bb", "600x600bb") : null;
}
