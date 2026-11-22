// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Album } from "../../shared/types";

const store = vi.hoisted(() => ({ shelf: [] as Album[], saved: null as Album[] | null }));
vi.mock("../../src/lib/store", async (orig) => ({
  ...(await orig<typeof import("../../src/lib/store")>()),
  loadShelf: async () => store.shelf,
  saveShelf: async (a: Album[]) => { store.saved = a; },
  importShelf: async (a: Album[]) => {
    const real = await vi.importActual<typeof import("../../src/lib/store")>("../../src/lib/store");
    store.saved = real.mergeAlbums(store.shelf, a);
    return { added: a.length, existing: 0 };
  },
}));

import { Landing } from "../../src/components/Landing";

const csv = readFileSync("test/fixtures/collection.csv", "utf8");

function renderLanding() {
  render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/shelf" element={<p>shelf page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => { store.shelf = []; store.saved = null; });

describe("Landing", () => {
  it("imports a Discogs CSV and opens the shelf", async () => {
    renderLanding();
    await userEvent.upload(screen.getByLabelText("Import from Discogs"), new File([csv], "c.csv", { type: "text/csv" }));
    await screen.findByText("shelf page");
    expect(store.saved).toHaveLength(150);
  });

  it("refuses a wantlist export, so wished records don't land on the shelf", async () => {
    renderLanding();
    await userEvent.upload(screen.getByLabelText("Import from Discogs"), new File(["Catalog#,Artist,Title,Label,Format,Rating,Released,release_id,Notes\nx,Lush,Spooky,4AD,LP,,1992,123456,\n"], "w.csv", { type: "text/csv" }));
    expect(await screen.findByText(/looks like your wantlist, not your collection/)).toBeInTheDocument();
    expect(store.saved).toBeNull();
  });

  it("step 01 opens the shelf's search; step 02 picks the Discogs file straight away", async () => {
    renderLanding();
    const step1 = screen.getByText("Search and add").closest("a")!;
    expect(step1).toHaveAttribute("href", "/shelf?add=1");
    const step2 = screen.getByText("Or import from Discogs").closest("label")!;
    expect(step2).toHaveAttribute("for", "csv-file");
    await userEvent.upload(step2, new File([csv], "c.csv", { type: "text/csv" }));
    await screen.findByText("shelf page");
    expect(store.saved).toHaveLength(150);
  });

  it("explains a wrong file and saves nothing", async () => {
    renderLanding();
    await userEvent.upload(screen.getByLabelText("Import from Discogs"), new File(["a,b\n1,2"], "x.csv", { type: "text/csv" }));
    expect(await screen.findByText(/doesn't look like a Discogs collection export/)).toBeInTheDocument();
    expect(store.saved).toBeNull();
  });

  it("offers the saved shelf first", async () => {
    store.shelf = csv ? [1, 2, 3].map((i) => ({ id: `discogs:${i}` }) as Album) : [];
    renderLanding();
    expect(await screen.findByRole("link", { name: "Open your shelf (3 records)" })).toBeInTheDocument();
  });

  it("asks before starting from scratch when a shelf exists, then empties it and opens search", async () => {
    store.shelf = [1, 2, 3].map((i) => ({ id: `discogs:${i}` }) as Album);
    renderLanding();
    await screen.findByRole("link", { name: "Open your shelf (3 records)" });
    await userEvent.click(screen.getByRole("button", { name: /Start from scratch/ }));
    expect(screen.getByText("This removes your 3 records from this browser.")).toBeInTheDocument();
    expect(store.saved).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Yes, start over" }));
    expect(await screen.findByText("shelf page")).toBeInTheDocument();
    expect(store.saved).toEqual([]);
  });

  it("keeps the shelf when starting over is cancelled", async () => {
    store.shelf = [1, 2].map((i) => ({ id: `discogs:${i}` }) as Album);
    renderLanding();
    await screen.findByRole("link", { name: "Open your shelf (2 records)" });
    await userEvent.click(screen.getByRole("button", { name: /Start from scratch/ }));
    await userEvent.click(screen.getByRole("button", { name: "Keep my shelf" }));
    expect(screen.queryByText(/This removes your/)).toBeNull();
    expect(store.saved).toBeNull();
    expect(screen.getByRole("link", { name: "Open your shelf (2 records)" })).toBeInTheDocument();
  });

  it("puts Start from scratch first, as the primary way in, and Import from Discogs second", () => {
    renderLanding();
    const scratch = screen.getByRole("link", { name: /Start from scratch/ });
    const importRow = screen.getByText("Import from Discogs").closest(".row")!;
    expect(scratch.compareDocumentPosition(importRow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(scratch).not.toHaveClass("secondary");
    expect(scratch.querySelector(".row-arrow")).not.toBeNull();
    // A drawn arrow, centred in its circle: the "→" glyph sat on the text baseline and looked off-centre on phones.
    expect(scratch.querySelector(".row-arrow svg")).not.toBeNull();
    expect(scratch.querySelector(".row-arrow")!.textContent).toBe("");
    expect(importRow).toHaveClass("secondary");
    expect(importRow.querySelector(".row-arrow")).toBeNull();
  });

  it("shows the headline and both ways in", () => {
    renderLanding();
    expect(screen.getByRole("heading", { name: "Your records" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Start from scratch/ })).toHaveAttribute("href", "/shelf?add=1");
  });

  it("the record by the headline plays like a turntable: spins up on hover, coasts on leave, taps toggle on phones", () => {
    renderLanding();
    const platter = document.querySelector(".hero .platter") as HTMLElement;
    expect(platter).not.toBeNull();
    expect(platter.querySelector(".platter-sheen")).not.toBeNull(); // the light stays put while the grooves turn
    fireEvent.pointerEnter(platter, { pointerType: "mouse" });
    expect(platter.dataset.motor).toBe("on");
    fireEvent.pointerLeave(platter, { pointerType: "mouse" });
    expect(platter.dataset.motor).toBe("off");
    fireEvent.click(platter);
    expect(platter.dataset.motor).toBe("on");
    fireEvent.click(platter);
    expect(platter.dataset.motor).toBe("off");
  });

  it("keeps the record still for people who prefer reduced motion", () => {
    const mm = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} })) as never;
    try {
      renderLanding();
      const platter = document.querySelector(".hero .platter") as HTMLElement;
      fireEvent.pointerEnter(platter, { pointerType: "mouse" });
      expect(platter.dataset.motor).toBe("off");
    } finally { window.matchMedia = mm; }
  });
});
