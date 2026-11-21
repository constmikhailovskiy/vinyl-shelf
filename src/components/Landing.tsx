import { useEffect, useState, type DragEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { parseDiscogsCsv } from "../lib/csv";
import { loadShelf, mergeAlbums, saveShelf } from "../lib/store";
import { FilmBackdrop } from "./FilmBackdrop";
import { Header } from "./Header";
import { Mark } from "./Mark";

const WRONG_FILE = "This doesn't look like a Discogs collection export. On Discogs: Collection → Export → Download.";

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
    const result = parseDiscogsCsv(await file.text());
    if (!("albums" in result)) {
      setError(WRONG_FILE);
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
          <Mark size="0.78em" fine />
        </h1>
        <p>Build your shelf record by record, or bring it over from Discogs. Every record gets its real cover, a few facts, and albums you don't own yet.</p>
      </section>

      {count > 0 && (
        <Link to="/shelf" className="row">
          {`Open your shelf (${count} records)`}
        </Link>
      )}
      {/* Most people have no Discogs account: starting from scratch is the main way in. */}
      {count === 0 ? (
        <Link to="/shelf?add=1" className="row">
          <span>Start from scratch</span>
          <span className="row-arrow" aria-hidden="true">→</span>
        </Link>
      ) : (
        <button type="button" className="row" aria-expanded={confirmFresh} onClick={() => setConfirmFresh((v) => !v)}>
          <span>Start from scratch</span>
          <span className="row-arrow" aria-hidden="true">→</span>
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
        <div><span className="mono muted">01</span><span>Search and add</span><span className="muted">One record at a time, from the ones you own.</span></div>
        <div><span className="mono muted">02</span><span>Or import from Discogs</span><span className="muted">Collection → Export, then drop the CSV here.</span></div>
        <div><span className="mono muted">03</span><span>Pull a record</span><span className="muted">Fun facts and what to hear next.</span></div>
      </div>
    </div>
  );
}
