// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { ShelfView } from "../../src/components/Shelf";
import { parseDiscogsCsv } from "../../src/lib/csv";
import { setPhone } from "../phone";

const parsed = parseDiscogsCsv(readFileSync("test/fixtures/collection.csv", "utf8"));
const albums = "albums" in parsed ? parsed.albums : [];

function renderShelf() {
  render(
    <MemoryRouter>
      <ShelfView albums={albums} covers={{}} resolved={albums.length} />
    </MemoryRouter>,
  );
}

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });

describe("phone view switch", () => {
  it("offers Crate only on a phone and opens the shelf in it", () => {
    setPhone(true);
    renderShelf();
    expect(screen.getByRole("button", { name: "Crate" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("crate-view")).toBeInTheDocument();
  });

  it("keeps the phone choice apart from the desktop one", async () => {
    localStorage.setItem("vs:view", "grid");
    setPhone(true);
    renderShelf();
    await userEvent.click(screen.getByRole("button", { name: "Spines" }));
    expect(localStorage.getItem("vs:view:phone")).toBe("spines");
    expect(localStorage.getItem("vs:view")).toBe("grid");
  });

  it("has no Crate button on desktop", () => {
    setPhone(false);
    renderShelf();
    expect(screen.queryByRole("button", { name: "Crate" })).toBeNull();
  });

  it("switches live when the window crosses 640 px", () => {
    setPhone(false);
    renderShelf();
    expect(screen.getByTestId("spines-view")).toBeInTheDocument();
    setPhone(true);
    expect(screen.getByTestId("crate-view")).toBeInTheDocument();
    setPhone(false);
    expect(screen.getByTestId("spines-view")).toBeInTheDocument();
  });
});
