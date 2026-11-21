import { albumKey, stripEdition } from "../shared/normalize";
import { USER_AGENT, type FetchFn } from "./http";

interface Credit { name: string; joinphrase?: string }
export interface ReleaseGroup {
  id: string;
  title: string;
  "primary-type"?: string;
  "first-release-date"?: string;
  "artist-credit"?: Credit[];
}
interface Release { date?: string; "label-info"?: { label?: { name?: string } | null }[] }

const API = "https://musicbrainz.org/ws/2";
/** MusicBrainz asks every client to identify itself. */
export const MB_HEADERS = { "user-agent": USER_AGENT, accept: "application/json" };

/** A value inside a quoted Lucene term: quotes and backslashes escaped. */
const term = (s: string) => `"${s.replace(/[\\"]/g, "\\$&")}"`;
const creditName = (c: Credit[] = []) => c.map((x) => x.name + (x.joinphrase ?? "")).join("");

/** How long to wait before the one retry after a 503. Waiting costs the Worker no CPU time. */
const RETRY_AFTER_MS = 1100;

async function mb<T>(path: string, fetchFn: FetchFn): Promise<T> {
  let res = await fetchFn(`${API}${path}`, { headers: MB_HEADERS });
  // 503 = "slow down": the limit (about 1 a second) is shared by everyone behind the same IP. Wait, try once more.
  if (res.status === 503) {
    await new Promise((r) => setTimeout(r, RETRY_AFTER_MS));
    res = await fetchFn(`${API}${path}`, { headers: MB_HEADERS });
  }
  if (!res.ok) throw new Error(`MusicBrainz ${res.status}`); // still refused: the browser tries again on a later visit
  return (await res.json()) as T;
}

/**
 * The release group whose artist and title match, or null. An album wins over an EP or single of the same name
 * (Slowdive's "Slowdive" is both), since a shelf holds albums.
 */
export async function findReleaseGroup(artist: string, title: string, fetchFn: FetchFn = fetch): Promise<ReleaseGroup | null> {
  const query = encodeURIComponent(`artist:${term(artist)} AND releasegroup:${term(title)}`);
  const data = await mb<{ "release-groups"?: ReleaseGroup[] }>(`/release-group/?query=${query}&limit=10&fmt=json`, fetchFn);
  const want = albumKey(artist, title);
  const matches = (data["release-groups"] ?? []).filter((g) => albumKey(creditName(g["artist-credit"]), stripEdition(g.title)) === want);
  return matches.find((g) => g["primary-type"] === "Album") ?? matches[0] ?? null;
}

/** The year from a release group's first release date ("1993-06-01" → 1993), or null. */
export function firstYear(g: ReleaseGroup | null): number | null {
  const y = Number((g?.["first-release-date"] ?? "").slice(0, 4));
  return Number.isInteger(y) && y > 1800 ? y : null;
}

/** The label of the group's earliest release that names a real one ("[no label]" doesn't count), or null. */
export async function earliestLabel(groupId: string, fetchFn: FetchFn = fetch): Promise<string | null> {
  const data = await mb<{ releases?: Release[] }>(`/release?release-group=${encodeURIComponent(groupId)}&inc=labels&limit=100&fmt=json`, fetchFn);
  const dated = (data.releases ?? []).filter((r) => r.date).sort((a, b) => a.date!.localeCompare(b.date!));
  for (const r of dated) {
    const name = r["label-info"]?.map((l) => l.label?.name).find((n) => n && !/^\[no label\]$/i.test(n));
    if (name) return name;
  }
  return null;
}
