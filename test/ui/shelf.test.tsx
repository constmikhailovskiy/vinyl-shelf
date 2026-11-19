// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { parseDiscogsCsv } from "../../src/lib/csv";
import { groupAlbums } from "../../src/lib/group";
import { ShelfView } from "../../src/components/Shelf";
import type { Album, CoverInfo } from "../../shared/types";

const parsed = parseDiscogsCsv(readFileSync("test/fixtures/collection.csv", "utf8"));
const albums = "albums" in parsed ? parsed.albums : [];

function renderShelf(props: { covers?: Record<string, CoverInfo>; resolved?: number } = {}) {
  render(
    <MemoryRouter>
      <ShelfView albums={albums} covers={props.covers ?? {}} resolved={props.resolved ?? 0} />
    </MemoryRouter>,
  );
}

beforeEach(() => localStorage.clear());

describe("groupAlbums", () => {
  it("groups by decade, oldest first", () => {
    const groups = groupAlbums(albums, "year");
    expect(groups[0]!.name).toBe("1970s");
    expect(groups.map((g) => g.name)).toEqual([...groups.map((g) => g.name)].sort());
  });
  it("groups by first label, 4AD first with 12 records", () => {
    const groups = groupAlbums(albums, "label");
    expect(groups[0]!.name).toBe("4AD");
    expect(groups[0]!.items).toHaveLength(12);
  });
  it("groups by month added, newest first", () => {
    const groups = groupAlbums(albums, "added");
    expect(groups[0]!.name).toBe("Nov 2025");
  });
  it("names months with three letters", () => {
    expect(groupAlbums(albums, "added").map((g) => g.name)).toContain("Sep 2025");
  });
  it("groups by the artist's first letter", () => {
    const groups = groupAlbums(albums, "artist");
    expect(groups[0]!.name).toBe("A");
    expect(groups[0]!.items.every((a) => a.artist.toUpperCase().startsWith("A"))).toBe(true);
  });
});

describe("ShelfView", () => {
  it("shows the record count and switches to the grid, remembering the choice", async () => {
    renderShelf({ resolved: 150 });
    expect(screen.getByText("150 records")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Grid" }));
    expect(screen.getByTestId("grid-view")).toBeInTheDocument();
    expect(localStorage.getItem("vs:view")).toBe("grid");
  });

  it("draws a double LP as a thicker spine", () => {
    renderShelf({ resolved: 150 });
    const spine = screen.getByRole("link", { name: "BadBadNotGood — IV" });
    expect(spine.style.getPropertyValue("--w")).toBe("36px");
  });

  it("counts covers while they are being found and hides the counter when done", () => {
    renderShelf({ resolved: 0 });
    expect(screen.getByText("fetching covers 0/150")).toBeInTheDocument();
  });

  it("hides the counter once every cover is resolved", () => {
    renderShelf({ resolved: 150 });
    expect(screen.queryByText(/fetching covers/)).not.toBeInTheDocument();
  });

  it("re-sorts when another pill is picked", async () => {
    renderShelf({ resolved: 150 });
    await userEvent.click(screen.getByRole("button", { name: "Year" }));
    expect(screen.getByRole("button", { name: "Year" })).toHaveAttribute("aria-pressed", "true");
    const first = screen.getAllByTestId("group-divider")[0]!;
    expect(within(first).getByText("1970s")).toBeInTheDocument();
  });
});
