// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { Album, PublicShare, Rec } from "../../shared/types";

// The race behind a once-in-a-while failure: recommendations arriving before the viewer's own shelf has been read.
// Here the shelf read is made slow on purpose, so the race happens every time.
const heaven: Album = {
  id: "discogs:138667", artist: "Cocteau Twins", title: "Heaven Or Las Vegas", year: 1990, labels: ["4AD"],
  catalogNos: [], format: "LP", discs: 1, dateAdded: null, discogsReleaseId: 138667,
};
const paleSaints: Album = { ...heaven, id: "discogs:9", artist: "Pale Saints", title: "The Comforts of Madness", discogsReleaseId: 9 };
const rec = (artist: string, title: string): Rec => ({ artist, title, why: "w" });

vi.mock("../../src/lib/store", async (orig) => {
  const real = await orig<typeof import("../../src/lib/store")>();
  return { ...real, loadShelf: async () => { await new Promise((r) => setTimeout(r, 80)); return [paleSaints]; } };
});
vi.mock("../../src/lib/shares", async (orig) => ({
  ...(await orig<typeof import("../../src/lib/shares")>()),
  fetchShare: async () => ({ name: "Olena", albums: [heaven], wishlist: [], createdAt: "x", updatedAt: "x" }) satisfies PublicShare,
}));
vi.mock("../../src/lib/api", () => ({
  fetchDetails: async () => ({ status: "empty" }), fetchFacts: async () => ({ status: "empty" }),
  fetchRecs: async () => ({ status: "ok", data: { recs: [rec("Lush", "Spooky"), rec("Pale Saints", "The Comforts of Madness")] } }),
  fetchCover: async () => null, searchAlbums: async () => [],
}));

import { AppRoutes } from "../../src/App";

describe("shared record page while the viewer's shelf is still being read", () => {
  it("never shows a recommendation the viewer owns, not even for a moment", async () => {
    render(<MemoryRouter initialEntries={["/s/AAAAAAAAAA/r/discogs-138667"]}><AppRoutes /></MemoryRouter>);
    const seen: boolean[] = [];
    const end = Date.now() + 300;
    while (Date.now() < end) {
      seen.push(screen.queryByText("The Comforts of Madness") !== null);
      await new Promise((r) => setTimeout(r, 5));
    }
    expect(await screen.findByText("Spooky")).toBeInTheDocument();
    expect(seen.some(Boolean)).toBe(false);
  });
});
