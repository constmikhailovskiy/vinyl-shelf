import type { Album } from "../../shared/types";

/** "discogs:138667" → "/r/discogs-138667"; "mb-rg:<uuid>" → "/r/mb-rg-<uuid>". */
export const recordPath = (a: Album) => `/r/${a.id.replace(":", "-")}`;

/** The reverse of recordPath. MusicBrainz ids contain hyphens, so split on the known prefix. */
export function recordIdFromPath(param: string): string {
  const m = /^(discogs|mb-rg)-(.+)$/.exec(param);
  return m ? `${m[1]}:${m[2]}` : param;
}
