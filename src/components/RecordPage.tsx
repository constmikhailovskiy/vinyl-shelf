import { useEffect, useState } from "react";
import { useLocation, useParams } from "react-router-dom";
import type { Album } from "../../shared/types";
import { fetchAlbum, fetchMeta } from "../lib/api";
import { recordIdFromPath } from "../lib/paths";
import { placeOf } from "../lib/place";
import { useSharedCovers } from "../lib/useSharedCovers";
import { useShelf } from "../lib/useShelf";
import { useWishActions } from "../lib/useWishActions";
import { useWishlist } from "../lib/useWishlist";
import { Footer, Header } from "./Header";
import { RecordView } from "./RecordView";
import { Spinner } from "./Spinner";

/** Router state from a tap on a suggestion: the album found on Deezer, and the page to go back to. */
interface FromSuggestion { album?: Album; from?: string }

/**
 * /r/discogs-138667 → the record with id "discogs:138667", wherever it is: on the shelf, on the wishlist, or (for a
 * suggestion) in neither list, passed along by the tap or fetched from Deezer when the address is opened directly.
 */
export function RecordPage() {
  const { id = "" } = useParams();
  const state = (useLocation().state ?? {}) as FromSuggestion;
  const shelf = useShelf();
  const wishlist = useWishlist();
  const wish = useWishActions();
  const albumId = recordIdFromPath(id);

  const stored = shelf.albums.find((a) => a.id === albumId) ?? wishlist.wishes.find((a) => a.id === albumId);
  const passed = state.album?.id === albumId ? state.album : undefined;
  const [fetched, setFetched] = useState<{ id: string; album: Album | null | "failed" } | null>(null);
  const ready = shelf.loaded && wishlist.loaded;

  // Opened directly (a reload, a shared link): a Deezer id in neither list is fetched once.
  useEffect(() => {
    if (!ready || stored || passed || !albumId.startsWith("deezer:") || fetched?.id === albumId) return;
    let live = true;
    fetchAlbum(albumId.slice("deezer:".length))
      .then((album) => { if (live) setFetched({ id: albumId, album }); })
      .catch(() => { if (live) setFetched({ id: albumId, album: "failed" }); });
    return () => { live = false; };
  }, [ready, stored, passed, albumId, fetched?.id]);

  const loose = passed ?? (fetched?.id === albumId && fetched.album !== "failed" ? fetched.album ?? undefined : undefined);
  const found = stored ?? loose;
  const { place, copy } = found ? placeOf(found, shelf.albums, wishlist.wishes) : { place: "none" as const, copy: undefined };
  const base = copy ?? found;

  // For an album in neither list: original year and label from MusicBrainz (no language model involved).
  const [meta, setMeta] = useState<{ id: string; year: number | null; label: string | null } | null>(null);
  useEffect(() => {
    if (!base || place !== "none" || meta?.id === base.id) return;
    let live = true;
    fetchMeta(base, base.labels.length === 0)
      .then((m) => { if (live) setMeta({ id: base.id, year: m.originalYear, label: m.label }); })
      .catch(() => {});
    return () => { live = false; };
  }, [base, place, meta?.id]);
  const album: Album | undefined = base && place === "none" && meta?.id === base.id
    ? { ...base, originalYear: meta.year ?? base.originalYear ?? null, labels: base.labels.length ? base.labels : meta.label ? [meta.label] : [] }
    : base;

  const looseCovers = useSharedCovers(album && place === "none" ? [album] : []);
  const cover = album ? shelf.covers[album.id] ?? wishlist.covers[album.id] ?? looseCovers[album.id] : undefined;
  const backTo = state.from ?? (place === "wishlist" ? "/wishlist" : "/shelf");
  const backLabel = state.from ? "← Back" : place === "wishlist" ? "← Wishlist" : undefined;

  let body;
  if (album) {
    body = (
      <RecordView
        album={album} cover={cover} shelf={shelf.albums} wishes={wishlist.wishes} wish={wish} place={place} backTo={backTo}
        {...(backLabel ? { backLabel } : {})}
        onRemove={shelf.remove}
        onAddShelf={async () => { await shelf.add({ ...album, dateAdded: new Date().toISOString() }); }}
        onAddWish={async () => { await wishlist.add(album); }}
        onTake={async () => { await wishlist.take(album.id); }}
        onRemoveWish={async () => { await wishlist.remove(album.id); }}
      />
    );
  } else if (!ready) {
    body = null;
  } else if (albumId.startsWith("deezer:") && fetched?.id !== albumId) {
    body = <div className="loading"><Spinner label="Opening the record…" /></div>;
  } else if (fetched?.id === albumId && fetched.album === "failed") {
    body = <p className="empty">Couldn't load this album right now.</p>;
  } else {
    body = <p className="empty">This record isn't on your shelf.</p>;
  }

  return (
    <div className="page">
      <Header />
      {body}
      <Footer />
    </div>
  );
}
