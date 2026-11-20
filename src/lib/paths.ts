import type { Album } from "../../shared/types";

/** "discogs:138667" → "/r/discogs-138667"; "deezer:6508995" → "/r/deezer-6508995". */
export const recordPath = (a: Album) => `/r/${a.id.replace(":", "-")}`;

/** The reverse of recordPath. Older MusicBrainz ids contain hyphens, so split on the known prefix. */
export function recordIdFromPath(param: string): string {
  const m = /^(discogs|deezer|mb-rg)-(.+)$/.exec(param);
  return m ? `${m[1]}:${m[2]}` : param;
}

/** Where a shelf's record links go and where it keeps its crate and scroll position. */
export interface ShelfPaths {
  record(a: Pick<Album, "id">): string;
  crateKey: string;
  scrollKey: string;
}

export const OWN_PATHS: ShelfPaths = { record: recordPath as ShelfPaths["record"], crateKey: "vs:crate", scrollKey: "vs:scroll" };

/** Someone else's shelf at /s/<id>: its own links and its own remembered places, never the viewer's. */
export const sharedPaths = (id: string): ShelfPaths => ({
  record: (a) => `/s/${id}/r/${a.id.replace(":", "-")}`,
  crateKey: `vs:crate:s:${id}`,
  scrollKey: `vs:scroll:s:${id}`,
});
