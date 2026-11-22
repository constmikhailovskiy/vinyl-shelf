// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { clear } from "idb-keyval";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Album } from "../../shared/types";

const net = vi.hoisted(() => ({
  album: null as unknown, albumCalls: [] as string[], factsCalls: 0, meta: { originalYear: 1993, label: "Creation Records" },
  recs: { status: "empty" } as unknown, search: [] as unknown[],
}));
vi.mock("../../src/lib/api", () => ({
  fetchDetails: async () => ({ status: "empty" }),
  fetchFacts: async () => { net.factsCalls++; return { status: "empty" }; },
  fetchRecs: async () => net.recs,
  fetchCover: async () => null,
  searchAlbums: async () => net.search,
  fetchMeta: async () => net.meta,
  fetchAlbum: async (id: string) => { net.albumCalls.push(id); if (net.album === "fail") throw new Error("down"); return net.album; },
}));

import { AppRoutes } from "../../src/App";
import { addWish, loadWishlist } from "../../src/lib/wishlist";
import { loadShelf, saveShelf } from "../../src/lib/store";

const dz = (n: number, artist: string, title: string): Album => ({
  id: `deezer:${n}`, artist, title, year: null, labels: [], catalogNos: [], format: "Album", discs: 1, dateAdded: null, deezerAlbumId: n,
});
const owned: Album = { ...dz(1, "Cocteau Twins", "Heaven Or Las Vegas"), id: "discogs:1" };
const souvlaki = dz(5, "Slowdive", "Souvlaki");
const open = (path: string, state?: unknown) =>
  render(<MemoryRouter initialEntries={[state ? { pathname: path, state } : path]}><AppRoutes /></MemoryRouter>);

beforeEach(async () => { await clear(); net.album = null; net.albumCalls = []; net.factsCalls = 0; net.recs = { status: "empty" }; net.search = []; });

describe("record page for any album", () => {
  it("a wish opens with Got it; Got it turns it into a shelf page in place", async () => {
    await saveShelf([owned]);
    await addWish(souvlaki);
    open("/r/deezer-5");
    await userEvent.click(await screen.findByRole("button", { name: "Got it" }));
    expect(await screen.findByRole("button", { name: "Remove from shelf" })).toBeInTheDocument();
    expect((await loadShelf()).map((a) => a.title)).toContain("Souvlaki");
    expect(await loadWishlist()).toEqual([]);
  });

  it("an album passed along from a suggestion shows as in neither list, without fetching it", async () => {
    await saveShelf([owned]);
    open("/r/deezer-5", { album: souvlaki, from: "/r/discogs-1" });
    expect(await screen.findByRole("button", { name: "Add to shelf" })).toBeInTheDocument();
    expect(net.albumCalls).toEqual([]);
    expect(screen.getByRole("link", { name: /Back/ })).toHaveAttribute("href", "/r/discogs-1");
  });

  it("shows the original year and label for an album in neither list (MusicBrainz, no model)", async () => {
    open("/r/deezer-5", { album: souvlaki });
    expect(await screen.findByText("1993")).toBeInTheDocument();
    expect(screen.getByText("Creation Records")).toBeInTheDocument();
    expect(net.factsCalls).toBe(0);
  });

  it("the same address opened directly fetches the album from Deezer", async () => {
    net.album = souvlaki;
    open("/r/deezer-5");
    expect(await screen.findByRole("heading", { name: "Souvlaki" })).toBeInTheDocument();
    expect(net.albumCalls).toEqual(["5"]);
  });

  it("says so when the album can't be loaded", async () => {
    net.album = "fail";
    open("/r/deezer-5");
    expect(await screen.findByText("Couldn't load this album right now.")).toBeInTheDocument();
  });

  it("a Discogs address in neither list still says it isn't on your shelf", async () => {
    await saveShelf([owned]);
    open("/r/discogs-999");
    expect(await screen.findByText("This record isn't on your shelf.")).toBeInTheDocument();
  });

  it("Add to wishlist turns the page into a wishlist page, and facts load only then", async () => {
    open("/r/deezer-5", { album: souvlaki });
    await userEvent.click(await screen.findByRole("button", { name: "Add to wishlist" }));
    expect(await screen.findByRole("button", { name: "Got it" })).toBeInTheDocument();
    await waitFor(() => expect(net.factsCalls).toBe(1));
    expect((await loadWishlist()).map((w) => w.id)).toEqual(["deezer:5"]);
  });

  it("a wish's back link goes to the wishlist", async () => {
    await addWish(souvlaki);
    open("/r/deezer-5");
    // Wait for the record page itself (the header's Wishlist link is always there).
    await screen.findByRole("button", { name: "Got it" });
    expect(document.querySelector(".record .back")).toHaveAttribute("href", "/wishlist");
  });

  it("a suggestion wished with ＋ Wish opens as a wish (Got it), in the same visit", async () => {
    await saveShelf([owned]);
    net.recs = { status: "ok", data: { recs: [{ artist: "Slowdive", title: "Souvlaki", why: "w" }] } };
    net.search = [souvlaki];
    open("/r/discogs-1");
    await userEvent.click(await screen.findByRole("button", { name: "Wish for Souvlaki by Slowdive" }));
    await screen.findByText("Wished ✓");
    await userEvent.click(screen.getByRole("button", { name: "Open Souvlaki by Slowdive" }));
    expect(await screen.findByRole("button", { name: "Got it" })).toBeInTheDocument();
  });

  it("quick taps on Add to shelf and Add to wishlist never put the album in both lists", async () => {
    open("/r/deezer-5", { album: souvlaki });
    const toShelf = await screen.findByRole("button", { name: "Add to shelf" });
    const toWish = screen.getByRole("button", { name: "Add to wishlist" });
    toShelf.click();
    toWish.click();
    await new Promise((r) => setTimeout(r, 100));
    const onShelf = (await loadShelf()).some((a) => a.title === "Souvlaki");
    const wished = (await loadWishlist()).some((a) => a.title === "Souvlaki");
    expect(onShelf && wished).toBe(false);
    expect(onShelf || wished).toBe(true);
  });
});
