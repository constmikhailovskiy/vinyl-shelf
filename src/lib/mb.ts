import type { Album } from "../../shared/types";
import { createRateQueue } from "./queue";

type FetchFn = (input: string) => Promise<Response>;
type Run = <T>(job: () => Promise<T>) => Promise<T>;

const API = "https://musicbrainz.org/ws/2";

export interface Mb {
  forDiscogs(releaseId: number): Promise<{ releaseId: string } | null>;
  searchReleaseGroups(query: string): Promise<Album[]>;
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
  fetchFn: FetchFn = (u) => fetch(u, { headers: { accept: "application/json" } }),
  run: Run = createRateQueue(1100),
): Mb {
  async function getJson(url: string): Promise<unknown | null> {
    const res = await run(() => fetchFn(url));
    if (res.status === 404) return null;
    // 503 means "busy": throw so callers do not remember a miss.
    if (!res.ok) throw new Error(`MusicBrainz ${res.status}`);
    return res.json();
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
    async searchReleaseGroups(query) {
      const q = encodeURIComponent(`${query} AND (primarytype:album OR primarytype:ep)`);
      const data = (await getJson(`${API}/release-group?query=${q}&fmt=json&limit=10`)) as
        | { "release-groups"?: ReleaseGroup[] }
        | null;
      return (data?.["release-groups"] ?? []).map(toAlbum);
    },
  };
}
