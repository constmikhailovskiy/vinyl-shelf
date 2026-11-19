import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { Album, CoverInfo } from "../../shared/types";
import { groupAlbums, type SortKey } from "../lib/group";
import { useShelf } from "../lib/useShelf";
import { GridView } from "./GridView";
import { Footer, Header } from "./Header";
import { SortPills } from "./SortPills";
import { SpinesView } from "./SpinesView";

type View = "spines" | "grid";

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
  /** Slot for the search box (Task 12). */
  search?: ReactNode;
}

export function ShelfView({ albums, covers, resolved, search }: ShelfViewProps) {
  const [view, setView] = useState<View>(() => readPref("vs:view", ["spines", "grid"] as const, "spines"));
  const [sort, setSort] = useState<SortKey>(() => readPref("vs:sort", ["label", "artist", "year", "added"] as const, "label"));
  const groups = useMemo(() => groupAlbums(albums, sort), [albums, sort]);

  const pick = (v: View) => { setView(v); writePref("vs:view", v); };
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
          </div>
          <SortPills value={sort} onChange={sortBy} />
          {search}
        </div>
      </div>
      {view === "spines" ? <SpinesView groups={groups} sort={sort} covers={covers} /> : <GridView groups={groups} covers={covers} />}
    </>
  );
}

export function ShelfPage() {
  const shelf = useShelf();
  // Come back from a record to the same place on the shelf.
  useEffect(() => {
    if (!shelf.loaded) return;
    const y = Number(sessionStorage.getItem("vs:scroll") ?? 0);
    if (y) window.scrollTo(0, y);
    return () => sessionStorage.setItem("vs:scroll", String(window.scrollY));
  }, [shelf.loaded]);
  return (
    <div className="page">
      <Header />
      <main>
        {shelf.loaded && shelf.albums.length === 0 ? (
          <p className="empty">Your shelf is empty. Import a Discogs CSV on the start page or add records with search.</p>
        ) : (
          <ShelfView albums={shelf.albums} covers={shelf.covers} resolved={shelf.resolved} />
        )}
      </main>
      <Footer />
    </div>
  );
}
