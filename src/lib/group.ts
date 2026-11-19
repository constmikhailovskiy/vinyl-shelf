import type { Album } from "../../shared/types";

export type SortKey = "label" | "artist" | "year" | "added";
export interface Group { name: string; items: Album[] }

const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });
const monthFmt = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });

function groupBy(albums: Album[], nameOf: (a: Album) => string): Map<string, Album[]> {
  const m = new Map<string, Album[]>();
  for (const a of albums) {
    const k = nameOf(a);
    m.set(k, [...(m.get(k) ?? []), a]);
  }
  return m;
}

const byArtistThenYear = (a: Album, b: Album) =>
  collator.compare(a.artist, b.artist) || (a.year ?? 0) - (b.year ?? 0) || collator.compare(a.title, b.title);

/** Groups for the shelf, in display order. */
export function groupAlbums(albums: Album[], key: SortKey): Group[] {
  if (key === "label") {
    const m = groupBy(albums, (a) => a.labels[0] ?? "No label");
    return [...m.entries()]
      .sort(([x], [y]) => collator.compare(x, y))
      .map(([name, items]) => ({ name, items: [...items].sort(byArtistThenYear) }));
  }
  if (key === "artist") {
    const m = groupBy(albums, (a) => {
      const ch = a.artist.normalize("NFKD").charAt(0).toUpperCase();
      return /\p{L}/u.test(ch) ? ch : "#";
    });
    return [...m.entries()]
      .sort(([x], [y]) => (x === "#" ? 1 : y === "#" ? -1 : collator.compare(x, y)))
      .map(([name, items]) => ({ name, items: [...items].sort(byArtistThenYear) }));
  }
  if (key === "year") {
    const m = groupBy(albums, (a) => (a.year ? `${Math.floor(a.year / 10) * 10}s` : "Unknown year"));
    return [...m.entries()]
      .sort(([x], [y]) => (x.startsWith("U") ? 1 : y.startsWith("U") ? -1 : x.localeCompare(y)))
      .map(([name, items]) => ({ name, items: [...items].sort((a, b) => (a.year ?? 0) - (b.year ?? 0) || byArtistThenYear(a, b)) }));
  }
  const sorted = [...albums].sort((a, b) => (b.dateAdded ?? "").localeCompare(a.dateAdded ?? ""));
  const m = groupBy(sorted, (a) => (a.dateAdded ? monthFmt.format(new Date(`${a.dateAdded}Z`)) : "Unknown date"));
  return [...m.entries()].map(([name, items]) => ({ name, items }));
}
