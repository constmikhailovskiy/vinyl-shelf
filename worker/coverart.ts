import { albumKey, stripEdition } from "../shared/normalize";
import { USER_AGENT, type FetchFn } from "./http";

interface Credit { name: string; joinphrase?: string }
interface ReleaseGroup { id: string; title: string; "artist-credit"?: Credit[] }
interface CaaImage { front: boolean; image?: string; thumbnails?: Record<string, string | undefined> }

/** A value inside a quoted Lucene term: quotes and backslashes escaped. */
const term = (s: string) => `"${s.replace(/[\\"]/g, "\\$&")}"`;
const creditName = (c: Credit[] = []) => c.map((x) => x.name + (x.joinphrase ?? "")).join("");

/**
 * 500px front cover from the Cover Art Archive, found through a MusicBrainz release-group search, or null.
 * A free, open service meant for this (unlike Bandcamp, whose terms forbid scraping). Asked last, after Deezer and
 * iTunes miss. MusicBrainz wants an identifying User-Agent and about one request a second; hits are cached in KV.
 */
export async function findCoverArt(artist: string, title: string, fetchFn: FetchFn = fetch): Promise<string | null> {
  const query = encodeURIComponent(`artist:${term(artist)} AND releasegroup:${term(title)}`);
  const res = await fetchFn(`https://musicbrainz.org/ws/2/release-group/?query=${query}&limit=10&fmt=json`, {
    headers: { "user-agent": USER_AGENT, accept: "application/json" },
  });
  if (!res.ok) throw new Error(`MusicBrainz ${res.status}`);
  const data = (await res.json()) as { "release-groups"?: ReleaseGroup[] };
  const want = albumKey(artist, title);
  const group = (data["release-groups"] ?? []).find((g) => albumKey(creditName(g["artist-credit"]), stripEdition(g.title)) === want);
  if (!group) return null;

  const art = await fetchFn(`https://coverartarchive.org/release-group/${group.id}`, { headers: { "user-agent": USER_AGENT } });
  if (art.status === 404) return null; // the album is known, but nobody has uploaded its cover
  if (!art.ok) throw new Error(`Cover Art Archive ${art.status}`);
  const front = ((await art.json()) as { images?: CaaImage[] }).images?.find((i) => i.front);
  return front?.thumbnails?.["500"] ?? front?.image ?? null;
}
