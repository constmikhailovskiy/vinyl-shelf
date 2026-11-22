import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { albumKey } from "../../shared/normalize";
import type { Album, CoverInfo } from "../../shared/types";
import { groupAlbums, type SortKey } from "../lib/group";
import { searchAlbums } from "../lib/api";
import { useShelf } from "../lib/useShelf";
import { AddSearch } from "./AddSearch";
import { CsvImport } from "./CsvImport";
import { readCollection } from "../lib/csv";
import { CrateView } from "./CrateView";
import { SharePanel } from "./SharePanel";
import { GridView } from "./GridView";
import { Footer, Header } from "./Header";
import { SortPills } from "./SortPills";
import { SpinesView } from "./SpinesView";

import { useIsPhone } from "../lib/useIsPhone";
import { useWishActions } from "../lib/useWishActions";
import { readPhoneView, readPref, readSavedPref, writePref } from "../lib/prefs";
import { OWN_PATHS, type ShelfPaths } from "../lib/paths";
import { count } from "../lib/plural";
import { useSync } from "../lib/sync/useSync";
import { DevicesLink } from "./DevicesLink";
import { useLinked } from "../lib/sync/useLinked";

export type View = "spines" | "grid" | "crate";
type DeskView = Exclude<View, "crate">;

export interface ShelfViewProps {
  albums: Album[];
  covers: Record<string, CoverInfo>;
  resolved: number;
  searchAlbums?: (q: string) => Promise<Album[]>;
  onAdd?: (a: Album) => Promise<void>;
  onUndoAdd?: (a: Album) => Promise<void>;
  autoFocusSearch?: boolean;
  /** Someone else's shelf: no adding, and view or sort changes are not saved as the viewer's preferences. */
  readOnly?: boolean;
  paths?: ShelfPaths;
  /** The shelf's heading; "Shelf" for your own. */
  title?: string;
  /** Wish actions for search results (your own shelf; absent on someone else's). */
  wish?: { has(a: { artist: string; title: string }): boolean; addAlbum(a: Album): Promise<unknown> };
  /** Extra controls next to the heading, such as the Share button on your own shelf. */
  actions?: ReactNode;
  /** Your own shelf: "Import from Discogs" (beside Share), and the line saying what an import did. */
  importer?: ReactNode;
  notice?: ReactNode;
}

const folded = (q: string) => albumKey("", q).slice(1);

export function ShelfView({
  albums, covers, resolved, searchAlbums, onAdd, onUndoAdd, autoFocusSearch = false, readOnly = false, paths = OWN_PATHS, title = "Shelf", actions, importer, notice, wish,
}: ShelfViewProps) {
  const [query, setQuery] = useState("");
  // The search opens across the toolbar while it has focus or holds a query; the view switch and pills step aside.
  const [searchFocused, setSearchFocused] = useState(autoFocusSearch);
  const searching = searchFocused || query !== "";
  const searchBox = useRef<HTMLInputElement>(null);
  const locationKey = useLocation().key;
  // autoFocus only works on a fresh page; "Add a record" clicked while already on the shelf must focus too.
  useEffect(() => { if (autoFocusSearch) searchBox.current?.focus(); }, [autoFocusSearch, locationKey]);
  const isPhone = useIsPhone();
  // A phone and a desktop each remember their own view, so one never changes the other.
  // Unless chosen, a small shelf opens as a grid: a handful of spines on an empty wall looks lost.
  const [chosenDeskView, setDeskView] = useState<DeskView | null>(() => readSavedPref("vs:view", ["spines", "grid"] as const));
  const deskView: DeskView = chosenDeskView ?? (albums.length < 12 ? "grid" : "spines");
  const [phoneView, setPhoneView] = useState<View>(readPhoneView);
  const view: View = isPhone ? phoneView : deskView;
  const [sort, setSort] = useState<SortKey>(() => readPref("vs:sort", ["label", "artist", "year", "added"] as const, "label"));
  const shown = useMemo(() => {
    // Every typed word, anywhere in "artist title": "Vanishing Twin Archive" finds Archives by Vanishing Twin.
    const words = folded(query).split(/\s+/).filter(Boolean);
    if (!words.length) return albums;
    return albums.filter((a) => { const hay = albumKey(a.artist, a.title).replace("|", " "); return words.every((w) => hay.includes(w)); });
  }, [albums, query]);
  const groups = useMemo(() => groupAlbums(shown, sort), [shown, sort]);
  const ownedKeys = useMemo(() => new Set(albums.map((a) => albumKey(a.artist, a.title))), [albums]);

  // On someone else's shelf the choice lasts for this visit only: it is about how you look, not your settings.
  const save = (key: string, v: string) => { if (!readOnly) writePref(key, v); };
  const pick = (v: View) => {
    if (isPhone) { setPhoneView(v); save("vs:view:phone", v); }
    else if (v !== "crate") { setDeskView(v); save("vs:view", v); }
  };
  const sortBy = (k: SortKey) => { setSort(k); save("vs:sort", k); };

  return (
    <>
      <div className="toolbar" data-searching={searching ? "true" : undefined}>
        <div className="toolbar-title">
          <h1>{title}</h1>
          <span className="mono muted">{count(albums.length, "record")}</span>
          {resolved < albums.length && (
            <span className="mono muted">{`fetching covers ${resolved}/${albums.length}`}</span>
          )}
        </div>
        <div className="toolbar-controls">
          <div className="segmented" role="group" aria-label="View">
            <button type="button" aria-pressed={view === "spines"} onClick={() => pick("spines")}>Spines</button>
            <button type="button" aria-pressed={view === "grid"} onClick={() => pick("grid")}>Grid</button>
            {isPhone && <button type="button" aria-pressed={view === "crate"} onClick={() => pick("crate")}>Crate</button>}
          </div>
          <SortPills value={sort} onChange={sortBy} />
          <div className="find-row">
            <label className="find">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" />
              </svg>
              <input
                type="search"
                aria-label={readOnly ? "Find a record" : "Find or add a record"}
                placeholder={readOnly ? "Find a record" : "Find or add a record"}
                ref={searchBox}
                value={query}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setSearchFocused(false)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") { setQuery(""); e.currentTarget.blur(); }
                }}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            {/* Page actions at the right edge: bring records in, send the shelf out. */}
            {(importer || actions) && <div className="page-actions">{importer}{actions}</div>}
          </div>
        </div>
      </div>
      {notice}
      {!readOnly && searchAlbums && onAdd && (
        <AddSearch
          query={query}
          searchAlbums={searchAlbums}
          heading="Add to shelf"
          primary={{
            label: "Add",
            longLabel: "Add to shelf",
            name: (a) => `Add ${a.title} by ${a.artist} to shelf`,
            done: "On your shelf",
            has: (a) => ownedKeys.has(albumKey(a.artist, a.title)),
            add: onAdd,
            ...(onUndoAdd ? { undo: onUndoAdd, undoName: (a: Album) => `Undo adding ${a.title}` } : {}),
          }}
          secondary={wish && {
            label: "Wish",
            name: (a) => `Add ${a.title} by ${a.artist} to wishlist`,
            done: "Wished ✓",
            has: (a) => wish.has(a),
            add: (a) => wish.addAlbum(a),
          }}
        />
      )}
      {albums.length === 0 ? (
        <p className="empty">{readOnly ? "This shelf is empty." : importer ? (
          <>Your shelf is for the records you own. Search above to add them one by one, or{" "}
            <label htmlFor="collection-file" className="empty-action">import your Discogs collection</label>.{" "}
            Have a shelf on another device? <Link to="/devices" className="empty-action">Link it.</Link></>
        ) : "Your shelf is for the records you own. Search above to add them one by one."}</p>
      ) : shown.length === 0 ? (
        <p className="empty">{readOnly ? `No records on this shelf match “${query}”.` : `No records on your shelf match “${query}”.`}</p>
      ) : view === "crate" ? (
        <CrateView groups={groups} covers={covers} paths={paths} />
      ) : view === "spines" ? (
        <SpinesView groups={groups} sort={sort} covers={covers} paths={paths} />
      ) : (
        <GridView groups={groups} covers={covers} paths={paths} />
      )}
    </>
  );
}

export function ShelfPage() {
  const shelf = useShelf();
  const { status: syncStatus } = useSync();
  const linked = useLinked();
  // A one-time nudge, at the moment linking is worth it (a real shelf on an unlinked device); dismissed for good.
  const [nudgeGone, setNudgeGone] = useState(() => { try { return localStorage.getItem("vs:devices-nudge") === "dismissed"; } catch { return false; } });
  const showNudge = linked === null && !nudgeGone && shelf.albums.length >= 10;
  const dismissNudge = () => { setNudgeGone(true); try { localStorage.setItem("vs:devices-nudge", "dismissed"); } catch { /* storage blocked */ } };
  const wishActions = useWishActions();
  const adding = useLocation().search.includes("add=1");
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);

  async function importFile(file: File) {
    const r = readCollection(await file.text());
    if (!("albums" in r)) return setNote({ text: r.error, error: true });
    const { added, existing } = await shelf.importAll(r.albums);
    setNote({ text: [`Added ${added}`, existing ? `${existing} already on your shelf` : ""].filter(Boolean).join(" · "), error: false });
  }
  // Come back from a record to the same place on the shelf.
  useEffect(() => {
    if (!shelf.loaded) return;
    let y = 0;
    try { y = Number(sessionStorage.getItem("vs:scroll") ?? 0); } catch { /* storage blocked */ }
    if (y) window.scrollTo(0, y);
  }, [shelf.loaded]);
  return (
    <div className="page">
      <Header />
      <main>
        {shelf.loaded && (
          <ShelfView
            albums={shelf.albums}
            covers={shelf.covers}
            resolved={shelf.resolved}
            searchAlbums={searchAlbums}
            onAdd={shelf.add}
            onUndoAdd={(a) => shelf.remove(a.id)}
            autoFocusSearch={adding}
            actions={<><DevicesLink /><SharePanel albums={shelf.albums} /></>}
            importer={<CsvImport id="collection-file" title="Import from Discogs" name="Import your Discogs collection"
              onFile={(f) => void importFile(f)} />}
            notice={<>
              {showNudge && (
                <p className="wish-import-note muted devices-nudge">
                  Use Reshelved on your phone too? <Link to="/devices">Link a device</Link>
                  {" · "}<button type="button" className="link-btn" onClick={dismissNudge}>Dismiss</button>
                </p>
              )}
              {(syncStatus === "offline" || syncStatus === "error") && (
                <p className="wish-import-note mono muted" role="status">Sync paused: couldn't reach the server. Retrying.</p>
              )}
              {syncStatus === "rejected" && (
                <p className="wish-import-note mono muted" role="status">
                  Sync stopped: the synced copy refused this device's records. See <Link to="/devices">Devices</Link>.
                </p>
              )}
              {note && (note.error
              ? <p className="row-error" role="alert">{note.text}</p>
              : <p className="wish-import-note mono muted" role="status">{note.text}</p>)}
            </>}
            wish={wishActions}
          />
        )}
      </main>
      <Footer />
    </div>
  );
}
