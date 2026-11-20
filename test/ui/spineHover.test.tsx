// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { coverOpensLeft, SpinesView } from "../../src/components/SpinesView";
import type { Album } from "../../shared/types";

const album: Album = {
  id: "discogs:1", artist: "Cocteau Twins", title: "Heaven Or Las Vegas", year: 1990, labels: ["4AD"],
  catalogNos: [], format: "LP", discs: 1, dateAdded: null,
};

describe("spine cover on hover", () => {
  it("opens to the left only when a 300 px cover would run past the right edge", () => {
    expect(coverOpensLeft(100, 1280)).toBe(false);
    expect(coverOpensLeft(960, 1280)).toBe(false);   // 960 + 300 = 1260, inside a 16 px gutter
    expect(coverOpensLeft(970, 1280)).toBe(true);
    expect(coverOpensLeft(1250, 1280)).toBe(true);
  });

  it("marks a spine near the right edge to open its cover leftwards, measured on hover", () => {
    render(<MemoryRouter><SpinesView groups={[{ name: "4AD", items: [album] }]} sort="label" covers={{}} /></MemoryRouter>);
    const spine = screen.getByRole("link", { name: /Cocteau Twins/ });
    spine.getBoundingClientRect = () => ({ left: 1200, right: 1224, top: 0, bottom: 300, width: 24, height: 300, x: 1200, y: 0, toJSON: () => ({}) });
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1280 });
    fireEvent.mouseEnter(spine);
    expect(spine).toHaveAttribute("data-open", "left");
    spine.getBoundingClientRect = () => ({ left: 100, right: 124, top: 0, bottom: 300, width: 24, height: 300, x: 100, y: 0, toJSON: () => ({}) });
    fireEvent.mouseEnter(spine);
    expect(spine).toHaveAttribute("data-open", "right");
  });

  it("measures on keyboard focus too", () => {
    render(<MemoryRouter><SpinesView groups={[{ name: "4AD", items: [album] }]} sort="label" covers={{}} /></MemoryRouter>);
    const spine = screen.getByRole("link", { name: /Cocteau Twins/ });
    spine.getBoundingClientRect = () => ({ left: 1250, right: 1274, top: 0, bottom: 300, width: 24, height: 300, x: 1250, y: 0, toJSON: () => ({}) });
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1280 });
    fireEvent.focus(spine);
    expect(spine).toHaveAttribute("data-open", "left");
  });
});
