import type { Album } from "../../shared/types";

/** "discogs:138667" → "/r/discogs-138667"; "deezer:6508995" → "/r/deezer-6508995". */
export const recordPath = (a: Album) => `/r/${a.id.replace(":", "-")}`;

/** The reverse of recordPath. Older MusicBrainz ids contain hyphens, so split on the known prefix. */
export function recordIdFromPath(param: string): string {
  const m = /^(discogs|deezer|mb-rg)-(.+)$/.exec(param);
  return m ? `${m[1]}:${m[2]}` : param;
}
