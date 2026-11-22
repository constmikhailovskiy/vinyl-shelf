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

const dz = (artist: string, title: string, id: string) => dzAlbum(artist, title, id);
const dzAlbum = (artist: string, title: string, id: string): Album => ({
  id: `deezer:${id}`, artist, title, year: 1992, labels: [], catalogNos: [], format: "Album", discs: 1, dateAdded: null, deezerAlbumId: Number(id.replace(/\D/g, "")) || 1,
});

function renderShelf(
  searchAlbums: (q: string) => Promise<Album[]>,
  onAdd = vi.fn(async (_a: Album) => {}),
  wish?: { has(a: { artist: string; title: string }): boolean; addAlbum(a: Album): Promise<unknown> },
  onUndoAdd?: (a: Album) => Promise<void>,
) {
  render(
    <MemoryRouter>
      <ShelfView albums={albums} covers={{}} resolved={150} searchAlbums={searchAlbums} onAdd={onAdd} wish={wish}
        {...(onUndoAdd ? { onUndoAdd } : {})} />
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

  it("a tap on the row opens it (no add); its Add button adds, once", async () => {
    const onAdd = renderShelf(async () => [dzAlbum("Lush", "Spooky", "rg-1")]);
    await userEvent.type(screen.getByRole("searchbox", { name: "Find or add a record" }), "spooky");
    await userEvent.click(await screen.findByText("Spooky"));
    expect(onAdd).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Add Spooky by Lush to shelf" }));
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect((await screen.findAllByText("On your shelf")).length).toBeGreaterThan(0); // the row, and its open panel
  });

  it("does nothing when you click a row you already own", async () => {
    const onAdd = renderShelf(async () => [dzAlbum("Cocteau Twins", "Heaven or Las Vegas", "rg-2")]);
    await userEvent.type(screen.getByRole("searchbox", { name: "Find or add a record" }), "heaven or");
    await userEvent.click(await screen.findByText("Heaven or Las Vegas"));
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("Add to wishlist saves the record and shows Wished ✓; Add still adds to the shelf", async () => {
    const wished = new Set<string>();
    const wish = { has: (a: { title: string }) => wished.has(a.title), addAlbum: vi.fn(async (a: Album) => { wished.add(a.title); }) };
    const onAdd = renderShelf(async () => [dz("Lush", "Spooky", "rg-1")], undefined, wish);
    await userEvent.type(screen.getByRole("searchbox", { name: "Find or add a record" }), "spooky");
    await userEvent.click(await screen.findByRole("button", { name: "Add Spooky by Lush to wishlist" }));
    expect(wish.addAlbum).toHaveBeenCalledWith(expect.objectContaining({ title: "Spooky" }));
    expect(onAdd).not.toHaveBeenCalled();
    expect(await screen.findByText("Wished ✓")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add Spooky by Lush to shelf" }));
    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  it("offers Undo right in the row after adding, in case the tap was a slip", async () => {
    const onUndoAdd = vi.fn(async (_a: Album) => {});
    const onAdd = renderShelf(async () => [dz("Lush", "Spooky", "rg-1")], undefined, undefined, onUndoAdd);
    await userEvent.type(screen.getByRole("searchbox", { name: "Find or add a record" }), "spooky");
    await userEvent.click(await screen.findByRole("button", { name: "Add Spooky by Lush to shelf" }));
    expect(onAdd).toHaveBeenCalledTimes(1);
    await userEvent.click(await screen.findByRole("button", { name: "Undo adding Spooky" }));
    expect(onUndoAdd).toHaveBeenCalledWith(expect.objectContaining({ title: "Spooky" }));
    expect(await screen.findByRole("button", { name: "Add Spooky by Lush to shelf" })).toBeInTheDocument();
  });

  it("shows Undo at once, without waiting for the add (which waits for the cover) to finish", async () => {
    const onAdd = vi.fn(() => new Promise<void>(() => {}));
    renderShelf(async () => [dz("Lush", "Spooky", "rg-1")], onAdd, undefined, vi.fn(async () => {}));
    await userEvent.type(screen.getByRole("searchbox", { name: "Find or add a record" }), "spooky");
    await userEvent.click(await screen.findByRole("button", { name: "Add Spooky by Lush to shelf" }));
    expect(await screen.findByRole("button", { name: "Undo adding Spooky" })).toBeInTheDocument();
  });

  it("tapping the Wished ✓ label does nothing (it is a status, not part of the row's Add)", async () => {
    const wish = { has: () => true, addAlbum: vi.fn(async () => {}) };
    const onAdd = renderShelf(async () => [dz("Lush", "Spooky", "rg-1")], undefined, wish);
    await userEvent.type(screen.getByRole("searchbox", { name: "Find or add a record" }), "spooky");
    await userEvent.click(await screen.findByText("Wished ✓"));
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("offers no wishlist button without a wish handler (empty shelf)", async () => {
    renderShelf(async () => [dz("Lush", "Spooky", "rg-1")]);
    await userEvent.type(screen.getByRole("searchbox", { name: "Find or add a record" }), "spooky");
    await screen.findByRole("button", { name: "Add Spooky by Lush to shelf" });
    expect(screen.queryByRole("button", { name: /to wishlist/ })).toBeNull();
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
