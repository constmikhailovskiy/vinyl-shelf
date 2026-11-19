import type { Ink } from "./types";

/** "Destroyer (4)" -> "Destroyer"; Discogs' "▪" separator -> "·". */
export function cleanArtist(name: string): string {
  return name.replace(/\s\(\d+\)$/, "").replace(/\s*▪\s*/g, " · ").trim();
}

function fold(s: string): string {
  const folded = s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  // Titles like ">>>>" have no letters at all: keep them as typed instead of an empty key.
  return folded || s.trim().toLowerCase();
}

/** "Spooky (2023 Remaster)" and "Vienna [Deluxe Edition]" → the plain title. */
export function stripEdition(title: string): string {
  return title.replace(/\s*[([][^)\]]*[)\]]\s*/g, " ").trim() || title;
}

/** Stable key for "is this the same album?", used to hide owned albums from recommendations. */
export function albumKey(artist: string, title: string): string {
  return `${fold(cleanArtist(artist))}|${fold(title)}`;
}

// Muted cover-like tones used before a real cover colour is known.
const PALETTE = [
  "#1d1d1b", "#c9c2b4", "#7a2e2a", "#2f4858", "#d8cfc0", "#a3987f", "#3e3a5c", "#b8443a",
  "#e6e2d8", "#5b6b4e", "#8c7a6b", "#262f3a", "#d6a74a", "#9fb3b8", "#4a3b34", "#6d2f4f", "#33463e",
];

export function inkFor(hex: string): Ink {
  const n = parseInt(hex.slice(1), 16);
  const lum = (((n >> 16) & 255) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000;
  return lum > 140 ? "#141414" : "#F4F3EF";
}

export function colorFromString(s: string): { color: string; ink: Ink } {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  const color = PALETTE[h % PALETTE.length]!;
  return { color, ink: inkFor(color) };
}
