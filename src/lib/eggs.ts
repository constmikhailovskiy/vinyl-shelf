import { albumKey, stripEdition } from "../../shared/normalize";

/** Hidden treats for particular albums. Each is our own drawing of a pun on the title, never the album's artwork. */
export type LoaderEgg = "souvlaki" | "moon";

const LOADERS: Record<string, LoaderEgg> = {
  [albumKey("Slowdive", "Souvlaki")]: "souvlaki",
};

/** Whole artists: every record of theirs gets it. Molly Nilsson: "Hey Moon". */
const ARTIST_LOADERS: Record<string, LoaderEgg> = {
  [albumKey("Molly Nilsson", "")]: "moon",
};

/** The loader to show instead of the spinning record on this album's page, if it has one (an album's own first). */
export function loaderEgg(artist: string, title: string): LoaderEgg | null {
  return LOADERS[albumKey(artist, stripEdition(title))] ?? ARTIST_LOADERS[albumKey(artist, "")] ?? null;
}
