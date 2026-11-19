import { albumKey, cleanArtist } from "../../shared/normalize";
import type { Album, Rec } from "../../shared/types";

/** Recommendations the visitor doesn't own, without the seed artist, `n` at a time from `offset`. */
export function visibleRecs(recs: Rec[], shelf: Album[], seedArtist: string, offset = 0, n = 5): Rec[] {
  const owned = new Set(shelf.map((a) => albumKey(a.artist, a.title)));
  const seed = albumKey(seedArtist, "").split("|")[0];
  return recs
    .filter((r) => !owned.has(albumKey(r.artist, r.title)))
    .filter((r) => albumKey(cleanArtist(r.artist), "").split("|")[0] !== seed)
    .slice(offset, offset + n);
}
