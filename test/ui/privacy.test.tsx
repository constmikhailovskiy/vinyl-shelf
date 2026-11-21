// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/lib/api", () => ({
  fetchDetails: async () => ({ status: "empty" }), fetchFacts: async () => ({ status: "empty" }),
  fetchRecs: async () => ({ status: "empty" }), fetchCover: async () => null, searchAlbums: async () => [],
}));

import { AppRoutes } from "../../src/App";

const open = (path: string) => render(<MemoryRouter initialEntries={[path]}><AppRoutes /></MemoryRouter>);

describe("privacy page", () => {
  it("is linked from the footer", async () => {
    open("/shelf");
    const footer = await screen.findByRole("contentinfo");
    expect(within(footer).getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
  });

  it("says what stays in the browser, what the server keeps, for how long, and how to delete it", async () => {
    open("/privacy");
    expect(await screen.findByRole("heading", { level: 1, name: "Privacy" })).toBeInTheDocument();
    for (const h of ["In your browser", "On our server", "Other services", "Deleting your data", "Contact"]) {
      expect(screen.getByRole("heading", { level: 2, name: h })).toBeInTheDocument();
    }
    const text = document.body.textContent ?? "";
    expect(text).toContain("no accounts, no cookies and no analytics");
    expect(text).toContain("one year after you last update it");
    expect(text).toContain("Stop sharing");
    expect(text).not.toContain("Google");
    expect(text).toContain("fonts are served by this site");
    expect(text).toContain("Cloudflare");
    expect(text).toContain("Anthropic");
    expect(text).toContain("I'll bring this");
    expect(text).toContain("60 days");
  });

  it("names the Cover Art Archive among the cover sources, in the footer and on the privacy page", async () => {
    open("/privacy");
    expect(await screen.findByText(/Cover Art Archive/, { selector: "li *, li" })).toBeInTheDocument();
    expect(within(screen.getByRole("contentinfo")).getByText(/Cover Art Archive/)).toBeInTheDocument();
  });

  it("explains linked devices: what is stored, who can read it, how to delete it, and for how long", async () => {
    open("/privacy");
    const heading = await screen.findByRole("heading", { name: "Linked devices" });
    const section = heading.closest("section")!;
    expect(section).toHaveTextContent("a compressed copy of your shelf and wishlist");
    expect(section).toHaveTextContent("a key that only your linked devices hold");
    expect(section).toHaveTextContent("Anyone with that key, or with a code while it lasts, can read and change the copy");
    expect(section).toHaveTextContent("Stop syncing everywhere");
    expect(section).toHaveTextContent("365 days");
  });
});
