// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { ShelfView } from "../../src/components/Shelf";
import { parseDiscogsCsv } from "../../src/lib/csv";

const parsed = parseDiscogsCsv(readFileSync("test/fixtures/collection.csv", "utf8"));
const albums = "albums" in parsed ? parsed.albums : [];
const toolbar = () => document.querySelector(".toolbar")!;

beforeEach(() => { localStorage.clear(); });

describe("shelf search", () => {
  function renderShelf() {
    render(<MemoryRouter><ShelfView albums={albums} covers={{}} resolved={albums.length} /></MemoryRouter>);
    return screen.getByRole("searchbox");
  }

  it("expands across the toolbar while it has focus", async () => {
    const box = renderShelf();
    expect(toolbar()).not.toHaveAttribute("data-searching");
    await userEvent.click(box);
    expect(toolbar()).toHaveAttribute("data-searching", "true");
  });

  it("stays open while it holds a query, and closes when emptied and left", async () => {
    const box = renderShelf();
    await userEvent.click(box);
    await userEvent.type(box, "cocteau");
    fireEvent.blur(box);
    expect(toolbar()).toHaveAttribute("data-searching", "true");
    await userEvent.clear(box);
    fireEvent.blur(box);
    expect(toolbar()).not.toHaveAttribute("data-searching");
  });

  it("Escape clears the query and closes it", async () => {
    const box = renderShelf();
    await userEvent.click(box);
    await userEvent.type(box, "cocteau");
    await userEvent.keyboard("{Escape}");
    expect(box).toHaveValue("");
    expect(toolbar()).not.toHaveAttribute("data-searching");
  });
});
