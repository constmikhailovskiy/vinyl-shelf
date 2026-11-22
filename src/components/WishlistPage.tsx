import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { albumKey } from "../../shared/normalize";
import type { Album } from "../../shared/types";
import { searchAlbums } from "../lib/api";
import { parseDiscogsCsv } from "../lib/csv";
import { addToShelf, loadShelf, onShelfChange } from "../lib/store";
import { useWishlist } from "../lib/useWishlist";
import { isWished, type Wish, type WishImport } from "../lib/wishlist";
import { AddSearch } from "./AddSearch";
import { CsvImport } from "./CsvImport";
import { Footer, Header } from "./Header";
import { WishlistView } from "./WishlistView";
import { count } from "../lib/plural";
import { DevicesLink } from "./DevicesLink";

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
  // Just moved to the shelf: the card stays 2 seconds with "On your shelf ✓", though the list has already reloaded.
  const [taken, setTaken] = useState<Map<string, Wish>>(new Map());

  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  // The wishlist's own search: you add from the list you're on, and stay on it.
  const location = useLocation();
  const adding = location.search.includes("add=1");
  // As on the Shelf: the search opens across the toolbar while it has focus or holds a query.
  const [searchFocused, setSearchFocused] = useState(false);
  const [query, setQuery] = useState("");
  const searching = searchFocused || query !== "";
  const searchBox = useRef<HTMLInputElement>(null);
  // autoFocus only works on a fresh page; "Add a record" clicked while already here must focus too. Opened for adding,
  // it is expanded at once, as the Shelf does (not waiting for a focus event a background tab never gets).
  useEffect(() => { if (adding) { setSearchFocused(true); searchBox.current?.focus(); } }, [adding, location.key]);
  const [shelf, setShelf] = useState<Album[]>([]);
  useEffect(() => {
    const load = () => { loadShelf().then(setShelf).catch(() => {}); };
    load();
    return onShelfChange(load);
  }, []);
  const ownedKeys = useMemo(() => new Set(shelf.map((a) => albumKey(a.artist, a.title))), [shelf]);

  async function wish(a: Album) {
    const r = await w.add(a);
    if (r === "full") throw new Error("wishlist full"); // the row goes back to "Wish"
  }

  async function importFile(file: File) {
    const parsed = parseDiscogsCsv(await file.text());
    if (!("albums" in parsed)) return setNote({ text: NOT_WANTLIST, error: true });
    // The collection export has the same record columns: refuse it, or owned records would be wished for.
    if (parsed.kind === "collection") return setNote({ text: COLLECTION, error: true });
    setNote({ text: importSummary(await w.importAll(parsed.albums)), error: false });
  }

  async function take(id: string) {
    const wish = w.wishes.find((x) => x.id === id);
    if (wish) setTaken((t) => new Map(t).set(id, wish));
    await w.take(id);
    setTimeout(() => setTaken((t) => { const n = new Map(t); n.delete(id); return n; }), 2000);
  }

  // The list plus cards still showing their "On your shelf ✓", newest wished first as everywhere.
  const items = [...w.wishes, ...[...taken.values()].filter((t) => !w.wishes.some((x) => x.id === t.id))]
    .sort((a, b) => b.wishedAt.localeCompare(a.wishedAt));

  return (
    <div className="page">
      <Header />
      <main>
        <div className="toolbar" data-searching={searching ? "true" : undefined}>
          <div className="toolbar-title">
            <h1>Wishlist</h1>
            <span className="mono muted">{count(w.wishes.length, "record")}</span>
          </div>
          <div className="toolbar-controls">
            <div className="find-row">
              <label className="find">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" />
                </svg>
                <input type="search" aria-label="Find a record to wish for" placeholder="Find a record to wish for"
                  ref={searchBox} value={query} onFocus={() => setSearchFocused(true)} onBlur={() => setSearchFocused(false)} onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Escape") { setQuery(""); e.currentTarget.blur(); } }} />
              </label>
              {/* Page action at the right edge, as on the Shelf: for people who keep a wantlist on Discogs. */}
              <div className="page-actions">
                <CsvImport id="wantlist-file" title="Import wantlist from Discogs" name="Import your Discogs wantlist"
                  onFile={(f) => void importFile(f)} />
                <DevicesLink />
              </div>
            </div>
          </div>
        </div>
        <AddSearch
          query={query}
          searchAlbums={searchAlbums}
          heading="Wish for a record"
          primary={{
            label: "Wish",
            name: (a) => `Wish for ${a.title} by ${a.artist}`,
            done: "Wished ✓",
            has: (a) => isWished(w.wishes, a),
            add: wish,
            undo: (a) => w.remove(a.id),
            undoName: (a) => `Undo wishing for ${a.title}`,
          }}
          secondary={{
            label: "I own it",
            name: (a) => `I own ${a.title} by ${a.artist}`,
            done: "On your shelf",
            has: (a) => ownedKeys.has(albumKey(a.artist, a.title)),
            add: (a) => addToShelf(a),
          }}
          secondaryBlocks
        />
        {note && (note.error
          ? <p className="row-error" role="alert">{note.text}</p>
          : <p className="wish-import-note mono muted" role="status">{note.text}</p>)}
        {w.loaded && items.length === 0 && (
          <div className="empty">
            <p>Nothing on your wishlist yet. Add records from search or from a record's suggestions, or import your Discogs wantlist.</p>
            <Link to="/wishlist?add=1" className="empty-action">Search for a record to wish for →</Link>
          </div>
        )}
        {items.length > 0 && (
          <WishlistView
            items={items}
            covers={w.covers}
            mode={{ kind: "owner", taken: new Set(taken.keys()), onTake: (id) => void take(id), onRemove: (id) => void w.remove(id) }}
          />
        )}
      </main>
      <Footer />
    </div>
  );
}
