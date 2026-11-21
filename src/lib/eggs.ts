import { albumKey, stripEdition } from "../../shared/normalize";

/** Hidden treats for particular albums. Each is our own drawing of a pun on the title, never the album's artwork. */
export type LoaderEgg = "souvlaki";

const LOADERS: Record<string, LoaderEgg> = {
  [albumKey("Slowdive", "Souvlaki")]: "souvlaki",
};

/** The loader to show instead of the spinning record on this album's page, if it has one. */
export function loaderEgg(artist: string, title: string): LoaderEgg | null {
  return LOADERS[albumKey(artist, stripEdition(title))] ?? null;
}
