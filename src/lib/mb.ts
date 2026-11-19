import type { Album } from "../../shared/types";
import { createRateQueue, type Run } from "./queue";

type FetchFn = (input: string) => Promise<Response>;

const API = "https://musicbrainz.org/ws/2";

export interface Mb {
  forDiscogs(releaseId: number): Promise<{ releaseId: string } | null>;
  searchReleaseGroups(query: string, opts?: { priority?: boolean }): Promise<Album[]>;
}

interface ArtistCredit { name: string; joinphrase?: string }
interface ReleaseGroup {
  id: string;
  title: string;
  "first-release-date"?: string;
  "primary-type"?: string;
  "artist-credit"?: ArtistCredit[];
}

function toAlbum(rg: ReleaseGroup): Album {
  const artist = (rg["artist-credit"] ?? []).map((c) => c.name + (c.joinphrase ?? "")).join("").trim();
  const year = Number((rg["first-release-date"] ?? "").slice(0, 4));
  return {
    id: `mb-rg:${rg.id}`,
    artist,
    title: rg.title,
    year: Number.isInteger(year) && year > 0 ? year : null,
    labels: [],
    catalogNos: [],
    format: rg["primary-type"] ?? "Album",
    discs: 1,
    dateAdded: null,
    mbReleaseGroupId: rg.id,
  };
}

/** MusicBrainz client. All calls share one queue so a visitor stays under 1 request/second. */
export function createMb(
  // 15 s timeout: one hung request would otherwise stall the whole queue (MusicBrainz can take ~10 s when busy).
  fetchFn: FetchFn = (u) => fetch(u, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15_000) }),
  run: Run = createRateQueue(1100),
): Mb {
  async function getJson(url: string, priority = false): Promise<unknown | null> {
    // 503 means "busy, slow down": try twice more (the queue spaces the retries), then throw
    // so callers do not remember a miss.
    for (let attempt = 0; ; attempt++) {
      const res = await run(() => fetchFn(url), { priority });
      if (res.status === 404) return null;
      if (res.ok) return res.json();
      if (res.status !== 503 || attempt >= 2) throw new Error(`MusicBrainz ${res.status}`);
    }
  }

  return {
    async forDiscogs(releaseId) {
      const resource = encodeURIComponent(`https://www.discogs.com/release/${releaseId}`);
      const data = (await getJson(`${API}/url?resource=${resource}&inc=release-rels&fmt=json`)) as
        | { relations?: { "target-type"?: string; release?: { id: string } }[] }
        | null;
      const rel = data?.relations?.find((r) => r["target-type"] === "release" && r.release);
      return rel?.release ? { releaseId: rel.release.id } : null;
    },
    async searchReleaseGroups(query, opts = {}) {
      const q = encodeURIComponent(`${query} AND (primarytype:album OR primarytype:ep)`);
      const data = (await getJson(`${API}/release-group?query=${q}&fmt=json&limit=10`, opts.priority)) as
        | { "release-groups"?: ReleaseGroup[] }
        | null;
      return (data?.["release-groups"] ?? []).map(toAlbum);
    },
  };
}
