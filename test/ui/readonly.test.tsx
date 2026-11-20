// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Album } from "../../shared/types";

vi.mock("../../src/lib/api", () => ({
  fetchDetails: async () => ({ status: "empty" }),
  fetchFacts: async () => ({ status: "empty" }),
  fetchRecs: async () => ({ status: "empty" }),
  fetchCover: async () => null,
}));

import { ShelfView } from "../../src/components/Shelf";
import { RecordView } from "../../src/components/RecordView";
import { parseDiscogsCsv } from "../../src/lib/csv";
import { sharedPaths } from "../../src/lib/paths";
import { setPhone } from "../phone";

const parsed = parseDiscogsCsv(readFileSync("test/fixtures/collection.csv", "utf8"));
const albums = "albums" in parsed ? parsed.albums : [];
const ID = "AbCdEfGhIj";

function renderShared() {
  render(
    <MemoryRouter>
      <ShelfView albums={albums} covers={{}} resolved={albums.length} readOnly paths={sharedPaths(ID)} />
    </MemoryRouter>,
  );
}

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });

describe("read-only shelf", () => {
  it("starts from the viewer's view but never writes view or sort preferences", async () => {
    localStorage.setItem("vs:view", "grid");
    renderShared();
    expect(screen.getByTestId("grid-view")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Spines" }));
    await userEvent.click(screen.getByRole("button", { name: "Artist" }));
    expect(screen.getByTestId("spines-view")).toBeInTheDocument();
    expect(localStorage.getItem("vs:view")).toBe("grid");
    expect(localStorage.getItem("vs:sort")).toBeNull();
  });

  it("links records to /s/<id>/r/<record>", () => {
    localStorage.setItem("vs:view", "grid");
    renderShared();
    const first = screen.getAllByRole("link")[0]!;
    expect(first.getAttribute("href")).toMatch(new RegExp(`^/s/${ID}/r/discogs-\\d+$`));
  });

  it("says This shelf is empty. for an empty shared shelf", () => {
    render(<MemoryRouter><ShelfView albums={[]} covers={{}} resolved={0} readOnly paths={sharedPaths(ID)} /></MemoryRouter>);
    expect(screen.getByText("This shelf is empty.")).toBeInTheDocument();
  });

  it("a crate on a shared shelf remembers its place under vs:crate:s:<id> only", async () => {
    setPhone(true);
    renderShared();
    await userEvent.click(screen.getByRole("button", { name: "Next record" }));
    expect(sessionStorage.getItem(`vs:crate:s:${ID}`)).toBeTruthy();
    expect(sessionStorage.getItem("vs:crate")).toBeNull();
    expect(localStorage.getItem("vs:view:phone")).toBeNull();
  });
});

describe("read-only record", () => {
  const heaven = albums.find((a) => a.title === "Heaven Or Las Vegas") as Album;
  function renderRecord() {
    render(
      <MemoryRouter initialEntries={["/s/x/r/y"]}>
        <Routes>
          <Route path="/s/x/r/y" element={<RecordView album={heaven} cover={undefined} shelf={[]} backTo={`/s/${ID}`} backLabel="← Olena" />} />
          <Route path={`/s/${ID}`} element={<p>shared shelf</p>} />
        </Routes>
      </MemoryRouter>,
    );
  }

  it("has no Remove button without onRemove", () => {
    renderRecord();
    expect(screen.queryByRole("button", { name: "Remove from shelf" })).toBeNull();
  });

  it("back link and Escape go to backTo", async () => {
    renderRecord();
    expect(screen.getByRole("link", { name: "← Olena" })).toHaveAttribute("href", `/s/${ID}`);
    await userEvent.keyboard("{Escape}");
    expect(await screen.findByText("shared shelf")).toBeInTheDocument();
  });
});
