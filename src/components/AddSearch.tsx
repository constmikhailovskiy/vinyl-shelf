import { useEffect, useRef, useState } from "react";
import type { Album } from "../../shared/types";

/** One thing a search result can be added to (the shelf, or the wishlist). */
export interface AddAction {
  /** Button text, short: "Add", "Wish", "I own it". */
  label: string;
  /** Spoken button name for one result, e.g. "Add Spooky by Lush to shelf". */
  name(a: Album): string;
  /** Status once there: "On your shelf", "Wished ✓". */
  done: string;
  has(a: Album): boolean;
  add(a: Album): Promise<unknown>;
  /** Takes back an add made from this list (offered as Undo in the row). */
  undo?(a: Album): Promise<unknown>;
  /** Spoken name of that Undo, e.g. "Undo adding Spooky". */
  undoName?(a: Album): string;
}

export interface AddSearchProps {
  query: string;
  searchAlbums(q: string): Promise<Album[]>;
  heading: string;
  /** What a tap on the row does: the list you're on. */
  primary: AddAction;
  /** The other list, as a quieter button. */
  secondary?: AddAction | undefined;
  /** Once the secondary has it, the primary is off (an owned record can't be wished for). */
  secondaryBlocks?: boolean;
}

// Deezer reads quotes and colons as search syntax; keep the visitor's text plain.
const plain = (q: string) => q.replace(/[":]/g, " ").trim();

/** Deezer results for what's typed in a list's search: added to that list by a tap, or to the other by its button. */
export function AddSearch({ query, searchAlbums, heading, primary, secondary, secondaryBlocks = false }: AddSearchProps) {
  const [results, setResults] = useState<Album[]>([]);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  // Added from this list, shown at once (before the list reloads); `primaryHere` rows offer Undo.
  const [primaryHere, setPrimaryHere] = useState<Set<string>>(new Set());
  const [secondaryHere, setSecondaryHere] = useState<Set<string>>(new Set());
  // Adds still being saved, so an Undo tapped straight away waits for its add instead of racing it.
  const pending = useRef(new Map<string, Promise<unknown>>());
  const without = (id: string) => (s: Set<string>) => { const n = new Set(s); n.delete(id); return n; };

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

  return (
    <section className="add-results" aria-label={heading}>
      <div className="section-head"><h2>{heading}</h2><span className="muted">From Deezer</span></div>
      {state === "loading" && results.length === 0 && <p className="quiet">Searching…</p>}
      {state === "error" && <p className="quiet">Couldn't search right now. Try again in a moment.</p>}
      {state === "idle" && results.length === 0 && <p className="quiet">No albums found.</p>}
      {results.map((a) => {
        const inPrimary = primary.has(a) || primaryHere.has(a.id);
        const inSecondary = !!secondary && (secondary.has(a) || secondaryHere.has(a.id));
        const blocked = inSecondary && secondaryBlocks;
        const open = !inPrimary && !blocked;
        // Marked at once, so Undo is there right after the tap.
        const addPrimary = async () => {
          setPrimaryHere((s) => new Set(s).add(a.id));
          const p = primary.add(a);
          pending.current.set(a.id, p);
          try { await p; } catch { setPrimaryHere(without(a.id)); } finally { pending.current.delete(a.id); }
        };
        const undo = async () => {
          await pending.current.get(a.id)?.catch(() => {});
          await primary.undo?.(a);
          setPrimaryHere(without(a.id));
        };
        const addSecondary = async () => {
          if (!secondary) return;
          await secondary.add(a);
          setSecondaryHere((s) => new Set(s).add(a.id));
        };
        // The whole row adds to this list on click (a bigger target); the buttons stay for keyboard and screen
        // readers. Clicks on the buttons are left to them, so one click adds once.
        return (
          <div
            key={a.id}
            className={open ? "add-row clickable" : "add-row"}
            onClick={open ? (e) => { if (!(e.target as Element).closest(".add-actions")) void addPrimary(); } : undefined}
          >
            <div className="add-text">
              <span>{a.title}</span>
              <span className="muted">{[a.artist, a.year].filter(Boolean).join(" · ")}</span>
            </div>
            {inPrimary && primaryHere.has(a.id) && primary.undo ? (
              <span className="add-undo" role="status">
                <span className="mono muted add-owned">{`${primary.done}${primary.done.endsWith("✓") ? "" : " ✓"}`}</span>
                <button type="button" className="link-btn" aria-label={primary.undoName?.(a) ?? `Undo ${a.title}`} onClick={() => void undo()}>
                  Undo
                </button>
              </span>
            ) : inPrimary ? (
              <span className="mono muted add-owned">{primary.done}</span>
            ) : blocked ? (
              <span className="mono muted add-owned">{secondary!.done}</span>
            ) : (
              <div className="add-actions">
                {secondary && (inSecondary ? (
                  <span className="mono muted add-owned">{secondary.done}</span>
                ) : (
                  <button type="button" className="ghost wish-btn" aria-label={secondary.name(a)} onClick={() => void addSecondary()}>
                    {secondary.label}
                  </button>
                ))}
                <button type="button" className="ghost add-primary" aria-label={primary.name(a)} onClick={() => void addPrimary()}>
                  {primary.label}
                </button>
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
