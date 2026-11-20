import { useParams } from "react-router-dom";
import { recordIdFromPath } from "../lib/paths";
import { useShelf } from "../lib/useShelf";
import { useWishActions } from "../lib/useWishActions";
import { Footer, Header } from "./Header";
import { RecordView } from "./RecordView";

/** /r/discogs-138667 → the record with id "discogs:138667". */
export function RecordPage() {
  const { id = "" } = useParams();
  const shelf = useShelf();
  const wish = useWishActions();
  const albumId = recordIdFromPath(id);
  const album = shelf.albums.find((a) => a.id === albumId);
  return (
    <div className="page">
      <Header />
      {album ? (
        <RecordView album={album} cover={shelf.covers[album.id]} shelf={shelf.albums} onRemove={shelf.remove} wish={wish.enabled ? wish : undefined} />
      ) : (
        shelf.loaded && <p className="empty">This record isn't on your shelf.</p>
      )}
      <Footer />
    </div>
  );
}
