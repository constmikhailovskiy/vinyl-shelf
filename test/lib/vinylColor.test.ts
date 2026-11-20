import { describe, expect, it } from "vitest";
import { vinylColor } from "../../src/lib/vinylColor";

describe("vinylColor", () => {
  it("is classic black when the format names no colour", () => {
    expect(vinylColor("LP, Album, RE, 180")).toBeNull();
    expect(vinylColor("")).toBeNull();
  });

  it("reads Discogs' three-letter colour words", () => {
    expect(vinylColor("LP, Album, Ltd, Whi")).toMatchObject({ name: "white", clear: false });
    expect(vinylColor("LP, Album, RP, Red")).toMatchObject({ name: "red" });
    expect(vinylColor("2xLP, Album, Ltd, Blu")).toMatchObject({ name: "blue" });
    expect(vinylColor("LP, Album, Tur")).toMatchObject({ name: "turquoise" });
  });

  it("knows clear pressings, including coke-bottle and milky", () => {
    expect(vinylColor("LP, Album, Cle")).toMatchObject({ name: "clear", clear: true });
    expect(vinylColor("LP, Album, Cok")).toMatchObject({ name: "coke bottle", clear: true });
    expect(vinylColor("LP, Album, Mil")).toMatchObject({ name: "milky clear", clear: true });
  });

  it("reads full words too, and colours joined with + (Discogs multi-format)", () => {
    expect(vinylColor("LP, Album, Transparent Orange")).toMatchObject({ name: "orange" });
    expect(vinylColor("LP, Album, Whi + Flexi")).toMatchObject({ name: "white" });
    expect(vinylColor("LP, Yel + Ltd")).toMatchObject({ name: "yellow" });
  });

  it("does not mistake other abbreviations for colours", () => {
    for (const f of ["LP, Gat", "LP, Col", "LP, Car", "LP, Sol", "LP, Lig", "LP, Min", "LP, Club", "LP, Num"]) {
      expect(vinylColor(f)).toBeNull();
    }
  });

  it("gives every colour a disc fill and a groove tone", () => {
    const c = vinylColor("LP, Red")!;
    expect(c.fill).toMatch(/^#[0-9a-f]{6}$/i);
    expect(c.groove).toMatch(/^#[0-9a-f]{6}$/i);
  });
});
