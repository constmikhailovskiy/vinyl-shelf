import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { Album } from "../../shared/types";
import { recordIdFromPath } from "../lib/paths";
import { loadShelf } from "../lib/store";
import { useSharedCovers } from "../lib/useSharedCovers";
import { useSharedShelf } from "../lib/useSharedShelf";
import { useWishActions } from "../lib/useWishActions";
import { Footer, Header } from "./Header";
import { RecordView } from "./RecordView";
import { Spinner } from "./Spinner";

/** /s/:id/r/:recordId: a record on someone's shared shelf. Recommendations skip what the viewer already owns. */
export function SharedRecordPage() {
  const { id = "", recordId = "" } = useParams();
  const { status, shelf } = useSharedShelf(id);
  // "＋ Wish" here adds to *your* wishlist, and only if you keep a shelf of your own.
  const wish = useWishActions();
  const album = shelf?.albums.find((a) => a.id === recordIdFromPath(recordId));
  const covers = useSharedCovers(album ? [album] : []);
  // The viewer's own shelf, read once and never written: only for "Not on your shelf yet". null until read: the record
  // waits for it (a few ms), or suggestions arriving first would briefly show records the viewer already owns.
  const [mine, setMine] = useState<Album[] | null>(null);
  useEffect(() => { loadShelf().then(setMine).catch(() => setMine([])); }, []);
  const back = `/s/${id}`;

  return (
    <div className="page">
      <Header />
      {status === "loading" && <div className="loading"><Spinner label="Opening the shelf…" /></div>}
      {status === "missing" && <p className="empty">This shelf isn't shared any more.</p>}
      {status === "offline" && !shelf && <p className="empty">Couldn't load this shelf right now.</p>}
      {shelf && mine && (album ? (
        <RecordView album={album} cover={covers[album.id]} shelf={mine} backTo={back} backLabel={`← ${shelf.name}`} wish={wish} />
      ) : (
        <div className="empty">
          <p>This record isn't on this shelf.</p>
          <Link to={back} className="back">{`← ${shelf.name}`}</Link>
        </div>
      ))}
      <Footer />
    </div>
  );
}
