// Fixed month names: newer ICU writes "Sept", the design uses three letters.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function parse(iso: string): Date {
  // Discogs times have no zone (UTC is meant); server times already end in Z or an offset.
  if (iso.length === 10) return new Date(`${iso}T00:00:00Z`);
  return new Date(/(Z|[+-]\d\d:?\d\d)$/.test(iso) ? iso : `${iso}Z`);
}

/** "2024-10-15T10:15:40" → "15 Oct 2024" (UTC). */
export function fmtDay(iso: string): string {
  const d = parse(iso);
  return Number.isNaN(d.getTime()) ? iso : `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "2025-09-21T08:39:47" → "Sep 2025" (UTC). */
export function fmtMonth(iso: string): string {
  const d = parse(iso);
  return Number.isNaN(d.getTime()) ? iso : `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "today", "yesterday", "5 days ago", then a plain date: for "updated …" lines. */
export function relativeDay(iso: string, now = new Date()): string {
  const days = Math.floor((now.getTime() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  return fmtDay(iso);
}
