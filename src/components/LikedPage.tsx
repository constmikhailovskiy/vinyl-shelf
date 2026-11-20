import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { relativeDay } from "../lib/dates";
import { loadLiked, removeLiked, type LikedShelf } from "../lib/sharedStore";
import { Footer, Header } from "./Header";

/** /liked: shelves other people shared that this browser saved. Read-only; Remove only takes one off this list. */
export function LikedPage() {
  const [list, setList] = useState<LikedShelf[] | null>(null);
  useEffect(() => { loadLiked().then(setList).catch(() => setList([])); }, []);

  async function remove(id: string) {
    await removeLiked(id);
    setList(await loadLiked());
  }

  return (
    <div className="page">
      <Header />
      <main>
        <div className="toolbar"><div className="toolbar-title"><h1>Liked shelves</h1></div></div>
        {list && list.length === 0 && <p className="empty">No liked shelves yet.</p>}
        {list && list.length > 0 && (
          <ul className="liked-list">
            {list.map((l) => (
              <li key={l.id} className="liked-row">
                <div className="liked-text">
                  <Link to={`/s/${l.id}`} className="liked-name">{l.name}</Link>
                  <span className="mono muted">{`${l.count} records · updated ${relativeDay(l.updatedAt)}`}</span>
                  {l.gone && <span className="shared-gone mono">no longer shared</span>}
                </div>
                <button type="button" className="ghost" aria-label={`Remove ${l.name}`} onClick={() => void remove(l.id)}>Remove</button>
              </li>
            ))}
          </ul>
        )}
      </main>
      <Footer />
    </div>
  );
}
