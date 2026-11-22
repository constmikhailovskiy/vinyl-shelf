// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { clear } from "idb-keyval";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Album } from "../../shared/types";

const results = vi.hoisted(() => ({ albums: [] as Album[] }));
vi.mock("../../src/lib/api", () => ({
  fetchDetails: async () => ({ status: "empty" }), fetchFacts: async () => ({ status: "empty" }),
  fetchRecs: async () => ({ status: "empty" }), fetchCover: async () => null, searchAlbums: async () => results.albums,
  fetchMeta: async () => ({ originalYear: null, label: null }),
}));

import { AppRoutes } from "../../src/App";
import { WishlistView } from "../../src/components/WishlistView";
import { addWish, loadWishlist } from "../../src/lib/wishlist";
import { loadShelf, saveShelf } from "../../src/lib/store";

const dz = (n: number, artist: string, title: string): Album => ({
  id: `deezer:${n}`, artist, title, year: 1991, labels: [], catalogNos: [], format: "Album", discs: 1, dateAdded: null, deezerAlbumId: n,
});
const owned: Album = { ...dz(1, "Cocteau Twins", "Heaven Or Las Vegas"), id: "discogs:1" };
const open = (path: string) => render(<MemoryRouter initialEntries={[path]}><AppRoutes /></MemoryRouter>);
const fetchSpy = vi.fn(async () => new Response("{}"));

beforeEach(async () => { results.albums = []; await clear(); localStorage.clear(); vi.stubGlobal("fetch", fetchSpy); fetchSpy.mockClear(); });
afterEach(() => vi.unstubAllGlobals());

describe("Wishlist page", () => {
  it("lists wishes as cards with Got it and Remove", async () => {
    await saveShelf([owned]);
    await addWish(dz(2, "Lush", "Spooky"));
    open("/wishlist");
    const card = (await screen.findAllByText("Spooky"))[0]!.closest("li")!;
    expect(within(card).getByText("Lush")).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: "Got it" })).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: "Remove" })).toBeInTheDocument();
  });

  it("a card's cover and title open the record's page", async () => {
    await saveShelf([owned]);
    await addWish(dz(2, "Lush", "Spooky"));
    open("/wishlist");
    const card = (await screen.findAllByText("Spooky"))[0]!.closest("li")!;
    expect(within(card).getByRole("link", { name: "Open Spooky by Lush" })).toHaveAttribute("href", "/r/deezer-2");
  });

  it("a friend's shared wishlist cards don't link to record pages", () => {
    render(<MemoryRouter><WishlistView items={[dz(2, "Lush", "Spooky")]} covers={{}} mode={{ kind: "visitor", claims: null }} /></MemoryRouter>);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("Got it moves the record onto the shelf and off the page", async () => {
    await saveShelf([owned]);
    await addWish(dz(2, "Lush", "Spooky"));
    open("/wishlist");
    await userEvent.click(await screen.findByRole("button", { name: "Got it" }));
    expect(await screen.findByText("On your shelf ✓")).toBeInTheDocument();
    expect((await loadShelf()).map((a) => a.title)).toContain("Spooky");
    expect(await loadWishlist()).toEqual([]);
  });

  it("Remove takes it off the list only", async () => {
    await saveShelf([owned]);
    await addWish(dz(2, "Lush", "Spooky"));
    open("/wishlist");
    await userEvent.click(await screen.findByRole("button", { name: "Remove" }));
    expect(await screen.findByText("Nothing on your wishlist yet. Add records from search or from a record's suggestions, or import your Discogs wantlist.")).toBeInTheDocument();
    expect((await loadShelf()).map((a) => a.title)).toEqual(["Heaven Or Las Vegas"]);
  });

  it("offers a way to wish from the empty state", async () => {
    await saveShelf([owned]);
    open("/wishlist");
    expect(await screen.findByRole("link", { name: "Search for a record to wish for →" })).toHaveAttribute("href", "/wishlist?add=1");
  });

  it("shows the empty-state copy", async () => {
    await saveShelf([owned]);
    open("/wishlist");
    expect(await screen.findByText("Nothing on your wishlist yet. Add records from search or from a record's suggestions, or import your Discogs wantlist.")).toBeInTheDocument();
  });

  it("imports a Discogs wantlist CSV and says what it added", async () => {
    await saveShelf([owned]);
    open("/wishlist");
    const csv = "Catalog#,Artist,Title,Label,Format,Rating,Released,release_id,Notes\n" +
      "x,Lush,Spooky,4AD,LP,,1992,123456,\nx,Cocteau Twins,Heaven Or Las Vegas,4AD,LP,,1990,138667,\n";
    await userEvent.upload(await screen.findByLabelText("Import your Discogs wantlist"), new File([csv], "wantlist.csv", { type: "text/csv" }));
    expect(await screen.findByText("Added 1 · 1 already on your shelf")).toBeInTheDocument();
    expect((await screen.findAllByText("Spooky")).length).toBeGreaterThan(0);
    expect((await loadWishlist()).map((w) => w.id)).toEqual(["discogs:123456"]);
  });

  it("refuses a collection export, so owned records don't land on the wishlist", async () => {
    await saveShelf([owned]);
    open("/wishlist");
    const csv = "Catalog#,Artist,Title,Label,Format,Rating,Released,release_id,CollectionFolder,Date Added\n" +
      "x,Lush,Spooky,4AD,LP,,1992,123456,Uncategorized,2024-01-01 10:00:00\n";
    await userEvent.upload(await screen.findByLabelText("Import your Discogs wantlist"), new File([csv], "collection.csv", { type: "text/csv" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This looks like your collection, not your wantlist.");
    expect(await loadWishlist()).toEqual([]);
  });

  it("never fetches claims on the owner's page", async () => {
    await saveShelf([owned]);
    await addWish(dz(2, "Lush", "Spooky"));
    open("/wishlist");
    await screen.findAllByText("Spooky");
    await new Promise((r) => setTimeout(r, 30));
    const urls = (fetchSpy.mock.calls as unknown as [unknown][]).map((c) => String(c[0]));
    expect(urls.filter((u) => u.includes("/claims"))).toEqual([]);
  });
});

describe("header", () => {
  it("shows Wishlist, after Shelf, even while the shelf is empty", async () => {
    open("/shelf");
    const nav = await screen.findByRole("navigation", { name: "Main" });
    expect(within(nav).getAllByRole("link").map((l) => l.textContent)).toEqual(["Shelf", "Wishlist", "Add a record"]);
  });

  it("offers Wish in the shelf's search with an empty shelf", async () => {
    results.albums = [dz(2, "Lush", "Spooky")];
    open("/shelf?add=1");
    await userEvent.type(await screen.findByRole("searchbox", { name: "Find or add a record" }), "spooky");
    expect(await screen.findByRole("button", { name: "Add Spooky by Lush to wishlist" })).toBeInTheDocument();
  });

  it("links Wishlist once the shelf has a record", async () => {
    await saveShelf([owned]);
    open("/shelf");
    expect(await screen.findByRole("link", { name: "Wishlist" })).toHaveAttribute("href", "/wishlist");
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getAllByRole("link").map((l) => l.textContent)).toEqual(["Shelf", "Wishlist", "Add a record"]);
  });

  it("marks only one link as the current page while adding", async () => {
    await saveShelf([owned]);
    open("/shelf?add=1");
    const nav = await screen.findByRole("navigation", { name: "Main" });
    await within(nav).findByRole("link", { name: "Wishlist" });
    const current = nav.querySelectorAll("[aria-current='page'], .active");
    expect([...current].map((l) => l.textContent)).toEqual(["Shelf"]); // you're adding to the shelf: it stays current
  });
});

describe("adding from the Wishlist (you stay on the list you're on)", () => {
  it("Add a record opens the wishlist's own search there, and Wishlist stays the current page", async () => {
    await saveShelf([owned]);
    open("/wishlist");
    const nav = await screen.findByRole("navigation", { name: "Main" });
    expect(await within(nav).findByRole("link", { name: "Add a record" })).toHaveAttribute("href", "/wishlist?add=1");
  });

  it("focuses the search when Add a record is clicked while already on the page (Wishlist and Shelf)", async () => {
    await saveShelf([owned]);
    open("/wishlist");
    await userEvent.click(await screen.findByRole("link", { name: "Add a record" }));
    expect(await screen.findByRole("searchbox", { name: "Find a record to wish for" })).toHaveFocus();
    await userEvent.click(screen.getByRole("link", { name: "Shelf" }));
    await screen.findByRole("heading", { level: 1, name: "Shelf" });
    await userEvent.click(screen.getByRole("link", { name: "Add a record" }));
    await waitFor(() => expect(screen.getByRole("searchbox", { name: "Find or add a record" })).toHaveFocus());
  });

  it("the empty state's link opens the search expanded, as on the Shelf; it folds back when emptied and left", async () => {
    await saveShelf([owned]);
    open("/wishlist");
    const toolbar = (await screen.findByRole("heading", { level: 1, name: "Wishlist" })).closest(".toolbar")!;
    expect(toolbar).not.toHaveAttribute("data-searching");
    await userEvent.click(await screen.findByRole("link", { name: "Search for a record to wish for →" }));
    const box = await screen.findByRole("searchbox", { name: "Find a record to wish for" });
    await waitFor(() => expect(box).toHaveFocus());
    expect(toolbar).toHaveAttribute("data-searching", "true");
    box.blur();
    await waitFor(() => expect(toolbar).not.toHaveAttribute("data-searching"));
  });

  it("wishes from search with Wish, offers Undo, and keeps you on the Wishlist", async () => {
    await saveShelf([owned]);
    results.albums = [dz(2, "Lush", "Spooky"), dz(3, "Slowdive", "Souvlaki")];
    open("/wishlist?add=1");
    const box = await screen.findByRole("searchbox", { name: "Find a record to wish for" });
    expect(box).toHaveFocus();
    await userEvent.type(box, "slowdive");
    await userEvent.click(await screen.findByRole("button", { name: "Wish for Spooky by Lush" }));
    expect(await screen.findByRole("button", { name: "Undo wishing for Spooky" })).toBeInTheDocument();
    expect((await loadWishlist()).map((w) => w.title)).toEqual(["Spooky"]);
    await userEvent.click(screen.getByRole("button", { name: "Wish for Souvlaki by Slowdive" }));
    await waitFor(async () => expect((await loadWishlist()).map((w) => w.title).sort()).toEqual(["Souvlaki", "Spooky"]));
    await userEvent.click(screen.getByRole("button", { name: "Undo wishing for Spooky" }));
    await waitFor(async () => expect((await loadWishlist()).map((w) => w.title)).toEqual(["Souvlaki"]));
    expect(screen.getByRole("heading", { level: 1, name: "Wishlist" })).toBeInTheDocument();
  });

  it("'I own it' puts a result on the shelf instead, and an owned record can't be wished", async () => {
    await saveShelf([owned]);
    results.albums = [dz(2, "Lush", "Spooky"), dz(9, "Cocteau Twins", "Heaven Or Las Vegas")];
    open("/wishlist?add=1");
    await userEvent.type(await screen.findByRole("searchbox", { name: "Find a record to wish for" }), "lush");
    await userEvent.click(await screen.findByRole("button", { name: "I own Spooky by Lush" }));
    await waitFor(async () => expect((await loadShelf()).map((a) => a.title)).toContain("Spooky"));
    expect(await loadWishlist()).toEqual([]);
    const heaven = screen.getByText("Heaven Or Las Vegas").closest(".add-row")!;
    expect(within(heaven as HTMLElement).getByText("On your shelf")).toBeInTheDocument();
    expect(within(heaven as HTMLElement).queryByRole("button", { name: /Wish for/ })).toBeNull();
  });
});

describe("importing a Discogs collection from the Shelf", () => {
  const collection = (rows: string[]) => new File(
    ["Catalog#,Artist,Title,Label,Format,Rating,Released,release_id,CollectionFolder,Date Added\n" + rows.join("\n") + "\n"],
    "collection.csv", { type: "text/csv" });

  it("merges the file into the shelf and says what it added", async () => {
    await saveShelf([owned]);
    open("/shelf");
    await userEvent.upload(await screen.findByLabelText("Import your Discogs collection"), collection([
      "x,Cocteau Twins,Heaven Or Las Vegas,4AD,LP,,1990,1,Uncategorized,2024-01-01 10:00:00",
      "x,Lush,Spooky,4AD,LP,,1992,123456,Uncategorized,2024-01-02 10:00:00",
    ]));
    expect(await screen.findByText("Added 1 · 1 already on your shelf")).toBeInTheDocument();
    expect((await loadShelf()).map((a) => a.id).sort()).toEqual(["discogs:1", "discogs:123456"]);
    expect((await screen.findAllByText("Spooky")).length).toBeGreaterThan(0);
  });

  it("refuses a wantlist export", async () => {
    await saveShelf([owned]);
    open("/shelf");
    await userEvent.upload(await screen.findByLabelText("Import your Discogs collection"),
      new File(["Catalog#,Artist,Title,Label,Format,Rating,Released,release_id,Notes\nx,Lush,Spooky,4AD,LP,,1992,123456,\n"], "wantlist.csv", { type: "text/csv" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This looks like your wantlist, not your collection.");
    expect((await loadShelf()).map((a) => a.id)).toEqual(["discogs:1"]);
  });
});

describe("import placement (a page action: at the right edge, beside Share)", () => {
  it("Shelf: an 'Import from Discogs' icon button sits right before Share", async () => {
    await saveShelf([owned]);
    open("/shelf");
    const share = await screen.findByRole("button", { name: "Share your shelf" });
    const importer = document.querySelector("label[for='collection-file']")!;
    expect(importer).toHaveAttribute("title", "Import from Discogs");
    expect(importer.closest(".page-actions")).toBe(share.closest(".page-actions"));
    expect(importer.compareDocumentPosition(share) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByLabelText("Import your Discogs collection")).toBeInTheDocument();
  });

  it("Wishlist: the wantlist import sits at the right edge the same way", async () => {
    await saveShelf([owned]);
    open("/wishlist");
    await screen.findByRole("heading", { level: 1, name: "Wishlist" });
    const importer = document.querySelector("label[for='wantlist-file']")!;
    expect(importer).toHaveAttribute("title", "Import wantlist from Discogs");
    expect(importer.closest(".page-actions")).not.toBeNull();
  });

  it("an empty shelf's 'import your Discogs collection' opens the file picker", async () => {
    open("/shelf");
    const link = await screen.findByText("import your Discogs collection");
    expect(link.closest("label")).toHaveAttribute("for", "collection-file");
  });
});
