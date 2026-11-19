import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findArtwork } from "../../worker/itunes";

const body = readFileSync("test/fixtures/itunes-search.json", "utf8");

describe("findArtwork", () => {
  it("matches a remastered edition and returns the 600px image", async () => {
    const url = await findArtwork("Cocteau Twins", "Heaven Or Las Vegas", async () => new Response(body));
    expect(url).toMatch(/600x600bb\.jpg$/);
  });
  it("returns null when nothing matches", async () => {
    expect(await findArtwork("Nobody", "Nothing", async () => new Response(body))).toBeNull();
  });
});
