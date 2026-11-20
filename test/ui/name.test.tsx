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

describe("the site is called Reshelved", () => {
  it("in the header wordmark", async () => {
    render(<MemoryRouter initialEntries={["/shelf"]}><AppRoutes /></MemoryRouter>);
    const banner = await screen.findByRole("banner");
    expect(within(banner).getByRole("link", { name: "Reshelved" })).toHaveAttribute("href", "/");
  });

  it("in the browser tab", () => {
    expect(readFileSync("index.html", "utf8")).toContain("<title>Reshelved</title>");
  });

  it("keeps the deployed Worker's name, which the domain and secrets are attached to", () => {
    // Renaming it would make GitHub deploys fail or create a second Worker without the domain and secrets.
    expect(readFileSync("wrangler.jsonc", "utf8")).toMatch(/"name": "vinyl-shelf"/);
  });

  it("nowhere by an old name in the app", () => {
    for (const f of ["index.html", "src/components/Header.tsx", "src/components/PrivacyPage.tsx", "worker/http.ts", "README.md"]) {
      expect(readFileSync(f, "utf8")).not.toMatch(/Vinyl ?Shelf|Dewey ?Decks/i);
    }
  });
});
