/** A coloured pressing: the disc's fill, a groove tone, and whether light passes through it. */
export interface VinylColor { name: string; fill: string; groove: string; clear: boolean }

// Discogs' CSV cuts free-text format words to three letters ("Whi", "Cle", "Cok"), so match on the first three.
// Ambiguous ones (Car, Sol, Lig, Col…) are left out: classic black is a better guess than a wrong colour.
const COLOURS: Record<string, Omit<VinylColor, "groove"> & { groove?: string }> = {
  whi: { name: "white", fill: "#e9e5dc", groove: "#cfcac0", clear: false },
  cre: { name: "cream", fill: "#e8dcc0", groove: "#cdbf9f", clear: false },
  red: { name: "red", fill: "#a8262e", clear: false },
  blu: { name: "blue", fill: "#2b5fa8", clear: false },
  gre: { name: "green", fill: "#3f7a52", clear: false },
  tur: { name: "turquoise", fill: "#2a9d9a", clear: false },
  aqu: { name: "aqua", fill: "#48b5c4", clear: false },
  yel: { name: "yellow", fill: "#e0bf35", groove: "#c4a320", clear: false },
  ora: { name: "orange", fill: "#d9772b", clear: false },
  pin: { name: "pink", fill: "#e08fb1", clear: false },
  pur: { name: "purple", fill: "#6b3fa0", clear: false },
  mag: { name: "magenta", fill: "#b0307a", clear: false },
  bur: { name: "burgundy", fill: "#6e1f2b", clear: false },
  sil: { name: "silver", fill: "#a9adb3", groove: "#8e9298", clear: false },
  gol: { name: "gold", fill: "#c9a24a", groove: "#a9853a", clear: false },
  cle: { name: "clear", fill: "#cfdadc", groove: "#a8b6b9", clear: true },
  tra: { name: "clear", fill: "#cfdadc", groove: "#a8b6b9", clear: true },
  cok: { name: "coke bottle", fill: "#8fb5a0", groove: "#6f9480", clear: true },
  mil: { name: "milky clear", fill: "#e6e2d6", groove: "#c9c4b6", clear: true },
};

// Grooves on a coloured disc: the same colour, a little darker.
function darker(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (shift: number) => Math.round(((n >> shift) & 255) * 0.78).toString(16).padStart(2, "0");
  return `#${ch(16)}${ch(8)}${ch(0)}`;
}

/** The pressing's colour from a Discogs format string ("LP, Album, Ltd, Whi"), or null for classic black. */
export function vinylColor(format: string): VinylColor | null {
  const words = format.split(/,|\+/).flatMap((part) => part.trim().split(/\s+/)).map((w) => w.toLowerCase());
  // "Transparent Orange": a named colour beats the word that only says it is see-through.
  const hits = words.map((w) => COLOURS[w.slice(0, 3)]).filter((c) => c !== undefined);
  const named = hits.find((c) => c.name !== "clear") ?? hits[0];
  if (!named) return null;
  return { ...named, groove: named.groove ?? darker(named.fill) };
}
