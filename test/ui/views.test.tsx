// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { ShelfView } from "../../src/components/Shelf";
import type { Album } from "../../shared/types";

const shelf = (n: number): Album[] => Array.from({ length: n }, (_, i) => ({
  id: `deezer:${i + 1}`, artist: `Artist ${i}`, title: `Title ${i}`, year: 1990, labels: ["L"], catalogNos: [], format: "Album", discs: 1, dateAdded: null,
}));
const show = (n: number) => render(<MemoryRouter><ShelfView albums={shelf(n)} covers={{}} resolved={n} /></MemoryRouter>);

beforeEach(() => localStorage.clear());

describe("desktop view default", () => {
  it("opens a small shelf as a grid of covers: a few spines on an empty wall look lost", () => {
    show(3);
    expect(screen.getByRole("button", { name: "Grid" })).toHaveAttribute("aria-pressed", "true");
  });

  it("opens a shelf of a dozen or more as spines", () => {
    show(12);
    expect(screen.getByRole("button", { name: "Spines" })).toHaveAttribute("aria-pressed", "true");
  });

  it("keeps the view the person chose, whatever the size", () => {
    localStorage.setItem("vs:view", "spines");
    show(3);
    expect(screen.getByRole("button", { name: "Spines" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("finding a record on the shelf", () => {
  it("matches artist and title typed together, words in any order, partial last word", async () => {
    const twin: Album = { id: "deezer:9", artist: "Vanishing Twin", title: "Archives", year: 2023, labels: [], catalogNos: [],
      format: "Album", discs: 1, dateAdded: null };
    render(<MemoryRouter><ShelfView albums={[...shelf(3), twin]} covers={{}} resolved={4} /></MemoryRouter>);
    const box = screen.getByRole("searchbox");
    for (const q of ["Vanishing Twin Archive", "archives vanishing", "twin arch"]) {
      fireEvent.change(box, { target: { value: q } });
      expect(screen.queryByText(/No records on (your|this) shelf match/)).toBeNull();
      expect(screen.getAllByText("Archives").length).toBeGreaterThan(0);
    }
    fireEvent.change(box, { target: { value: "Vanishing Twin Pyramid" } });
    expect(screen.getByText(/No records on (your|this) shelf match/)).toBeInTheDocument();
  });
});

describe("counts", () => {
  it("says 1 record, not 1 records", () => {
    show(1);
    expect(screen.getAllByText("1 record").length).toBeGreaterThan(0);
    expect(screen.queryByText(/\b1 records\b/)).toBeNull();
  });
});
