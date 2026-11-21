import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { colorFromString } from "../../shared/normalize";
import type { Album, CoverInfo, Details, FactsData, Rec, Section } from "../../shared/types";
import { fetchCover, fetchDetails, fetchFacts, fetchRecs } from "../lib/api";
import { fmtDay as fmtDate } from "../lib/dates";
import { visibleRecs } from "../lib/recsFilter";
import { readPhoneView } from "../lib/prefs";
import { useIsPhone } from "../lib/useIsPhone";
import { Sleeve } from "./Sleeve";
import { Spinner } from "./Spinner";
import { placeOf, type Place } from "../lib/place";
import { recordPath } from "../lib/paths";
import { findRecAlbum } from "../lib/useWishActions";
import { loaderEgg } from "../lib/eggs";
import { fetchListen, listenLinks, type ListenExact } from "../lib/listen";


const QUIET: Record<"capped" | "error", string> = {
  capped: "Fun facts are resting until tomorrow.",
  error: "Couldn't load this right now.",
};

export interface WishForRecs {
  has(r: { artist: string; title: string }): boolean;
  addRec(r: Rec): Promise<"added" | "nomatch">;
}

function RecCard({ rec, wish, onOpen }: { rec: Rec; wish?: WishForRecs | undefined; onOpen(r: Rec): Promise<"opened" | "nomatch"> }) {
  const [img, setImg] = useState<string | null>(null);
  const [wishState, setWishState] = useState<"idle" | "busy" | "nomatch">("idle");
  const [openState, setOpenState] = useState<"idle" | "busy" | "nomatch">("idle");
  // The cover and text are one button that opens the album's page (looked up on Deezer on tap); the Wish button is
  // its sibling, never inside it, so both stay reachable for screen readers and keyboards.
  async function open() {
    if (openState === "busy") return;
    setOpenState("busy");
    try { setOpenState((await onOpen(rec)) === "nomatch" ? "nomatch" : "idle"); } catch { setOpenState("nomatch"); }
  }
  useEffect(() => {
    let live = true;
    fetchCover(rec.artist, rec.title)
      .catch(() => null)
      .then((url) => { if (live) setImg(url ?? rec.image ?? null); });
    return () => { live = false; };
  }, [rec.artist, rec.title, rec.image]);
  const tone = colorFromString(rec.artist);

  async function wishIt() {
    if (!wish) return;
    setWishState("busy");
    try { setWishState((await wish.addRec(rec)) === "nomatch" ? "nomatch" : "idle"); } catch { setWishState("nomatch"); }
  }

  return (
    <div className="rec">
      <button type="button" className="rec-open" aria-label={`Open ${rec.title} by ${rec.artist}`}
        aria-busy={openState === "busy"} onClick={() => void open()}>
        {img ? <img src={img} alt="" loading="lazy" />
          : <span className="placeholder" aria-hidden="true" style={{ background: tone.color }} />}
        <span className="rec-name"><span className="cell-artist">{rec.artist}</span><i>{rec.title}</i></span>
      </button>
      <span className="muted rec-why">{rec.why}</span>
      {wish && (wish.has(rec) ? (
        <span className="mono muted rec-wished">Wished ✓</span>
      ) : (
        <span className="rec-wish">
          <button type="button" className="ghost wish-btn" aria-label={`Wish for ${rec.title} by ${rec.artist}`}
            disabled={wishState === "busy"} onClick={() => void wishIt()}>
            ＋ Wish
          </button>
          {wishState === "nomatch" && <span className="muted rec-nomatch" role="status">Couldn't find this one to wish for</span>}
        </span>
      ))}
      {openState === "nomatch" && <span className="muted rec-nomatch" role="status">Couldn't find this one</span>}
    </div>
  );
}

export interface RecordViewProps {
  album: Album;
  cover: CoverInfo | undefined;
  shelf: Album[];
  /** Absent on someone else's shelf: no Remove button. */
  onRemove?: (id: string) => Promise<void>;
  /** Where the back link and Escape go; your shelf by default. */
  backTo?: string;
  backLabel?: string;
  /** "＋ Wish" on suggestions (into the viewer's own wishlist, also on a friend's record page). */
  wish?: WishForRecs | undefined;
  /**
   * Where the album is for this viewer; "shelf" unless said. In "none" the page shows details and listen links only:
   * fun facts and suggestions come from the language model, so they are never asked for an album nobody kept.
   */
  place?: Place;
  /** The viewer's wishes, so a suggestion they wished under another id opens their copy. */
  wishes?: Album[];
  onAddShelf?: () => Promise<void>;
  onAddWish?: () => Promise<void>;
  /** "Got it": the wish moves to the shelf; the page stays and becomes a shelf page. */
  onTake?: () => Promise<void>;
  onRemoveWish?: () => Promise<void>;
}

export function RecordView({
  album, cover, shelf, onRemove, backTo = "/shelf", backLabel, wish, place = "shelf", wishes, onAddShelf, onAddWish, onTake,
  onRemoveWish,
}: RecordViewProps) {
  const saved = place !== "none";
  const navigate = useNavigate();
  const isPhone = useIsPhone();
  const [details, setDetails] = useState<Section<Details> | null>(null);
  const [facts, setFacts] = useState<Section<FactsData> | null>(null);
  const [recs, setRecs] = useState<Section<{ recs: Rec[] }> | null>(null);
  const [page, setPage] = useState(0);
  const [listen, setListen] = useState<ListenExact>({ apple: null, deezer: null });

  useEffect(() => {
    let live = true;
    setListen({ apple: null, deezer: null });
    fetchListen(album).then((l) => { if (live) setListen(l); });
    return () => { live = false; };
  }, [album.id, album.artist, album.title]);

  // A new album (going from one record page to the next keeps this component): drop everything the last one loaded.
  useEffect(() => {
    setDetails(null);
    setFacts(null);
    setRecs(null);
    setPage(0);
  }, [album.id]);

  useEffect(() => {
    let live = true;
    if (album.discogsReleaseId) fetchDetails(album.discogsReleaseId).then((d) => live && setDetails(d));
    return () => { live = false; };
  }, [album.id, album.discogsReleaseId]);

  // Model-made parts (the cost guard): fun facts for an album on the shelf or the wishlist; suggestions only for one on
  // the shelf ("Not on your shelf yet" is about growing what you own, not about a record you're still wishing for).
  // Each is asked again when the album lands where it applies.
  const onShelf = place === "shelf";
  useEffect(() => {
    if (!saved) return;
    let live = true;
    fetchFacts(album.artist, album.title).then((f) => live && setFacts(f));
    return () => { live = false; };
  }, [album.id, album.artist, album.title, saved]);
  useEffect(() => {
    if (!onShelf) return;
    let live = true;
    fetchRecs(album.artist, album.title).then((r) => live && setRecs(r));
    return () => { live = false; };
  }, [album.id, album.artist, album.title, onShelf]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [album.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") navigate(backTo); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate, backTo]);

  const d = details?.status === "ok" ? details.data : null;
  // The pressing (Discogs date, else the CSV year) and the album's first release (MusicBrainz) can differ: a reissue.
  const pressing = d?.released ? fmtDate(d.released) : album.year ? String(album.year) : null;
  const pressingYear = d?.released ? Number(d.released.slice(0, 4)) : album.year;
  const reissue = album.originalYear != null && pressingYear != null && pressingYear !== album.originalYear;
  const rows: [string, string | null, boolean?][] = [
    ["Released", reissue ? String(album.originalYear) : pressing ?? (album.originalYear != null ? String(album.originalYear) : null)],
    ["Pressing", reissue ? pressing : null],
    ["Label", album.labels.join(" · ") || null],
    ["Cat. no.", album.catalogNos[0] ?? null, true],
    ["Format", album.format || null],
    ["Style", d ? (d.styles.length ? d.styles : d.genres).join(", ") || null : null],
    ["On shelf", album.dateAdded ? `Since ${fmtDate(album.dateAdded)}` : null],
  ];

  const allRecs = recs?.status === "ok" ? recs.data.recs : [];
  const shown = visibleRecs(allRecs, shelf, album.artist, 0, 5 * (page + 1));
  const more = visibleRecs(allRecs, shelf, album.artist, shown.length, 1).length > 0;
  const tone = cover?.color ? cover : colorFromString(album.labels[0] ?? album.artist);
  const egg = loaderEgg(album.artist, album.title);

  // A suggestion's page: your own copy if you have it (matched by artist and title), else the Deezer album, which
  // travels in router state with the way back here.
  const here = useLocation().pathname;
  async function openRec(r: Rec): Promise<"opened" | "nomatch"> {
    const found = await findRecAlbum(r);
    if (!found) return "nomatch";
    const { copy } = placeOf(found, shelf, wishes ?? []);
    navigate(recordPath(copy ?? found), { state: { album: copy ?? found, from: here } });
    return "opened";
  }

  // One list action at a time: two quick taps (Add to shelf, then Add to wishlist) could otherwise land the album in
  // both lists, since each reads the other list before the first write lands.
  const acting = useRef(false);
  const [busy, setBusy] = useState(false);
  async function act(fn?: () => Promise<void>) {
    if (!fn || acting.current) return;
    acting.current = true;
    setBusy(true);
    try { await fn(); } finally { acting.current = false; setBusy(false); }
  }

  async function remove() {
    await onRemove?.(album.id);
    navigate(backTo);
  }

  const title = (
    <div className="record-title">
      <span className="muted">{album.artist}</span>
      <h1>{album.title}</h1>
      <nav className="listen" aria-label="Listen on">
        {listenLinks(album, listen).map((l) => (
          <a key={l.label} href={l.href} target="_blank" rel="noopener noreferrer" className="listen-link"
            title={l.exact ? `Open on ${l.label}` : `Search ${l.label}`}>
            {l.label}
          </a>
        ))}
      </nav>
    </div>
  );

  return (
    <div className="record">
      <aside className="record-side">
        <Link to={backTo} className="back">{backLabel ?? (isPhone && readPhoneView() === "crate" ? "← Crate" : "← Back to shelf")}</Link>
        {/* On a phone the title sits right under the sleeve; on desktop it heads the right column. */}
        {isPhone && <><Sleeve album={album} cover={cover} />{title}</>}
        {isPhone ? null : cover?.url ? <img className="record-cover" src={cover.url} alt={`${album.title} by ${album.artist}`} />
          : <div className="record-cover placeholder" style={{ background: tone.color, color: tone.ink }}><span>{album.title}</span></div>}
        <dl className="facts-list">
          {rows.filter(([, v]) => v).map(([k, v, mono]) => (
            <div key={k}><dt>{k}</dt><dd className={mono ? "mono" : undefined}>{v}</dd></div>
          ))}
        </dl>
        {place === "shelf" && onRemove && <button type="button" className="ghost" onClick={remove}>Remove from shelf</button>}
        {place === "wishlist" && (
          <div className="record-actions">
            {onTake && <button type="button" className="pill-btn on" disabled={busy} onClick={() => void act(onTake)}>Got it</button>}
            {onRemoveWish && (
              <button type="button" className="ghost" disabled={busy}
                onClick={() => void act(async () => { await onRemoveWish(); navigate(backTo); })}>Remove from wishlist</button>
            )}
          </div>
        )}
        {place === "none" && (
          <div className="record-actions">
            {onAddShelf && <button type="button" className="pill-btn on" disabled={busy} onClick={() => void act(onAddShelf)}>Add to shelf</button>}
            {onAddWish && <button type="button" className="ghost" disabled={busy} onClick={() => void act(onAddWish)}>Add to wishlist</button>}
          </div>
        )}
      </aside>

      <main className="record-main">
        {!isPhone && title}

        {!saved && <p className="quiet record-unsaved">Add it to your shelf or wishlist to see fun facts and suggestions.</p>}
        {saved && facts === null && <section className="loading"><Spinner label="Finding fun facts…" egg={egg} /></section>}
        {saved && facts && facts.status !== "empty" && (
          <section>
            <div className="section-head">
              <h2>Fun facts</h2>
              {facts.status === "ok" && <a href={facts.data.source.url} target="_blank" rel="noreferrer" className="muted">Source: Wikipedia ↗</a>}
            </div>
            {facts.status === "ok"
              ? facts.data.facts.map((f, i) => (
                  <div key={i} className="fact"><span className="mono">{String(i + 1).padStart(2, "0")}</span><p>{f.text}</p></div>
                ))
              : <p className="quiet">{QUIET[facts.status]}</p>}
          </section>
        )}

        {onShelf && recs === null && <section className="loading"><Spinner label="Digging for records you don't own yet…" egg={egg} /></section>}
        {onShelf && recs && (recs.status === "capped" || recs.status === "error" || shown.length > 0) && (
          <section>
            <div className="section-head">
              <h2>Not on your shelf yet</h2>
              <span className="muted">From related artists on Deezer, ranked by Claude</span>
            </div>
            {shown.length > 0 ? (
              <div className="recs">{shown.map((r) => <RecCard key={`${r.artist}|${r.title}`} rec={r} wish={wish} onOpen={openRec} />)}</div>
            ) : (
              <p className="quiet">{recs.status === "capped" ? "Recommendations are resting until tomorrow." : QUIET.error}</p>
            )}
            {more && <button type="button" className="ghost more" onClick={() => setPage((p) => p + 1)}>More</button>}
          </section>
        )}
      </main>
    </div>
  );
}
