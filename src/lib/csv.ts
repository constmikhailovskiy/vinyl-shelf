import Papa from "papaparse";
import { cleanArtist } from "../../shared/normalize";
import type { Album } from "../../shared/types";

type Row = Record<string, string | undefined>;
const REQUIRED = ["Artist", "Title", "release_id"];

function list(cell: string | undefined): string[] {
  const parts = (cell ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return [...new Set(parts)];
}

function discs(format: string): number {
  const m = /^(\d+)x/.exec(format.trim());
  return m ? Number(m[1]) : 1;
}

export type DiscogsExport = "collection" | "wantlist";

/**
 * Parse a Discogs CSV export into albums. Collection and wantlist exports share the record columns; only the
 * collection one has CollectionFolder, which is how `kind` tells them apart.
 */
export function parseDiscogsCsv(text: string): { albums: Album[]; kind: DiscogsExport } | { error: "not_discogs" | "empty" } {
  if (!text.trim()) return { error: "empty" };
  const parsed = Papa.parse<Row>(text, { header: true, skipEmptyLines: true });
  const fields = parsed.meta.fields ?? [];
  if (!REQUIRED.every((f) => fields.includes(f))) return { error: "not_discogs" };

  const albums: Album[] = [];
  for (const row of parsed.data) {
    const releaseId = Number(row.release_id);
    if (!Number.isInteger(releaseId) || releaseId <= 0) continue;
    const year = Number(row.Released);
    const format = (row.Format ?? "").trim();
    const added = (row["Date Added"] ?? "").trim();
    albums.push({
      id: `discogs:${releaseId}`,
      artist: cleanArtist(row.Artist ?? ""),
      title: (row.Title ?? "").trim(),
      year: Number.isInteger(year) && year > 0 ? year : null,
      labels: list(row.Label),
      catalogNos: list(row["Catalog#"]),
      format,
      discs: discs(format),
      dateAdded: added ? added.replace(" ", "T") : null,
      discogsReleaseId: releaseId,
    });
  }
  if (albums.length === 0) return { error: "empty" };
  return { albums, kind: fields.includes("CollectionFolder") ? "collection" : "wantlist" };
}

/** Why a file was refused, worded for the place you dropped it. */
export const NOT_COLLECTION = "This doesn't look like a Discogs collection export. On Discogs: Collection → Export → Download.";
export const WANTLIST_NOT_COLLECTION = "This looks like your wantlist, not your collection. On Discogs: Collection → Export → Download.";

/** A collection export's albums, or the message to show (a wantlist would put wished records on the shelf). */
export function readCollection(text: string): { albums: Album[] } | { error: string } {
  const r = parseDiscogsCsv(text);
  if (!("albums" in r)) return { error: NOT_COLLECTION };
  if (r.kind === "wantlist") return { error: WANTLIST_NOT_COLLECTION };
  return { albums: r.albums };
}
