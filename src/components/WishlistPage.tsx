import { useState, type DragEvent } from "react";
import { Link } from "react-router-dom";
import { parseDiscogsCsv } from "../lib/csv";
import { useWishlist } from "../lib/useWishlist";
import type { WishImport } from "../lib/wishlist";
import { Footer, Header } from "./Header";
import { WishlistView } from "./WishlistView";

const NOT_WANTLIST = "This doesn't look like a Discogs wantlist export. On Discogs: Wantlist → Export → Download.";
const COLLECTION = "This looks like your collection, not your wantlist. On Discogs: Wantlist → Export → Download.";

/** "Added 12 · 3 already on your shelf · 2 already wished": only the parts that happened. */
function importSummary(r: WishImport): string {
  return [
    `Added ${r.added}`,
    r.owned ? `${r.owned} already on your shelf` : "",
    r.wished ? `${r.wished} already wished` : "",
    r.full ? `${r.full} over the 500 limit` : "",
  ].filter(Boolean).join(" · ");
}

/** /wishlist: records you'd love as presents. Claims are never shown here: the surprise stays a surprise. */
export function WishlistPage() {
  const w = useWishlist();
  const [taken, setTaken] = useState<Set<string>>(new Set());

  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);

  async function importFile(file: File | undefined) {
    if (!file) return;
    const parsed = parseDiscogsCsv(await file.text());
    if (!("albums" in parsed)) return setNote({ text: NOT_WANTLIST, error: true });
    // The collection export has the same record columns: refuse it, or owned records would be wished for.
    if (parsed.kind === "collection") return setNote({ text: COLLECTION, error: true });
    setNote({ text: importSummary(await w.importAll(parsed.albums)), error: false });
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    void importFile(e.dataTransfer.files[0]);
  }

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
          {/* For people who keep a wantlist on Discogs; drop the CSV on the button or pick it. */}
          <label htmlFor="wantlist-file" className={`ghost wish-import${dragging ? " dragging" : ""}`}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop}>
            Import Discogs wantlist
          </label>
          <input id="wantlist-file" className="visually-hidden" type="file" accept=".csv,text/csv"
            aria-label="Import your Discogs wantlist"
            onChange={(e) => { void importFile(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
        {note && (note.error
          ? <p className="row-error" role="alert">{note.text}</p>
          : <p className="wish-import-note mono muted" role="status">{note.text}</p>)}
        {w.loaded && w.wishes.length === 0 && (
          <div className="empty">
            <p>Nothing on your wishlist yet. Add records from search or from a record's suggestions, or import your Discogs wantlist.</p>
            <Link to="/shelf?add=1" className="empty-action">Search for a record to wish for →</Link>
          </div>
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
