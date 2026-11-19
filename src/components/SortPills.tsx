import type { SortKey } from "../lib/group";

const LABELS: Record<SortKey, string> = { label: "Label", artist: "Artist", year: "Year", added: "Added" };

export function SortPills({ value, onChange }: { value: SortKey; onChange(k: SortKey): void }) {
  return (
    <div className="pills" role="group" aria-label="Sort">
      {(Object.keys(LABELS) as SortKey[]).map((k) => (
        <button key={k} type="button" className="pill" aria-pressed={k === value} onClick={() => onChange(k)}>
          {LABELS[k]}
        </button>
      ))}
    </div>
  );
}
