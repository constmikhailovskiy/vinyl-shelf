import { useState, type DragEvent } from "react";

/**
 * Import as a page action: a round icon (a tray with an arrow coming in, the mirror of Share's arrow going out)
 * at the right edge beside Share. It picks a CSV, and takes one dropped on it too. `title` is the hover label.
 */
export function CsvImport({ id, title, name, onFile }: { id: string; title: string; name: string; onFile(f: File): void }) {
  const [dragging, setDragging] = useState(false);
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files[0];
    if (f) onFile(f);
  };
  return (
    <>
      <label htmlFor={id} title={title} className={`share-btn csv-import${dragging ? " dragging" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"
          strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3v12M7 10l5 5 5-5" />
          <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
        </svg>
      </label>
      <input id={id} className="visually-hidden" type="file" accept=".csv,text/csv" aria-label={name}
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
    </>
  );
}
