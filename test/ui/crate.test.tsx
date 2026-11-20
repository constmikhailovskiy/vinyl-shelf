// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useParams } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { CrateView } from "../../src/components/CrateView";
import { crateOrder } from "../../src/lib/crate";
import { parseDiscogsCsv } from "../../src/lib/csv";
import { groupAlbums } from "../../src/lib/group";
import type { Album, CoverInfo } from "../../shared/types";

const parsed = parseDiscogsCsv(readFileSync("test/fixtures/collection.csv", "utf8"));
const albums = "albums" in parsed ? parsed.albums : [];
const order = crateOrder(groupAlbums(albums, "label"));
const allCovers: Record<string, CoverInfo> = Object.fromEntries(
  albums.map((a) => [a.id, { url: `https://covers.test/${a.id}.jpg`, color: "#444444", ink: "#F4F3EF", resolvedAt: "2026-11-20T00:00:00Z" } satisfies CoverInfo]),
);

function RecordStub() {
  const { id } = useParams();
  return <p>record {id}</p>;
}

function renderCrate(opts: { albums?: Album[]; covers?: Record<string, CoverInfo> } = {}) {
  const groups = groupAlbums(opts.albums ?? albums, "label");
  render(
    <MemoryRouter initialEntries={["/shelf"]}>
      <Routes>
        <Route path="/shelf" element={<CrateView groups={groups} covers={opts.covers ?? allCovers} />} />
        <Route path="/r/:id" element={<RecordStub />} />
      </Routes>
    </MemoryRouter>,
  );
}

const stack = () => screen.getByRole("group", { name: "Crate" });
function swipe(from: number, to: number, dx = 0) {
  fireEvent.pointerDown(stack(), { clientX: 100, clientY: from, isPrimary: true, button: 0, pointerId: 1 });
  fireEvent.pointerUp(stack(), { clientX: 100 + dx, clientY: to, isPrimary: true, button: 0, pointerId: 1 });
  // A real browser follows pointerup with a click on the same element.
  fireEvent.click(stack());
}

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });

describe("CrateView", () => {
  it("shows the first record of the first group, with the group and a counter", () => {
    renderCrate();
    expect(screen.getByTestId("crate-group")).toHaveTextContent("4AD");
    expect(screen.getByText("1 / 150")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(order[0]!.album.title);
  });

  it("flips forward with a swipe up and back with a swipe down, and remembers the place", () => {
    renderCrate();
    swipe(300, 200);
    expect(screen.getByText("2 / 150")).toBeInTheDocument();
    expect(sessionStorage.getItem("vs:crate")).toBe(order[1]!.album.id);
    swipe(200, 300);
    expect(screen.getByText("1 / 150")).toBeInTheDocument();
  });

  it("steps with the buttons and the arrow keys", async () => {
    renderCrate();
    await userEvent.click(screen.getByRole("button", { name: "Next record" }));
    expect(screen.getByText("2 / 150")).toBeInTheDocument();
    stack().focus();
    await userEvent.keyboard("{ArrowUp}");
    expect(screen.getByText("3 / 150")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Previous record" }));
    expect(screen.getByText("2 / 150")).toBeInTheDocument();
  });

  it("does not open the record on pointerup alone, so the follow-up click cannot land on the record page", () => {
    renderCrate();
    fireEvent.pointerDown(stack(), { clientX: 100, clientY: 300, isPrimary: true, button: 0, pointerId: 1 });
    fireEvent.pointerUp(stack(), { clientX: 100, clientY: 300, isPrimary: true, button: 0, pointerId: 1 });
    expect(screen.getByText("1 / 150")).toBeInTheDocument();
    expect(screen.queryByText(/^record /)).toBeNull();
  });

  it("neither opens nor steps on a sideways flick", () => {
    renderCrate();
    swipe(300, 300, 80);
    expect(screen.getByText("1 / 150")).toBeInTheDocument();
    expect(screen.queryByText(/^record /)).toBeNull();
  });

  it("ignores a second finger's pointerup", () => {
    renderCrate();
    fireEvent.pointerDown(stack(), { clientX: 100, clientY: 300, isPrimary: true, button: 0, pointerId: 1 });
    fireEvent.pointerUp(stack(), { clientX: 100, clientY: 100, isPrimary: false, button: 0, pointerId: 2 });
    expect(screen.getByText("1 / 150")).toBeInTheDocument();
  });

  it("clears a stale shelf scroll position when it opens a record", () => {
    sessionStorage.setItem("vs:scroll", "3000");
    renderCrate();
    swipe(300, 290);
    expect(sessionStorage.getItem("vs:scroll")).toBe("0");
  });

  it("opens the front record on a tap", () => {
    renderCrate();
    swipe(300, 290);
    expect(screen.getByText(`record ${order[0]!.album.id.replace(":", "-")}`)).toBeInTheDocument();
  });

  it("opens the front record with Enter", async () => {
    renderCrate();
    stack().focus();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByText(`record ${order[0]!.album.id.replace(":", "-")}`)).toBeInTheDocument();
  });

  it("comes back to the remembered record", () => {
    sessionStorage.setItem("vs:crate", order[9]!.album.id);
    renderCrate();
    expect(screen.getByText("10 / 150")).toBeInTheDocument();
  });

  it("keeps at most five covers in the page", () => {
    renderCrate();
    swipe(300, 200);
    swipe(300, 200);
    expect(screen.getByTestId("crate-view").querySelectorAll("[data-slot]")).toHaveLength(5);
  });

  it("draws a colour tile for a record without a cover", () => {
    renderCrate({ covers: {} });
    expect(screen.getByTestId("crate-view").querySelector("img")).toBeNull();
    expect(screen.getByTestId("crate-view").querySelectorAll("[data-slot]").length).toBeGreaterThan(0);
  });

  it("disables both steps when the shelf has one record", () => {
    renderCrate({ albums: [order[0]!.album] });
    expect(screen.getByRole("button", { name: "Next record" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Previous record" })).toBeDisabled();
    swipe(300, 200);
    expect(screen.getByText("1 / 1")).toBeInTheDocument();
  });

  it("clamps when search shrinks the list under the current record", () => {
    sessionStorage.setItem("vs:crate", order[140]!.album.id);
    renderCrate({ albums: order.slice(0, 5).map((x) => x.album) });
    expect(screen.getByText("1 / 5")).toBeInTheDocument();
  });
});
