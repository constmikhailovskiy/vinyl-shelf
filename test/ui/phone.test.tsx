// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useParams } from "react-router-dom";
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

function RecordStub() {
  const { id } = useParams();
  return <p>record {id}</p>;
}
function renderShelfWithRoutes() {
  render(
    <MemoryRouter initialEntries={["/shelf"]}>
      <Routes>
        <Route path="/shelf" element={<ShelfView albums={albums} covers={{}} resolved={albums.length} />} />
        <Route path="/r/:id" element={<RecordStub />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("phone spines", () => {
  beforeEach(() => { setPhone(true); localStorage.setItem("vs:view:phone", "spines"); });

  it("draws one swipeable row per group", () => {
    renderShelfWithRoutes();
    const rows = screen.getAllByTestId("spine-row");
    expect(rows[0]).toHaveTextContent("4AD");
    expect(rows[0]).toHaveTextContent("12 records · swipe →");
  });

  it("pulls the cover out on the first tap and opens on the second", async () => {
    renderShelfWithRoutes();
    const spine = screen.getAllByRole("link", { name: /Cocteau Twins — Heaven Or Las Vegas/ })[0]!;
    await userEvent.click(spine);
    expect(spine).toHaveAttribute("data-out", "true");
    expect(screen.getByText("Tap again to open")).toBeInTheDocument();
    await userEvent.click(spine);
    expect(screen.getByText(/^record /)).toBeInTheDocument();
  });

  it("moves the pulled-out state to the next spine tapped", async () => {
    renderShelfWithRoutes();
    const [a, b] = screen.getAllByRole("link", { name: /Cocteau Twins/ });
    await userEvent.click(a!);
    await userEvent.click(b!);
    expect(a).not.toHaveAttribute("data-out");
    expect(b).toHaveAttribute("data-out", "true");
  });
});

describe("desktop spines", () => {
  it("open on the first click, as before", async () => {
    setPhone(false);
    renderShelfWithRoutes();
    await userEvent.click(screen.getAllByRole("link", { name: /Cocteau Twins — Heaven Or Las Vegas/ })[0]!);
    expect(screen.getByText(/^record /)).toBeInTheDocument();
  });
});
