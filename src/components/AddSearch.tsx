import { useEffect, useState } from "react";
import { albumKey } from "../../shared/normalize";
import type { Album } from "../../shared/types";

export interface AddSearchProps {
  query: string;
  owned: Album[];
  searchMb(q: string): Promise<Album[]>;
  onAdd(a: Album): Promise<void>;
}

// MusicBrainz query syntax characters would break a plain-text search.
const plain = (q: string) => q.replace(/[+\-!(){}[\]^"~*?:\\/&|]/g, " ").trim();

/** "Add to shelf" results from MusicBrainz for the text typed in the shelf search. */
export function AddSearch({ query, owned, searchMb, onAdd }: AddSearchProps) {
  const [results, setResults] = useState<Album[]>([]);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [added, setAdded] = useState<Set<string>>(new Set());

  useEffect(() => {
    const q = plain(query);
    if (q.length < 3) { setResults([]); setState("idle"); return; }
    let live = true;
    const t = setTimeout(() => {
      setState("loading");
      searchMb(q)
        .then((r) => { if (live) { setResults(r); setState("idle"); } })
        .catch(() => { if (live) setState("error"); });
    }, 400);
    return () => { live = false; clearTimeout(t); };
  }, [query, searchMb]);

  if (plain(query).length < 3) return null;
  const ownedKeys = new Set(owned.map((a) => albumKey(a.artist, a.title)));

  return (
    <section className="add-results" aria-label="Add to shelf">
      <div className="section-head"><h2>Add to shelf</h2><span className="muted">From MusicBrainz</span></div>
      {state === "loading" && results.length === 0 && <p className="quiet">Searching…</p>}
      {state === "error" && <p className="quiet">Couldn't search MusicBrainz right now.</p>}
      {state === "idle" && results.length === 0 && <p className="quiet">No albums found.</p>}
      {results.map((a) => {
        const own = ownedKeys.has(albumKey(a.artist, a.title)) || added.has(a.id);
        return (
          <div key={a.id} className="add-row">
            <div className="add-text">
              <span>{a.title}</span>
              <span className="muted">{[a.artist, a.year].filter(Boolean).join(" · ")}</span>
            </div>
            {own ? (
              <span className="mono muted add-owned">On your shelf</span>
            ) : (
              <button
                type="button"
                className="ghost"
                aria-label={`Add ${a.title} by ${a.artist} to shelf`}
                onClick={async () => { await onAdd(a); setAdded((s) => new Set(s).add(a.id)); }}
              >
                Add
              </button>
            )}
          </div>
        );
      })}
    </section>
  );
}
