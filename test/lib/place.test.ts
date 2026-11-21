import { describe, expect, it } from "vitest";
import { placeOf } from "../../src/lib/place";
import type { Album } from "../../shared/types";

const a = (id: string, artist: string, title: string): Album =>
  ({ id, artist, title, year: null, labels: [], catalogNos: [], format: "LP", discs: 1, dateAdded: null });

describe("placeOf", () => {
  const shelf = [a("discogs:1", "Slowdive", "Souvlaki")];
  const wishes = [a("deezer:7", "Lush", "Spooky")];

  it("finds a shelf copy by artist and title, whatever its id, case or punctuation", () => {
    expect(placeOf({ artist: "SLOWDIVE", title: "souvlaki" }, shelf, wishes)).toEqual({ place: "shelf", copy: shelf[0] });
  });

  it("finds a wish the same way", () => {
    expect(placeOf({ artist: "Lush", title: "Spooky" }, shelf, wishes)).toEqual({ place: "wishlist", copy: wishes[0] });
  });

  it("says none for an album in neither list", () => {
    expect(placeOf({ artist: "Cranes", title: "Loved" }, shelf, wishes)).toEqual({ place: "none" });
  });
});
