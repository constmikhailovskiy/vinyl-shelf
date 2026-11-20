/** Background film loops in /public/film; sources and licences in public/film/CREDITS.md. */
export interface Loop {
  id: string;
  /** Shown on the page; CC BY loops name the author and licence, as the licence requires. */
  credit: string;
  /** Source page, where the licence is stated. */
  href: string;
}

export const LOOPS: Loop[] = [
  { id: "murmuration", credit: "Starlings over Rome · Nick Shilov · public domain · altered",
    href: "https://commons.wikimedia.org/wiki/File:Flock_of_birds_at_Rome.ogv" },
  { id: "shorebirds", credit: "Flock swarming · public domain · altered",
    href: "https://archive.org/details/BirdClipBirds2Flockswarming1" },
  { id: "water-lily", credit: "Water lily time-lapse · solarissmoke · CC BY 3.0 · altered",
    href: "https://commons.wikimedia.org/wiki/File:Water_lily_time-lapse.ogv" },
  { id: "lily-pond", credit: "Water lilies in Singapore · Jnzl's Public Domain Photos · CC BY 2.0 · altered",
    href: "https://commons.wikimedia.org/wiki/File:Water_lilies_in_Singapore.webm" },
  { id: "record", credit: "Record background · Beachfront B-Roll · CC BY 3.0 · altered",
    href: "https://commons.wikimedia.org/wiki/File:Beachfront_B-Roll-_Record_Background_(Free_to_Use_Stock_Footage).webm" },
  { id: "lamp-of-memory", credit: "The Lamp of Memory, Soundie, 1944 · public domain · altered",
    href: "https://archive.org/details/LampOfMemory" },
  { id: "stardust", credit: "Stardust, Soundie, 1940s · public domain · altered",
    href: "https://archive.org/details/SoundieJ" },
];

export function pickLoop(random: () => number = Math.random): Loop {
  return LOOPS[Math.min(LOOPS.length - 1, Math.floor(random() * LOOPS.length))]!;
}
