import { useEffect, useState } from "react";
import { albumKey } from "../../shared/normalize";
import type { Album } from "../../shared/types";

export interface AddSearchProps {
  query: string;
  owned: Album[];
  searchAlbums(q: string): Promise<Album[]>;
  onAdd(a: Album): Promise<void>;
  /** Present when the shelf has a record: each result can also go on the wishlist. */
  wish?: { has(a: { artist: string; title: string }): boolean; addAlbum(a: Album): Promise<unknown> };
}

// Deezer reads quotes and colons as search syntax; keep the visitor's text plain.
const plain = (q: string) => q.replace(/[":]/g, " ").trim();

/** "Add to shelf" results from Deezer for the text typed in the shelf search. */
export function AddSearch({ query, owned, searchAlbums, onAdd, wish }: AddSearchProps) {
  const [results, setResults] = useState<Album[]>([]);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [added, setAdded] = useState<Set<string>>(new Set());
  // Wished from this list: shown at once, without waiting for the wishlist to reload.
  const [wishedHere, setWishedHere] = useState<Set<string>>(new Set());

  useEffect(() => {
    const q = plain(query);
    if (q.length < 3) { setResults([]); setState("idle"); return; }
    let live = true;
    const t = setTimeout(() => {
      setState("loading");
      searchAlbums(q)
        .then((r) => { if (live) { setResults(r); setState("idle"); } })
        .catch(() => { if (live) setState("error"); });
    }, 400);
    return () => { live = false; clearTimeout(t); };
  }, [query, searchAlbums]);

  if (plain(query).length < 3) return null;
  const ownedKeys = new Set(owned.map((a) => albumKey(a.artist, a.title)));

  return (
    <section className="add-results" aria-label="Add to shelf">
      <div className="section-head"><h2>Add to shelf</h2><span className="muted">From Deezer</span></div>
      {state === "loading" && results.length === 0 && <p className="quiet">Searching…</p>}
      {state === "error" && <p className="quiet">Couldn't search right now. Try again in a moment.</p>}
      {state === "idle" && results.length === 0 && <p className="quiet">No albums found.</p>}
      {results.map((a) => {
        const own = ownedKeys.has(albumKey(a.artist, a.title)) || added.has(a.id);
        const add = async () => { await onAdd(a); setAdded((s) => new Set(s).add(a.id)); };
        // The whole row adds on click (a bigger target); the Add button stays for keyboard and screen readers.
        // Clicks on the button itself are left to the button, so one click adds once.
        return (
          <div
            key={a.id}
            className={own ? "add-row" : "add-row clickable"}
            onClick={own ? undefined : (e) => { if (!(e.target as Element).closest(".add-actions")) void add(); }}
          >
            <div className="add-text">
              <span>{a.title}</span>
              <span className="muted">{[a.artist, a.year].filter(Boolean).join(" · ")}</span>
            </div>
            {own ? (
              <span className="mono muted add-owned">On your shelf</span>
            ) : (
              <div className="add-actions">
                {wish && (wish.has(a) || wishedHere.has(a.id) ? (
                  <span className="mono muted add-owned">Wished ✓</span>
                ) : (
                  <button
                    type="button"
                    className="ghost wish-btn"
                    aria-label={`Add ${a.title} by ${a.artist} to wishlist`}
                    onClick={async () => { await wish.addAlbum(a); setWishedHere((s) => new Set(s).add(a.id)); }}
                  >
                    Add to wishlist
                  </button>
                ))}
                <button
                  type="button"
                  className="ghost"
                  aria-label={`Add ${a.title} by ${a.artist} to shelf`}
                  onClick={() => void add()}
                >
                  Add
                </button>
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
