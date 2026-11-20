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
        <p>Import your Discogs collection. Every record gets its real cover, a few facts, and albums you don't own yet.</p>
      </section>

      {count > 0 && (
        <Link to="/shelf" className="row">
          {`Open your shelf (${count} records)`}
        </Link>
      )}
      <label
        htmlFor="csv-file"
        className={`row${dragging ? " dragging" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <span>Import from Discogs</span>
        <span className="row-arrow" aria-hidden="true">→</span>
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
      <Link to="/shelf?add=1" className="row secondary">
        <span>Start from scratch</span>
        <span className="row-tag">Search</span>
      </Link>

      <div className="steps">
        <div><span className="mono muted">01</span><span>Export from Discogs</span><span className="muted">Collection → Export → Download.</span></div>
        <div><span className="mono muted">02</span><span>Drop the file here</span><span className="muted">It stays in your browser.</span></div>
        <div><span className="mono muted">03</span><span>Pull a record</span><span className="muted">Fun facts and what to hear next.</span></div>
      </div>
    </div>
  );
}
