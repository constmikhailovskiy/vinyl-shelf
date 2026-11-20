import { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { albumKey } from "../../shared/normalize";
import type { Album, CoverInfo } from "../../shared/types";
import { groupAlbums, type SortKey } from "../lib/group";
import { searchAlbums } from "../lib/api";
import { useShelf } from "../lib/useShelf";
import { AddSearch } from "./AddSearch";
import { CrateView } from "./CrateView";
import { GridView } from "./GridView";
import { Footer, Header } from "./Header";
import { SortPills } from "./SortPills";
import { SpinesView } from "./SpinesView";

import { useIsPhone } from "../lib/useIsPhone";

export type View = "spines" | "grid" | "crate";
type DeskView = Exclude<View, "crate">;

function readPref<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return allowed.includes(v as T) ? (v as T) : fallback;
  } catch {
    return fallback;
  }
}
function writePref(key: string, v: string) {
  try { localStorage.setItem(key, v); } catch { /* private mode: keep in memory only */ }
}

export interface ShelfViewProps {
  albums: Album[];
  covers: Record<string, CoverInfo>;
  resolved: number;
  searchAlbums?: (q: string) => Promise<Album[]>;
  onAdd?: (a: Album) => Promise<void>;
  autoFocusSearch?: boolean;
}

const folded = (q: string) => albumKey("", q).slice(1);

export function ShelfView({ albums, covers, resolved, searchAlbums, onAdd, autoFocusSearch = false }: ShelfViewProps) {
  const [query, setQuery] = useState("");
  const isPhone = useIsPhone();
  // A phone and a desktop each remember their own view, so one never changes the other.
  const [deskView, setDeskView] = useState<DeskView>(() => readPref("vs:view", ["spines", "grid"] as const, "spines"));
  const [phoneView, setPhoneView] = useState<View>(() => readPref("vs:view:phone", ["crate", "spines", "grid"] as const, "crate"));
  const view: View = isPhone ? phoneView : deskView;
  const [sort, setSort] = useState<SortKey>(() => readPref("vs:sort", ["label", "artist", "year", "added"] as const, "label"));
  const shown = useMemo(() => {
    const q = folded(query);
    return q ? albums.filter((a) => albumKey(a.artist, a.title).includes(q)) : albums;
  }, [albums, query]);
  const groups = useMemo(() => groupAlbums(shown, sort), [shown, sort]);

  const pick = (v: View) => {
    if (isPhone) { setPhoneView(v); writePref("vs:view:phone", v); }
    else if (v !== "crate") { setDeskView(v); writePref("vs:view", v); }
  };
  const sortBy = (k: SortKey) => { setSort(k); writePref("vs:sort", k); };

  return (
    <>
      <div className="toolbar">
        <div className="toolbar-title">
          <h1>Shelf</h1>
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
          <label className="find">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" />
            </svg>
            <input
              type="search"
              aria-label="Find or add a record"
              placeholder="Find or add a record"
              value={query}
              autoFocus={autoFocusSearch}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        </div>
      </div>
      {searchAlbums && onAdd && <AddSearch query={query} owned={albums} searchAlbums={searchAlbums} onAdd={onAdd} />}
      {albums.length === 0 ? (
        <p className="empty">Your shelf is empty. Import a Discogs CSV on the start page, or search above to add records one by one.</p>
      ) : shown.length === 0 ? (
        <p className="empty">No records on your shelf match “{query}”.</p>
      ) : view === "crate" ? (
        <CrateView groups={groups} covers={covers} />
      ) : view === "spines" ? (
        <SpinesView groups={groups} sort={sort} covers={covers} />
      ) : (
        <GridView groups={groups} covers={covers} />
      )}
    </>
  );
}

export function ShelfPage() {
  const shelf = useShelf();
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
            autoFocusSearch={adding}
          />
        )}
      </main>
      <Footer />
    </div>
  );
}
