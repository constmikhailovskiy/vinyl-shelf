import { createMb } from "./mb";

/** One MusicBrainz client per tab, so every caller shares the 1 request/second queue. */
export const mb = createMb();
