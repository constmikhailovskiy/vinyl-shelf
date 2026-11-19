import { describe, expect, it } from "vitest";
import { albumKey, cleanArtist, colorFromString } from "../../shared/normalize";

describe("cleanArtist", () => {
  it("strips Discogs disambiguation numbers", () => {
    expect(cleanArtist("Destroyer (4)")).toBe("Destroyer");
    expect(cleanArtist("La Femme (4)")).toBe("La Femme");
    expect(cleanArtist("Hope (38)")).toBe("Hope");
  });
  it("keeps names that only look odd", () => {
    expect(cleanArtist("Beak>")).toBe("Beak>");
  });
  it("turns the Discogs square separator into a middle dot", () => {
    expect(cleanArtist("Harold Budd ▪ Elizabeth Fraser")).toBe("Harold Budd · Elizabeth Fraser");
  });
});

describe("albumKey", () => {
  it("ignores case and trailing spaces", () => {
    expect(albumKey("Molly Nilsson", "Imaginations ")).toBe(albumKey("molly nilsson", "Imaginations"));
  });
  it("ignores punctuation and accents", () => {
    expect(albumKey("Ruth", "Polaroïd/Roman/Photo")).toBe(albumKey("ruth", "polaroid roman photo"));
  });
  it("is stable for non-Latin letters", () => {
    const key = albumKey("Chris & Cosey", "Technø Primitiv");
    expect(key).toBe(albumKey("Chris & Cosey", "Technø Primitiv"));
    expect(key.split("|")[1]).toBe("technø primitiv");
  });
  it("keeps Arabic and Japanese letters", () => {
    expect(albumKey("Ahmed Malek", "موسيقى أصلية للأفلام")).toMatch(/موسيقى/);
    expect(albumKey("Sababa 5", "Kokoro - こころ")).toBe("sababa 5|kokoro こころ");
  });
  it("falls back to the raw text when only punctuation is left", () => {
    expect(albumKey("Beak>", ">>>>")).toBe("beak|>>>>");
  });
  it("matches a Discogs-suffixed artist to the plain name", () => {
    expect(albumKey("Destroyer (4)", "Labyrinthitis")).toBe(albumKey("Destroyer", "Labyrinthitis"));
  });
});

describe("colorFromString", () => {
  it("is deterministic and picks a readable ink", () => {
    const a = colorFromString("4AD");
    expect(colorFromString("4AD")).toEqual(a);
    expect(a.color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(["#141414", "#F4F3EF"]).toContain(a.ink);
  });
});
