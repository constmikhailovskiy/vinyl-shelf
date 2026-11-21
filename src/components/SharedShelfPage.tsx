import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { sharedPaths } from "../lib/paths";
import { loadShelf } from "../lib/store";
import { useSharedCovers } from "../lib/useSharedCovers";
import { useSharedShelf } from "../lib/useSharedShelf";
import { Footer, Header } from "./Header";
import { SharedBar } from "./SharedBar";
import { OwnerNote } from "./SharePanel";
import { WishlistView } from "./WishlistView";
import { useClaims } from "../lib/useClaims";
import { loadMyShare } from "../lib/sharedStore";
import { ShelfView } from "./Shelf";
import { Spinner } from "./Spinner";

/** Where "← My shelf" goes: your shelf if you have one, the start page otherwise. */
export function useMyShelfHref(): string {
  const [href, setHref] = useState("/");
  useEffect(() => { loadShelf().then((s) => setHref(s.length ? "/shelf" : "/")).catch(() => {}); }, []);
  return href;
}

/** /s/:id: someone's shared shelf, read-only. Nothing here writes to the viewer's own shelf or settings. */
export function SharedShelfPage() {
  const { id = "" } = useParams();
  const { status, shelf, liked, toggleLiked } = useSharedShelf(id);
  const covers = useSharedCovers(shelf?.albums ?? []);
  const wishCovers = useSharedCovers(shelf?.wishlist ?? []);
  const [tab, setTab] = useState<"shelf" | "wishlist">("shelf");
  // On your own link (this browser shared it) claims are never asked for or shown: the surprise stays yours.
  const [ownLink, setOwnLink] = useState<boolean | null>(null);
  useEffect(() => { loadMyShare().then((m) => setOwnLink(m?.id === id)).catch(() => setOwnLink(false)); }, [id]);
  const claims = useClaims(id, shelf ? shelf.wishlist.map((a) => a.id) : null, ownLink === false);
  const myShelfHref = useMyShelfHref();
  const paths = sharedPaths(id);

  // Back from one of its records to the same place on this shelf.
  useEffect(() => {
    if (!shelf) return;
    let y = 0;
    try { y = Number(sessionStorage.getItem(paths.scrollKey) ?? 0); } catch { /* storage blocked */ }
    if (y) window.scrollTo(0, y);
  }, [shelf, paths.scrollKey]);

  return (
    <div className="page">
      <Header />
      <main>
        {status === "loading" && <div className="loading"><Spinner label="Opening the shelf…" /></div>}
        {status === "missing" && <p className="empty">This shelf isn't shared any more.</p>}
        {status === "offline" && !shelf && <p className="empty">Couldn't load this shelf right now.</p>}
        {shelf && (
          <>
            <SharedBar
              name={shelf.name}
              count={shelf.albums.length}
              updatedAt={shelf.updatedAt}
              liked={liked}
              gone={status === "gone"}
              myShelfHref={myShelfHref}
              onToggleLiked={() => void toggleLiked()}
              wishCount={shelf.wishlist.length}
              tab={tab}
              onTab={setTab}
            />
            <OwnerNote id={id} />
            {tab === "wishlist" && shelf.wishlist.length > 0 ? (
              ownLink === null ? null : (
                <WishlistView items={shelf.wishlist} covers={wishCovers} mode={{ kind: "visitor", claims: ownLink ? null : claims }} />
              )
            ) : (
              <ShelfView albums={shelf.albums} covers={covers} resolved={shelf.albums.length} readOnly paths={paths} title={shelf.name} />
            )}
          </>
        )}
      </main>
      <Footer />
    </div>
  );
}
