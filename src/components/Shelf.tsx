import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { albumKey } from "../../shared/normalize";
import type { Album, CoverInfo } from "../../shared/types";
import { groupAlbums, type SortKey } from "../lib/group";
import { searchAlbums } from "../lib/api";
import { useShelf } from "../lib/useShelf";
import { AddSearch } from "./AddSearch";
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
  /** Wish actions for search results (present only when your shelf has a record). */
  wish?: { has(a: { artist: string; title: string }): boolean; addAlbum(a: Album): Promise<unknown> };
  /** Extra controls next to the heading, such as the Share button on your own shelf. */
  actions?: ReactNode;
}

const folded = (q: string) => albumKey("", q).slice(1);

export function ShelfView({
  albums, covers, resolved, searchAlbums, onAdd, onUndoAdd, autoFocusSearch = false, readOnly = false, paths = OWN_PATHS, title = "Shelf", actions, wish,
}: ShelfViewProps) {
  const [query, setQuery] = useState("");
  // The search opens across the toolbar while it has focus or holds a query; the view switch and pills step aside.
  const [searchFocused, setSearchFocused] = useState(autoFocusSearch);
  const searching = searchFocused || query !== "";
  const isPhone = useIsPhone();
  // A phone and a desktop each remember their own view, so one never changes the other.
  // Unless chosen, a small shelf opens as a grid: a handful of spines on an empty wall looks lost.
  const [chosenDeskView, setDeskView] = useState<DeskView | null>(() => readSavedPref("vs:view", ["spines", "grid"] as const));
  const deskView: DeskView = chosenDeskView ?? (albums.length < 12 ? "grid" : "spines");
  const [phoneView, setPhoneView] = useState<View>(readPhoneView);
  const view: View = isPhone ? phoneView : deskView;
  const [sort, setSort] = useState<SortKey>(() => readPref("vs:sort", ["label", "artist", "year", "added"] as const, "label"));
  const shown = useMemo(() => {
    const q = folded(query);
    return q ? albums.filter((a) => albumKey(a.artist, a.title).includes(q)) : albums;
  }, [albums, query]);
  const groups = useMemo(() => groupAlbums(shown, sort), [shown, sort]);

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
          <span className="mono muted">{albums.length} records</span>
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
                value={query}
                autoFocus={autoFocusSearch}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setSearchFocused(false)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") { setQuery(""); e.currentTarget.blur(); }
                }}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            {actions}
          </div>
        </div>
      </div>
      {!readOnly && searchAlbums && onAdd && <AddSearch query={query} owned={albums} searchAlbums={searchAlbums} onAdd={onAdd} wish={wish} {...(onUndoAdd ? { onUndoAdd } : {})} />}
      {albums.length === 0 ? (
        <p className="empty">{readOnly ? "This shelf is empty." : "Your shelf is empty. Import a Discogs CSV on the start page, or search above to add records one by one."}</p>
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
  const wishActions = useWishActions();
  const adding = useLocation().search.includes("add=1");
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
            actions={<SharePanel albums={shelf.albums} />}
            wish={wishActions.enabled && shelf.albums.length > 0 ? wishActions : undefined}
          />
        )}
      </main>
      <Footer />
    </div>
  );
}
