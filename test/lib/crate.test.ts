import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { clampIndex, crateOrder, stackSlots, startIndex } from "../../src/lib/crate";
import { parseDiscogsCsv } from "../../src/lib/csv";
import { groupAlbums } from "../../src/lib/group";

const parsed = parseDiscogsCsv(readFileSync("test/fixtures/collection.csv", "utf8"));
const albums = "albums" in parsed ? parsed.albums : [];

describe("crate model", () => {
  it("walks the groups in display order", () => {
    const order = crateOrder(groupAlbums(albums, "label"));
    expect(order).toHaveLength(150);
    expect(order[0]!.group).toBe("4AD");
    expect(order[12]!.group).not.toBe("4AD");
  });

  it("starts at the remembered record, or at the first one if it is gone", () => {
    const order = crateOrder(groupAlbums(albums, "label"));
    expect(startIndex(order, order[7]!.album.id)).toBe(7);
    expect(startIndex(order, "discogs:does-not-exist")).toBe(0);
    expect(startIndex(order, null)).toBe(0);
  });

  it("clamps into the list, including an empty one", () => {
    expect(clampIndex(9, 3)).toBe(2);
    expect(clampIndex(-1, 3)).toBe(0);
    expect(clampIndex(4, 0)).toBe(0);
  });

  it("keeps at most five covers: the one that left, the front and three behind", () => {
    expect(stackSlots(5, 150).map((s) => s.offset)).toEqual([-1, 0, 1, 2, 3]);
    expect(stackSlots(0, 2).map((s) => s.offset)).toEqual([0, 1]);
    const front = stackSlots(0, 4).find((s) => s.offset === 0)!;
    expect(front).toMatchObject({ width: 330, top: 132, left: 30, dim: 1, z: 10 });
    expect(stackSlots(0, 4).find((s) => s.offset === 3)!).toMatchObject({ width: 276, top: 30, dim: 0.4 });
  });
});
