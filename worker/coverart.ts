import { USER_AGENT, type FetchFn } from "./http";
import { findReleaseGroup } from "./musicbrainz";

interface CaaImage { front: boolean; image?: string; thumbnails?: Record<string, string | undefined> }

/**
 * 500px front cover from the Cover Art Archive, found through a MusicBrainz release-group search, or null.
 * A free, open service meant for this (unlike Bandcamp, whose terms forbid scraping). Asked last, after Deezer and
 * iTunes miss. MusicBrainz wants an identifying User-Agent and about one request a second; hits are cached in KV.
 */
export async function findCoverArt(artist: string, title: string, fetchFn: FetchFn = fetch): Promise<string | null> {
  const group = await findReleaseGroup(artist, title, fetchFn);
  if (!group) return null;
  const art = await fetchFn(`https://coverartarchive.org/release-group/${group.id}`, { headers: { "user-agent": USER_AGENT } });
  if (art.status === 404) return null; // the album is known, but nobody has uploaded its cover
  if (!art.ok) throw new Error(`Cover Art Archive ${art.status}`);
  const front = ((await art.json()) as { images?: CaaImage[] }).images?.find((i) => i.front);
  return front?.thumbnails?.["500"] ?? front?.image ?? null;
}
