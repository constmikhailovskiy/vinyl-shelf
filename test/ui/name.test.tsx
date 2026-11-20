// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/lib/api", () => ({
  fetchDetails: async () => ({ status: "empty" }), fetchFacts: async () => ({ status: "empty" }),
  fetchRecs: async () => ({ status: "empty" }), fetchCover: async () => null, searchAlbums: async () => [],
}));

import { AppRoutes } from "../../src/App";

describe("the site is called Dewey Decks", () => {
  it("in the header wordmark", async () => {
    render(<MemoryRouter initialEntries={["/shelf"]}><AppRoutes /></MemoryRouter>);
    const banner = await screen.findByRole("banner");
    expect(within(banner).getByRole("link", { name: "Dewey Decks" })).toHaveAttribute("href", "/");
  });

  it("in the browser tab and the Worker", () => {
    expect(readFileSync("index.html", "utf8")).toContain("<title>Dewey Decks</title>");
    expect(readFileSync("wrangler.jsonc", "utf8")).toMatch(/"name": "deweydecks"/);
  });

  it("nowhere as Vinyl Shelf in the app", () => {
    for (const f of ["index.html", "src/components/Header.tsx", "src/components/PrivacyPage.tsx", "worker/http.ts"]) {
      expect(readFileSync(f, "utf8")).not.toMatch(/Vinyl ?Shelf/i);
    }
  });
});
