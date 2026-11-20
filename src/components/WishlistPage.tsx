import { useState } from "react";
import { useWishlist } from "../lib/useWishlist";
import { Footer, Header } from "./Header";
import { WishlistView } from "./WishlistView";

/** /wishlist: records you'd love as presents. Claims are never shown here: the surprise stays a surprise. */
export function WishlistPage() {
  const w = useWishlist();
  const [taken, setTaken] = useState<Set<string>>(new Set());

  async function take(id: string) {
    await w.take(id);
    setTaken((t) => new Set(t).add(id));
    setTimeout(() => {
      setTaken((t) => { const n = new Set(t); n.delete(id); return n; });
      void w.reload();
    }, 2000);
  }

  return (
    <div className="page">
      <Header />
      <main>
        <div className="toolbar">
          <div className="toolbar-title">
            <h1>Wishlist</h1>
            <span className="mono muted">{`${w.wishes.length} records`}</span>
          </div>
        </div>
        {w.loaded && w.wishes.length === 0 && (
          <p className="empty">Nothing on your wishlist yet. Add records from search or from a record's suggestions.</p>
        )}
        {w.wishes.length > 0 && (
          <WishlistView
            items={w.wishes}
            covers={w.covers}
            mode={{ kind: "owner", taken, onTake: (id) => void take(id), onRemove: (id) => void w.remove(id) }}
          />
        )}
      </main>
      <Footer />
    </div>
  );
}
