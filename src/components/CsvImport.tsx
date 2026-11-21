import { useState, type DragEvent } from "react";

/** A ghost button that picks a CSV, and takes one dropped on it too. */
export function CsvImport({ id, label, name, onFile }: { id: string; label: string; name: string; onFile(f: File): void }) {
  const [dragging, setDragging] = useState(false);
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files[0];
    if (f) onFile(f);
  };
  return (
    <>
      <label htmlFor={id} className={`ghost csv-import${dragging ? " dragging" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop}>
        {label}
      </label>
      <input id={id} className="visually-hidden" type="file" accept=".csv,text/csv" aria-label={name}
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
    </>
  );
}
