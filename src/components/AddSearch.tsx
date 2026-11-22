import { useEffect, useRef, useState } from "react";
import type { Album, SearchAlbum } from "../../shared/types";
import { fetchAlbumInfo, fetchMeta } from "../lib/api";
import { listenLinks } from "../lib/listen";

/** One thing a search result can be added to (the shelf, or the wishlist). */
export interface AddAction {
  /** Button text, short: "Add", "Wish", "I own it". */
  label: string;
  /** The same in the details panel, where there's room: "Add to shelf". */
  longLabel?: string;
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
  searchAlbums(q: string): Promise<SearchAlbum[]>;
  heading: string;
  /** What a tap on the row does: the list you're on. */
  primary: AddAction;
  /** The other list, as a quieter button. */
  secondary?: AddAction | undefined;
  /** Once the secondary has it, the primary is off (an owned record can't be wished for). */
  secondaryBlocks?: boolean;
  /** A result's details, fetched only when it's opened (tests pass their own). */
  loadInfo?: (a: SearchAlbum) => Promise<ResultInfo>;
}

/** What an opened result shows beyond its row: the original year and label, track count and length. */
export interface ResultInfo { year: number | null; label: string | null; tracks?: number; durationSec?: number }

/**
 * One Deezer album request (label, tracks, length) and one MusicBrainz lookup (the original year; cached for everyone):
 * only for the result someone opens, never for the whole list. No language model involved.
 */
async function defaultLoadInfo(a: SearchAlbum): Promise<ResultInfo> {
  const [info, meta] = await Promise.allSettled([
    a.deezerAlbumId ? fetchAlbumInfo(String(a.deezerAlbumId)) : Promise.resolve(null),
    fetchMeta(a, a.labels.length === 0),
  ]);
  const i = info.status === "fulfilled" ? info.value : null;
  const m = meta.status === "fulfilled" ? meta.value : null;
  return {
    year: m?.originalYear ?? null,
    label: i?.album.labels[0] ?? m?.label ?? null,
    ...((i?.tracks ?? a.tracks) !== undefined ? { tracks: (i?.tracks ?? a.tracks)! } : {}),
    ...(i?.durationSec !== undefined ? { durationSec: i.durationSec } : {}),
  };
}

/** A search result as saved: without the cover and track count that only the result rows use. */
const toRecord = ({ cover: _c, tracks: _t, ...album }: SearchAlbum): Album => album;

const kind = (a: SearchAlbum) => [a.artist, a.format, a.tracks ? `${a.tracks} tracks` : null].filter(Boolean).join(" · ");
const infoLine = (i: ResultInfo) => [
  i.year ? `Released ${i.year}` : null, i.label, i.tracks ? `${i.tracks} tracks` : null,
  i.durationSec ? `${Math.round(i.durationSec / 60)} min` : null,
].filter(Boolean).join(" · ");

// Deezer reads quotes and colons as search syntax; keep the visitor's text plain.
const plain = (q: string) => q.replace(/[":]/g, " ").trim();

/** Deezer results for what's typed in a list's search: added to that list by a tap, or to the other by its button. */
export function AddSearch({ query, searchAlbums, heading, primary, secondary, secondaryBlocks = false, loadInfo = defaultLoadInfo }: AddSearchProps) {
  const [results, setResults] = useState<SearchAlbum[]>([]);
  // One result open at a time, with its details once they arrive.
  const [openId, setOpenId] = useState<string | null>(null);
  const [infos, setInfos] = useState<Record<string, ResultInfo>>({});
  function toggle(a: SearchAlbum) {
    const next = openId === a.id ? null : a.id;
    setOpenId(next);
    if (next && !infos[a.id]) {
      loadInfo(a).then((info) => setInfos((m) => ({ ...m, [a.id]: info }))).catch(() => {});
    }
  }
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
          const p = primary.add(toRecord(a));
          pending.current.set(a.id, p);
          try { await p; } catch { setPrimaryHere(without(a.id)); } finally { pending.current.delete(a.id); }
        };
        const undo = async () => {
          await pending.current.get(a.id)?.catch(() => {});
          await primary.undo?.(toRecord(a));
          setPrimaryHere(without(a.id));
        };
        const addSecondary = async () => {
          if (!secondary) return;
          await secondary.add(toRecord(a));
          setSecondaryHere((s) => new Set(s).add(a.id));
        };
        const isOpen = openId === a.id;
        const info = infos[a.id] ?? { year: null, label: null, ...(a.tracks !== undefined ? { tracks: a.tracks } : {}) };
        const deezer = a.deezerAlbumId ? `https://www.deezer.com/album/${a.deezerAlbumId}` : null;
        // A tap on the row opens its details (it doesn't add); the quick buttons still add in one tap.
        return (
          <div key={a.id} className={isOpen ? "add-item open" : "add-item"}>
          <div
            className="add-row clickable"
            onClick={(e) => { if (!(e.target as Element).closest(".add-actions, .add-undo, .add-open")) toggle(a); }}
          >
            <button type="button" className="add-open" aria-expanded={isOpen} aria-controls={`details-${a.id}`}
              aria-label={`${a.title}, ${kind(a)}`} onClick={() => toggle(a)}>
              {a.cover ? <img className="add-cover" src={a.cover} alt="" loading="lazy" /> : <span className="add-cover placeholder" aria-hidden="true" />}
              <span className="add-text">
                <span>{a.title}</span>
                <span className="muted">{kind(a)}</span>
              </span>
            </button>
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
          {isOpen && (
            <div className="add-details" id={`details-${a.id}`}>
              {a.cover ? <img className="add-details-cover" src={a.cover.replace("250x250", "500x500")} alt={`${a.title} by ${a.artist}`} />
                : <span className="add-details-cover placeholder" aria-hidden="true" />}
              <div className="add-details-body">
                <p className="add-details-line">{infoLine(info) || "Looking up the details…"}</p>
                <nav className="listen" aria-label="Listen on">
                  {listenLinks(a, { apple: null, deezer }).map((l) => (
                    <a key={l.label} href={l.href} target="_blank" rel="noopener noreferrer" className="listen-link">{l.label}</a>
                  ))}
                </nav>
                {inPrimary ? <span className="mono muted add-owned">{primary.done}</span>
                  : blocked ? <span className="mono muted add-owned">{secondary!.done}</span> : (
                  <div className="record-actions">
                    <button type="button" className="pill-btn on" onClick={() => void addPrimary()}>{primary.longLabel ?? primary.label}</button>
                    {secondary && (inSecondary ? <span className="mono muted add-owned">{secondary.done}</span> : (
                      <button type="button" className="ghost" onClick={() => void addSecondary()}>{secondary.longLabel ?? secondary.label}</button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
          </div>
        );
      })}
    </section>
  );
}
