import type { Album } from "../../shared/types";

/** "discogs:138667" → "/r/discogs-138667"; "deezer:6508995" → "/r/deezer-6508995". */
export const recordPath = (a: Album) => `/r/${a.id.replace(":", "-")}`;

/** The reverse of recordPath (shared with the Worker, which reads album ids from claim paths). */
export { recordIdFromPath } from "../../shared/paths";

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
