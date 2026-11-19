// Fixed month names: newer ICU writes "Sept", the design uses three letters.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function parse(iso: string): Date {
  return new Date(iso.length === 10 ? `${iso}T00:00:00Z` : `${iso}Z`);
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
