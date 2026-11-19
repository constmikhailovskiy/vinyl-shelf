import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseDiscogsCsv } from "../../src/lib/csv";
import type { Album } from "../../shared/types";

const text = readFileSync("test/fixtures/collection.csv", "utf8");

function albums(): Album[] {
  const r = parseDiscogsCsv(text);
  if (!("albums" in r)) throw new Error(`parse failed: ${r.error}`);
  return r.albums;
}
const byRelease = (id: number) => albums().find((a) => a.discogsReleaseId === id)!;

describe("parseDiscogsCsv", () => {
  it("reads all 150 records with discogs ids", () => {
    const all = albums();
    expect(all).toHaveLength(150);
    expect(all.every((a) => a.id === `discogs:${a.discogsReleaseId}`)).toBe(true);
  });

  it("cleans the artist and splits labels and catalogue numbers", () => {
    const a = byRelease(23507426);
    expect(a.artist).toBe("Destroyer");
    expect(a.title).toBe("Labyrinthitis");
    expect(a.labels).toEqual(["Bella Union"]);
    expect(a.catalogNos).toEqual(["BELLA1293V", "BELLA1293VX"]);
    expect(a.year).toBe(2022);
    expect(a.discs).toBe(1);
  });

  it("counts discs from the format", () => {
    expect(byRelease(8716935).discs).toBe(2);
    expect(byRelease(33132765).discs).toBe(3);
  });

  it("trims titles and keeps commas inside quoted titles", () => {
    expect(byRelease(10335056).title).toBe("Imaginations");
    expect(byRelease(23602322).title).toBe("The Covenant, The Sword And The Arm Of The Lord");
  });

  it("turns the added date into ISO form", () => {
    expect(byRelease(14941059).dateAdded).toBe("2025-05-27T14:41:29");
  });

  it("collapses repeated labels", () => {
    expect(byRelease(28580602).labels).toEqual(["Island Records"]);
  });

  it("rejects an empty file", () => {
    expect(parseDiscogsCsv("")).toEqual({ error: "empty" });
  });

  it("rejects a CSV without the Discogs columns", () => {
    expect(parseDiscogsCsv("a,b\n1,2")).toEqual({ error: "not_discogs" });
  });
});
