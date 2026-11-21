import { useEffect, useState, type DragEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { readCollection } from "../lib/csv";
import { loadShelf, mergeAlbums, saveShelf } from "../lib/store";
import { FilmBackdrop } from "./FilmBackdrop";
import { Header } from "./Header";
import { HeroPlatter } from "./HeroPlatter";
import { count as plural } from "../lib/plural";


export function Landing() {
  const navigate = useNavigate();
  const [count, setCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [confirmFresh, setConfirmFresh] = useState(false);

  useEffect(() => {
    loadShelf().then((s) => setCount(s.length)).catch(() => setCount(0));
  }, []);

  async function importFile(file: File | undefined) {
    if (!file) return;
    const result = readCollection(await file.text());
    if (!("albums" in result)) {
      setError(result.error);
      return;
    }
    setError(null);
    await saveShelf(mergeAlbums(await loadShelf(), result.albums));
    navigate("/shelf");
  }

  /** Start over: the shelf in this browser is emptied (after asking), then search opens to add the first record. */
  async function startFresh() {
    await saveShelf([]);
    try { sessionStorage.removeItem("vs:crate"); sessionStorage.removeItem("vs:scroll"); } catch { /* storage blocked */ }
    navigate("/shelf?add=1");
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    void importFile(e.dataTransfer.files[0]);
  }

  return (
    <div className="landing">
      <FilmBackdrop />
      <Header />
      <section className="hero">
        <h1 aria-label="Your records">
          Your records
          <HeroPlatter />
        </h1>
        <p>Build your shelf record by record, or bring it over from Discogs. Every record gets its real cover, a few facts, and albums you don't own yet.</p>
      </section>

      {count > 0 && (
        <Link to="/shelf" className="row">
          {`Open your shelf (${plural(count, "record")})`}
        </Link>
      )}
      {/* Most people have no Discogs account: starting from scratch is the main way in. */}
      {count === 0 ? (
        <Link to="/shelf?add=1" className="row">
          <span>Start from scratch</span>
          <span className="row-arrow" aria-hidden="true"><ArrowIcon /></span>
        </Link>
      ) : (
        <button type="button" className="row" aria-expanded={confirmFresh} onClick={() => setConfirmFresh((v) => !v)}>
          <span>Start from scratch</span>
          <span className="row-arrow" aria-hidden="true"><ArrowIcon /></span>
        </button>
      )}
      {confirmFresh && count > 0 && (
        <div className="row-confirm" role="group" aria-label="Start from scratch">
          <p>{`This removes your ${count} record${count === 1 ? "" : "s"} from this browser.`}</p>
          <div className="row-confirm-actions">
            <button type="button" className="pill-btn on" onClick={() => void startFresh()}>Yes, start over</button>
            <button type="button" className="ghost" onClick={() => setConfirmFresh(false)}>Keep my shelf</button>
          </div>
        </div>
      )}

      <label
        htmlFor="csv-file"
        className={`row secondary${dragging ? " dragging" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <span>Import from Discogs</span>
        <span className="row-tag">CSV</span>
      </label>
      <input
        id="csv-file"
        className="visually-hidden"
        type="file"
        accept=".csv,text/csv"
        aria-label="Import from Discogs"
        onChange={(e) => void importFile(e.target.files?.[0])}
      />
      {error && <p className="row-error" role="alert">{error}</p>}

      <div className="steps">
        {/* The first two steps do what they say: open the shelf's search, or pick (or take a dropped) Discogs file. */}
        <Link to="/shelf?add=1" className="step-action">
          <span className="mono muted">01</span><span>Search and add</span><span className="muted">One record at a time, from the ones you own.</span>
        </Link>
        <label htmlFor="csv-file" className={`step-action${dragging ? " dragging" : ""}`}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop}>
          <span className="mono muted">02</span><span>Or import from Discogs</span><span className="muted">Collection → Export, then pick or drop the CSV here.</span>
        </label>
        <div><span className="mono muted">03</span><span>Pull a record</span><span className="muted">Fun facts and what to hear next.</span></div>
      </div>
    </div>
  );
}

/** The row's arrow, drawn: a text "→" sits on the baseline, so it never centres in the circle (worst on phones). */
function ArrowIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}
