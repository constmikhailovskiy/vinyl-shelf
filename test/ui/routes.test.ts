import { describe, expect, it } from "vitest";
import { recordIdFromPath, recordPath } from "../../src/lib/paths";
import type { Album } from "../../shared/types";

const album = (id: string) => ({ id }) as Album;

describe("record paths", () => {
  it("round-trips a Discogs id", () => {
    const path = recordPath(album("discogs:138667"));
    expect(recordIdFromPath(path.slice("/r/".length))).toBe("discogs:138667");
  });
  it("round-trips a MusicBrainz release-group id with hyphens", () => {
    const id = "mb-rg:2f3a83f1-e747-43f0-9a87-f89324b1bf23";
    expect(recordIdFromPath(recordPath(album(id)).slice("/r/".length))).toBe(id);
  });
  it("round-trips a Deezer id", () => {
    expect(recordIdFromPath(recordPath(album("deezer:6508995")).slice("/r/".length))).toBe("deezer:6508995");
  });
});
