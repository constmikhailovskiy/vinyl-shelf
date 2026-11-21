/** Background film loops in /public/film; sources and licences in public/film/CREDITS.md. */
export interface Loop {
  id: string;
  /** Shown on the page; CC BY loops name the author and licence, as the licence requires. */
  credit: string;
  /** Source page, where the licence is stated; none for the site author's own photographs. */
  href?: string;
}

export const LOOPS: Loop[] = [
  { id: "murmuration", credit: "Starlings over Rotterdam · P K · CC BY 2.0 · altered",
    href: "https://commons.wikimedia.org/wiki/File:Starling_cloud.webm" },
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
  { id: "gramophone", credit: "Wind up gramophone · Fredrik Johansson · CC BY 3.0 · altered",
    href: "https://commons.wikimedia.org/wiki/File:Wind_up_gramophone.webm" },
  { id: "needle", credit: "LS911 camera and the old record player · LargeSense · CC BY 3.0 · altered",
    href: "https://commons.wikimedia.org/wiki/File:LS911_9x11_inch_large_format_digital_camera_and_the_old_record_player.webm" },
  { id: "candle", credit: "White candle · Jahobr · public domain (CC0) · altered",
    href: "https://commons.wikimedia.org/wiki/File:White_candle_video.webm" },
  { id: "fog-lake", credit: "Morning fog on lake · Alabama Extension · public domain (CC0) · altered",
    href: "https://commons.wikimedia.org/wiki/File:Morning_Fog_on_Lake_BRoll_10s.webm" },
  { id: "moths", credit: "Moths drawn to park lights · IP49XX · public domain (CC0) · altered",
    href: "https://commons.wikimedia.org/wiki/File:Moths_drawn_to_park_lights.webm" },
  { id: "frost-wood", credit: "Wila in freezing fog · Extemporalist · public domain (CC0) · altered",
    href: "https://commons.wikimedia.org/wiki/File:Okanagan_Wila_wafting_on_branches_in_freezing_fog.webm" },
  { id: "swan", credit: "Swan on the lake · photograph by the site's author · altered" },
  { id: "blur", credit: "In motion · photograph by the site's author · altered" },
];

export function pickLoop(random: () => number = Math.random): Loop {
  return LOOPS[Math.min(LOOPS.length - 1, Math.floor(random() * LOOPS.length))]!;
}
