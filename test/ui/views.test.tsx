// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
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
