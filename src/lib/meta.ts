import type { Album } from "../../shared/types";
import { fetchMeta, type Meta } from "./api";
import { createRateQueue } from "./queue";

const RETRY_MISS_AFTER_MS = 30 * 24 * 60 * 60 * 1000;

/** The year people mean: the album's first release, not a reissue's; the pressing year when that's all we know. */
export const shownYear = (a: Pick<Album, "year" | "originalYear">): number | null => a.originalYear ?? a.year;

/** Not looked up yet, or looked up and nothing found more than 30 days ago. */
export function needsMeta(a: Album, now: Date): boolean {
  if (!a.metaAt) return true;
  if (a.originalYear != null) return false;
  return now.getTime() - new Date(a.metaAt).getTime() > RETRY_MISS_AFTER_MS;
}

/** What to store from a lookup: the original year (unless it's after the pressing, i.e. the wrong album), a label only where none. */
export function applyMeta(a: Album, m: Meta, now: Date): Partial<Album> {
  const wrongAlbum = m.originalYear !== null && a.year !== null && m.originalYear > a.year;
  return {
    originalYear: wrongAlbum ? null : m.originalYear,
    ...(a.labels.length === 0 && m.label ? { labels: [m.label] } : {}),
    metaAt: now.toISOString(),
  };
}

// Its own slow lane: MusicBrainz allows about one request a second, and covers have their own queue.
const lookups = createRateQueue(1100);

/** Looks one record up (in the background queue) and returns what to store; throws when a source failed. */
export async function lookUpMeta(a: Album, now = () => new Date()): Promise<Partial<Album>> {
  const m = await lookups(() => fetchMeta(a, a.labels.length === 0));
  return applyMeta(a, m, now());
}

/**
 * Fills in original years and missing labels one record at a time, in the background. `store` writes one record by
 * id (against a fresh read); `onPatched` updates what's on screen. Stops when `live()` turns false.
 */
export async function fillMeta(
  albums: Album[], store: (id: string, patch: Partial<Album>) => Promise<void>,
  onPatched: (id: string, patch: Partial<Album>) => void, live: () => boolean = () => true,
): Promise<void> {
  for (const a of albums) {
    if (!live()) return;
    if (!needsMeta(a, new Date())) continue;
    try {
      const patch = await lookUpMeta(a);
      if (!live()) return;
      await store(a.id, patch);
      onPatched(a.id, patch);
    } catch { /* MusicBrainz busy or offline: the next visit tries again */ }
  }
}
