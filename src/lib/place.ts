import { albumKey } from "../../shared/normalize";
import type { Album } from "../../shared/types";

/** Where an album is for this person: on the shelf, on the wishlist, or in neither (an album is in one list at most). */
export type Place = "shelf" | "wishlist" | "none";

/** Matched by artist and title, so a Deezer suggestion finds the Discogs copy you own. `copy` is the stored record. */
export function placeOf(
  a: Pick<Album, "artist" | "title">, shelf: Album[], wishes: Album[],
): { place: Place; copy?: Album } {
  const k = albumKey(a.artist, a.title);
  const owned = shelf.find((x) => albumKey(x.artist, x.title) === k);
  if (owned) return { place: "shelf", copy: owned };
  const wished = wishes.find((x) => albumKey(x.artist, x.title) === k);
  if (wished) return { place: "wishlist", copy: wished };
  return { place: "none" };
}
