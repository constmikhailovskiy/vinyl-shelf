import { describe, expect, it } from "vitest";
import { visibleRecs } from "../../src/lib/recsFilter";
import type { Album, Rec } from "../../shared/types";

const rec = (artist: string, title: string): Rec => ({ artist, title, why: "w" });
const owned = (artist: string, title: string): Album => ({
  id: `x:${title}`, artist, title, year: null, labels: [], catalogNos: [], format: "LP", discs: 1, dateAdded: null,
});

const recs = [
  rec("Lush", "Spooky"), rec("Pale Saints", "The Comforts of Madness"), rec("Cocteau Twins", "Treasure"),
  rec("His Name Is Alive", "Livonia"), rec("The Sundays", "Reading, Writing and Arithmetic"),
  rec("Lovesliescrushing", "Bloweyelashwish"), rec("Slowdive", "Souvlaki"), rec("Mojave 3", "Ask Me Tomorrow"),
];

describe("visibleRecs", () => {
  it("hides albums already on the shelf", () => {
    const out = visibleRecs(recs, [owned("Pale Saints", "The Comforts of Madness")], "Cocteau Twins");
    expect(out.map((r) => r.artist)).not.toContain("Pale Saints");
  });
  it("hides the seed artist's own albums", () => {
    const out = visibleRecs(recs, [], "Cocteau Twins");
    expect(out.map((r) => r.artist)).not.toContain("Cocteau Twins");
  });
  it("shows five at a time and pages through the rest", () => {
    expect(visibleRecs(recs, [], "Cocteau Twins")).toHaveLength(5);
    expect(visibleRecs(recs, [], "Cocteau Twins", 5).map((r) => r.title)).toEqual(["Souvlaki", "Ask Me Tomorrow"]);
  });
});
