// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { clear, keys } from "idb-keyval";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Album, PublicShare, Rec, Section } from "../../shared/types";

const net = vi.hoisted(() => ({
  shares: new Map<string, unknown>(),       // id → PublicShare | null (404) | "offline"
  recs: { status: "empty" } as unknown,
}));
vi.mock("../../src/lib/shares", async (orig) => {
  const real = await orig<typeof import("../../src/lib/shares")>();
  return {
    ...real,
    fetchShare: async (id: string) => {
      const v = net.shares.get(id);
      if (v === "offline") throw new real.ShareError(0);
      return (v ?? null) as PublicShare | null;
    },
  };
});
vi.mock("../../src/lib/api", () => ({
  fetchDetails: async () => ({ status: "empty" }),
  fetchFacts: async () => ({ status: "empty" }),
  fetchRecs: async () => net.recs,
  fetchCover: async () => null,
  searchAlbums: async () => [],
}));

import { AppRoutes } from "../../src/App";
import { loadLiked, saveLiked } from "../../src/lib/sharedStore";
import { loadShelf, saveShelf } from "../../src/lib/store";

const heaven: Album = {
  id: "discogs:138667", artist: "Cocteau Twins", title: "Heaven Or Las Vegas", year: 1990, labels: ["4AD"],
  catalogNos: ["RTD 120.1187.1"], format: "LP, Album", discs: 1, dateAdded: "2024-10-15T10:15:40", discogsReleaseId: 138667,
};
const blue: Album = { ...heaven, id: "discogs:2", artist: "Joni Mitchell", title: "Blue", year: 1971, labels: ["Reprise"], discogsReleaseId: 2 };
const paleSaints: Album = { ...heaven, id: "discogs:9", artist: "Pale Saints", title: "The Comforts of Madness", discogsReleaseId: 9 };
const olena = (albums = [heaven, blue]): PublicShare =>
  ({ name: "Olena", albums, wishlist: [], createdAt: "2026-11-01T00:00:00Z", updatedAt: "2026-11-19T00:00:00Z" });

let n = 0;
const freshId = () => `Shar${String(++n).padStart(6, "0")}`; // each test its own id: the page session cache is per id

function open(path: string) {
  render(<MemoryRouter initialEntries={[path]}><AppRoutes /></MemoryRouter>);
}

beforeEach(async () => {
  await clear();
  localStorage.clear();
  sessionStorage.clear();
  net.recs = { status: "empty" };
});

describe("shared shelf page", () => {
  it("shows the shared shelf read-only with its bar", async () => {
    const id = freshId();
    net.shares.set(id, olena());
    open(`/s/${id}`);
    const bar = await screen.findByTestId("shared-bar");
    expect(bar).toHaveTextContent("Olena");
    expect(bar).toHaveTextContent("2 records");
    expect(screen.getByRole("searchbox", { name: "Find a record" })).toBeInTheDocument();
    await userEvent.type(screen.getByRole("searchbox"), "blue");
    expect(screen.queryByText("Add to shelf")).toBeNull();
  });

  it("saves to and removes from Liked Shelves", async () => {
    const id = freshId();
    net.shares.set(id, olena());
    open(`/s/${id}`);
    await userEvent.click(await screen.findByRole("button", { name: "Save to Liked Shelves" }));
    expect(await screen.findByRole("button", { name: "Saved ✓" })).toBeInTheDocument();
    expect((await loadLiked()).map((l) => l.id)).toEqual([id]);
    await userEvent.click(screen.getByRole("button", { name: "Saved ✓" }));
    expect(await screen.findByRole("button", { name: "Save to Liked Shelves" })).toBeInTheDocument();
    expect(await loadLiked()).toEqual([]);
  });

  it("says this shelf isn't shared any more for an unknown link", async () => {
    const id = freshId();
    open(`/s/${id}`);
    expect(await screen.findByText("This shelf isn't shared any more.")).toBeInTheDocument();
  });

  it("shows the saved copy marked no longer shared when a liked link is gone", async () => {
    const id = freshId();
    await saveLiked(id, olena());
    open(`/s/${id}`);
    const bar = await screen.findByTestId("shared-bar");
    expect(bar).toHaveTextContent("no longer shared");
    expect(bar).toHaveTextContent("Olena");
    expect((await loadLiked())[0]!.gone).toBe(true);
  });

  it("shows the saved copy, not marked gone, when the server can't be reached", async () => {
    const id = freshId();
    net.shares.set(id, "offline");
    await saveLiked(id, olena());
    open(`/s/${id}`);
    const bar = await screen.findByTestId("shared-bar");
    expect(bar).toHaveTextContent("Olena");
    expect(bar).not.toHaveTextContent("no longer shared");
    expect((await loadLiked())[0]!.gone).toBeUndefined();
  });

  it("says it can't load the shelf when offline with no saved copy", async () => {
    const id = freshId();
    net.shares.set(id, "offline");
    open(`/s/${id}`);
    expect(await screen.findByText("Couldn't load this shelf right now.")).toBeInTheDocument();
  });

  it("shows This shelf is empty. for a shared empty shelf", async () => {
    const id = freshId();
    net.shares.set(id, olena([]));
    open(`/s/${id}`);
    expect(await screen.findByText("This shelf is empty.")).toBeInTheDocument();
    expect(screen.getByTestId("shared-bar")).toHaveTextContent("0 records");
  });

  it("leaves the viewer's own storage untouched while browsing", async () => {
    const id = freshId();
    net.shares.set(id, olena());
    await saveShelf([paleSaints]);
    localStorage.setItem("vs:view", "spines");
    open(`/s/${id}`);
    await screen.findByTestId("shared-bar");
    await userEvent.click(screen.getByRole("button", { name: "Grid" }));
    await userEvent.click(screen.getByRole("button", { name: "Year" }));
    await new Promise((r) => setTimeout(r, 50));
    expect(await loadShelf()).toEqual([paleSaints]);
    expect(localStorage.getItem("vs:view")).toBe("spines");
    expect(localStorage.getItem("vs:sort")).toBeNull();
    expect((await keys()).map(String).filter((k) => k.startsWith("cover:"))).toEqual([]);
  });

  it("← My shelf goes to / when the viewer has no shelf, and to /shelf when they have one", async () => {
    const id = freshId();
    net.shares.set(id, olena());
    open(`/s/${id}`);
    expect(await screen.findByRole("link", { name: "← My shelf" })).toHaveAttribute("href", "/");
  });

  it("← My shelf goes to /shelf when the viewer has a shelf", async () => {
    const id = freshId();
    net.shares.set(id, olena());
    await saveShelf([paleSaints]);
    open(`/s/${id}`);
    await screen.findByTestId("shared-bar");
    expect(await screen.findByRole("link", { name: "← My shelf" })).toHaveAttribute("href", "/shelf");
  });
});

describe("shared record page", () => {
  it("has no Remove, and its back link returns to the shared shelf", async () => {
    const id = freshId();
    net.shares.set(id, olena());
    open(`/s/${id}/r/discogs-138667`);
    expect(await screen.findByRole("heading", { name: "Heaven Or Las Vegas" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove from shelf" })).toBeNull();
    expect(screen.getByRole("link", { name: "← Olena" })).toHaveAttribute("href", `/s/${id}`);
  });

  it("filters recommendations against the viewer's own shelf", async () => {
    const id = freshId();
    net.shares.set(id, olena());
    await saveShelf([paleSaints]);
    const rec = (artist: string, title: string): Rec => ({ artist, title, why: "w" });
    net.recs = { status: "ok", data: { recs: [rec("Lush", "Spooky"), rec("Pale Saints", "The Comforts of Madness")] } } satisfies Section<{ recs: Rec[] }>;
    open(`/s/${id}/r/discogs-138667`);
    expect(await screen.findByText("Spooky")).toBeInTheDocument();
    expect(screen.queryByText("The Comforts of Madness")).toBeNull();
  });

  it("says This record isn't on this shelf. for a record not in the share", async () => {
    const id = freshId();
    net.shares.set(id, olena());
    open(`/s/${id}/r/discogs-999`);
    expect(await screen.findByText("This record isn't on this shelf.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "← Olena" })).toHaveAttribute("href", `/s/${id}`);
  });
});

