// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AddSearch, type AddAction } from "../../src/components/AddSearch";
import type { SearchAlbum } from "../../shared/types";

const spooky: SearchAlbum = { id: "deezer:6508995", artist: "Lush", title: "Spooky", year: null, labels: [], catalogNos: [], format: "Album",
  discs: 1, dateAdded: null, deezerAlbumId: 6508995, cover: "https://cdn-images.dzcdn.net/images/cover/x/250x250.jpg", tracks: 12 };
const split: SearchAlbum = { ...spooky, id: "deezer:7", title: "Split", deezerAlbumId: 7, cover: "https://cdn/split.jpg" };

function setup() {
  const added: unknown[] = [];
  const wished: unknown[] = [];
  const primary: AddAction = { label: "Add", longLabel: "Add to shelf", name: (a) => `Add ${a.title} by ${a.artist} to shelf`, done: "On your shelf",
    has: () => false, add: vi.fn(async (a) => { added.push(a); }) };
  const secondary: AddAction = { label: "Wish", name: (a) => `Add ${a.title} by ${a.artist} to wishlist`, done: "Wished ✓",
    has: () => false, add: vi.fn(async (a) => { wished.push(a); }) };
  const loadInfo = vi.fn(async () => ({ year: 1992, label: "4AD", tracks: 12, durationSec: 2700 }));
  render(<AddSearch query="lush" searchAlbums={async () => [spooky, split]} heading="Add to shelf" primary={primary} secondary={secondary} loadInfo={loadInfo} />);
  return { primary, secondary, loadInfo, added, wished };
}
const row = async (title: string) => (await screen.findByText(title)).closest(".add-row") as HTMLElement;

describe("search results you can look at before adding", () => {
  it("each row shows the cover and what kind of record it is, with its track count", async () => {
    setup();
    const r = await row("Spooky");
    expect(r.querySelector("img")).toHaveAttribute("src", spooky.cover);
    expect(r).toHaveTextContent("Lush · Album · 12 tracks");
  });

  it("a tap on the row opens its details instead of adding it", async () => {
    const t = setup();
    await userEvent.click(await screen.findByText("Spooky"));
    expect(t.primary.add).not.toHaveBeenCalled();
    expect(await screen.findByText("Released 1992 · 4AD · 12 tracks · 45 min")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Spooky/, expanded: true })).toBeInTheDocument();
    expect(t.loadInfo).toHaveBeenCalledTimes(1);
  });

  it("the details panel adds or wishes, and the saved record carries no cover or track count", async () => {
    const t = setup();
    await userEvent.click(await screen.findByText("Spooky"));
    const panel = (await screen.findByText("Released 1992 · 4AD · 12 tracks · 45 min")).closest(".add-details") as HTMLElement;
    expect(within(panel).getByRole("link", { name: /Deezer/i })).toHaveAttribute("href", "https://www.deezer.com/album/6508995");
    await userEvent.click(within(panel).getByRole("button", { name: "Add to shelf" }));
    expect(t.added).toHaveLength(1);
    expect(t.added[0]).not.toHaveProperty("cover");
    expect(t.added[0]).not.toHaveProperty("tracks");
  });

  it("the quick button on a row still adds in one tap, without opening it", async () => {
    const t = setup();
    await userEvent.click(await screen.findByRole("button", { name: "Add Spooky by Lush to shelf" }));
    expect(t.primary.add).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Released/)).toBeNull();
  });

  it("opening one row closes the other", async () => {
    setup();
    await userEvent.click(await screen.findByText("Spooky"));
    await screen.findByText("Released 1992 · 4AD · 12 tracks · 45 min");
    await userEvent.click(screen.getByText("Split"));
    expect(screen.getAllByText(/^Released/)).toHaveLength(1);
    expect(screen.getByRole("button", { name: /Split/, expanded: true })).toBeInTheDocument();
  });
});
