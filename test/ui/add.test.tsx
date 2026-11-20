// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseDiscogsCsv } from "../../src/lib/csv";
import { ShelfView } from "../../src/components/Shelf";
import type { Album } from "../../shared/types";

const parsed = parseDiscogsCsv(readFileSync("test/fixtures/collection.csv", "utf8"));
const albums = "albums" in parsed ? parsed.albums : [];

const dzAlbum = (artist: string, title: string, id: string): Album => ({
  id: `deezer:${id}`, artist, title, year: 1992, labels: [], catalogNos: [], format: "Album", discs: 1, dateAdded: null, deezerAlbumId: Number(id.replace(/\D/g, "")) || 1,
});

function renderShelf(searchAlbums: (q: string) => Promise<Album[]>, onAdd = vi.fn(async (_a: Album) => {})) {
  render(
    <MemoryRouter>
      <ShelfView albums={albums} covers={{}} resolved={150} searchAlbums={searchAlbums} onAdd={onAdd} />
    </MemoryRouter>,
  );
  return onAdd;
}

beforeEach(() => localStorage.clear());

describe("find or add a record", () => {
  it("filters the shelf as you type", async () => {
    renderShelf(async () => []);
    await userEvent.type(screen.getByRole("searchbox", { name: "Find or add a record" }), "heaven");
    const spines = within(screen.getByTestId("spines-view")).getAllByRole("link");
    expect(spines.map((s) => s.getAttribute("aria-label"))).toEqual(["Cocteau Twins — Heaven Or Las Vegas"]);
  });

  it("adds an album found on MusicBrainz", async () => {
    const onAdd = renderShelf(async () => [dzAlbum("Lush", "Spooky", "rg-1")]);
    await userEvent.type(screen.getByRole("searchbox", { name: "Find or add a record" }), "spooky");
    await userEvent.click(await screen.findByRole("button", { name: "Add Spooky by Lush to shelf" }));
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ id: "deezer:rg-1", title: "Spooky" }));
  });

  it("adds when you click anywhere on the row, once", async () => {
    const onAdd = renderShelf(async () => [dzAlbum("Lush", "Spooky", "rg-1")]);
    await userEvent.type(screen.getByRole("searchbox", { name: "Find or add a record" }), "spooky");
    await userEvent.click(await screen.findByText("Spooky"));
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("On your shelf")).toBeInTheDocument();
  });

  it("does nothing when you click a row you already own", async () => {
    const onAdd = renderShelf(async () => [dzAlbum("Cocteau Twins", "Heaven or Las Vegas", "rg-2")]);
    await userEvent.type(screen.getByRole("searchbox", { name: "Find or add a record" }), "heaven or");
    await userEvent.click(await screen.findByText("Heaven or Las Vegas"));
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("marks results you already own", async () => {
    renderShelf(async () => [dzAlbum("Cocteau Twins", "Heaven or Las Vegas", "rg-2")]);
    await userEvent.type(screen.getByRole("searchbox", { name: "Find or add a record" }), "heaven or");
    expect(await screen.findByText("On your shelf")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add Heaven or Las Vegas/ })).not.toBeInTheDocument();
  });

  it("credits Deezer for the results", async () => {
    renderShelf(async () => [dzAlbum("Lush", "Spooky", "rg-1")]);
    await userEvent.type(screen.getByRole("searchbox", { name: "Find or add a record" }), "spooky");
    expect(await screen.findByText("From Deezer")).toBeInTheDocument();
  });

  it("does not search for fewer than 3 characters", async () => {
    const search = vi.fn(async () => []);
    renderShelf(search);
    await userEvent.type(screen.getByRole("searchbox", { name: "Find or add a record" }), "he");
    await new Promise((r) => setTimeout(r, 500));
    expect(search).not.toHaveBeenCalled();
  });
});
