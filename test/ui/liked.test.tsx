// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { clear } from "idb-keyval";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicShare } from "../../shared/types";

vi.mock("../../src/lib/api", () => ({
  fetchDetails: async () => ({ status: "empty" }), fetchFacts: async () => ({ status: "empty" }),
  fetchRecs: async () => ({ status: "empty" }), fetchCover: async () => null, searchAlbums: async () => [],
}));

import { AppRoutes } from "../../src/App";
import { loadLiked, markGone, saveLiked } from "../../src/lib/sharedStore";

const shelf = (name: string, n: number): PublicShare => ({
  name, wishlist: [], createdAt: "2026-11-01T00:00:00Z", updatedAt: "2026-11-19T00:00:00Z",
  albums: Array.from({ length: n }, (_, i) => ({
    id: `discogs:${i + 1}`, artist: "A", title: `T${i}`, year: 2000, labels: [], catalogNos: [], format: "LP", discs: 1, dateAdded: null,
  })),
});
const open = (path: string) => render(<MemoryRouter initialEntries={[path]}><AppRoutes /></MemoryRouter>);

beforeEach(async () => { await clear(); localStorage.clear(); });

describe("Liked Shelves", () => {
  it("lists liked shelves newest first with name, count and updated date, linking to /s/<id>", async () => {
    await saveLiked("AAAAAAAAAA", shelf("Olena", 150));
    await new Promise((r) => setTimeout(r, 5));
    await saveLiked("BBBBBBBBBB", shelf("Ivan", 12));
    open("/liked");
    const rows = await screen.findAllByRole("listitem");
    expect(rows.map((r) => within(r).getByRole("link").textContent)).toEqual(["Ivan", "Olena"]);
    expect(rows[1]).toHaveTextContent("150 records");
    expect(rows[1]).toHaveTextContent("updated");
    expect(within(rows[0]!).getByRole("link")).toHaveAttribute("href", "/s/BBBBBBBBBB");
  });

  it("marks shelves that are no longer shared", async () => {
    await saveLiked("AAAAAAAAAA", shelf("Olena", 3));
    await markGone("AAAAAAAAAA");
    open("/liked");
    expect(await screen.findByText("no longer shared")).toBeInTheDocument();
  });

  it("Remove takes a shelf off the list only", async () => {
    await saveLiked("AAAAAAAAAA", shelf("Olena", 3));
    open("/liked");
    await userEvent.click(await screen.findByRole("button", { name: "Remove Olena" }));
    expect(await screen.findByText("No liked shelves yet.")).toBeInTheDocument();
    expect(await loadLiked()).toEqual([]);
  });

  it("says there are no liked shelves yet on an empty list, and how to get one", async () => {
    open("/liked");
    expect(await screen.findByText("No liked shelves yet.")).toBeInTheDocument();
    expect(screen.getByText("Open a friend's shared link and tap Save to Liked Shelves: it will wait for you here.")).toBeInTheDocument();
  });
});

describe("header", () => {
  it("shows Liked only when the list is not empty", async () => {
    open("/shelf");
    await screen.findByRole("link", { name: "Shelf" });
    expect(screen.queryByRole("link", { name: "Liked" })).toBeNull();
  });

  it("shows Liked, between Wishlist and Add, once a shelf is liked", async () => {
    await saveLiked("AAAAAAAAAA", shelf("Olena", 3));
    open("/shelf");
    expect(await screen.findByRole("link", { name: "Liked" })).toHaveAttribute("href", "/liked");
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getAllByRole("link").map((l) => l.textContent)).toEqual(["Shelf", "Wishlist", "Liked", "Add a record"]);
  });

  it("shows Liked on /liked even when the list is empty", async () => {
    open("/liked");
    expect(await screen.findByRole("link", { name: "Liked" })).toBeInTheDocument();
  });
});
