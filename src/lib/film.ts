/** Background film loops in /public/film (public-domain Prelinger films; see public/film/CREDITS.md). */
export interface Loop {
  id: string;
  credit: string;
}

export const LOOPS: Loop[] = [
  { id: "carnival", credit: "New Orleans Carnival Week, 1941 · Prelinger Archives" },
  { id: "luna-park", credit: "Coney Island, 1940 · Prelinger Archives" },
  { id: "interior", credit: "American Look, 1958 · Prelinger Archives" },
  { id: "faces", credit: "Texas Farm Family, 1952 · Prelinger Archives" },
  { id: "market-st", credit: "A Trip Down Market Street, 1906 · Prelinger Archives" },
];

export function pickLoop(random: () => number = Math.random): Loop {
  return LOOPS[Math.min(LOOPS.length - 1, Math.floor(random() * LOOPS.length))]!;
}
