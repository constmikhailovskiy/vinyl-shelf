/** One record on a shelf. `id` is `discogs:<releaseId>` or `mb-rg:<release-group mbid>`. */
export interface Album {
  id: string;
  artist: string;
  title: string;
  year: number | null;
  labels: string[];
  catalogNos: string[];
  format: string;
  discs: number;
  dateAdded: string | null;
  discogsReleaseId?: number;
  mbReleaseGroupId?: string;
  deezerAlbumId?: number;
  /** The album's first release year (MusicBrainz), when it differs from or fills in `year` (the pressing's). null: looked, none. */
  originalYear?: number | null;
  /** When the original year and label were last looked up. */
  metaAt?: string;
}

export type Ink = "#141414" | "#F4F3EF";

/** Result of looking up a cover; `url: null` is a remembered miss. */
export interface CoverInfo {
  url: string | null;
  color: string;
  ink: Ink;
  resolvedAt: string;
  mbReleaseGroupId?: string;
}

export interface Details {
  genres: string[];
  styles: string[];
  released: string | null;
}

export interface Fact {
  text: string;
  quote: string;
}

export type Section<T> =
  | { status: "ok"; data: T }
  | { status: "empty" }
  | { status: "capped" }
  | { status: "error" };

export interface FactsData {
  facts: Fact[];
  source: { title: string; url: string };
}

export interface Candidate {
  artist: string;
  title: string;
  mbid?: string;
  image?: string;
}

export interface Rec extends Candidate {
  why: string;
}

/** One album as stored in a shared shelf: the shelf fields only, nothing local to the owner's browser. */
export type SharedAlbum = Pick<Album, "id" | "artist" | "title" | "year" | "labels" | "catalogNos" | "format" | "discs"
  | "dateAdded" | "discogsReleaseId" | "mbReleaseGroupId" | "deezerAlbumId" | "originalYear">;

/** A shared shelf as viewers get it: never the owner key or its hash. */
export interface PublicShare { name: string; albums: SharedAlbum[]; wishlist: SharedAlbum[]; createdAt: string; updatedAt: string }

/** A search result: a record plus what Deezer's search reply gives for free (dropped before a record is saved). */
export type SearchAlbum = Album & { cover?: string; tracks?: number };

/** One Deezer album with the extras its own page has. */
export interface AlbumInfo { album: Album; tracks?: number; durationSec?: number }
