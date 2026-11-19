// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Album, Details, FactsData, Rec, Section } from "../../shared/types";

const api = vi.hoisted(() => ({
  details: { status: "ok", data: { genres: ["Rock"], styles: ["Dream Pop", "Ethereal"], released: "1990-09-17" } } as Section<Details>,
  facts: { status: "empty" } as Section<FactsData>,
  recs: { status: "empty" } as Section<{ recs: Rec[] }>,
  detailsCalls: 0,
}));
vi.mock("../../src/lib/api", () => ({
  fetchDetails: async () => { api.detailsCalls++; return api.details; },
  fetchFacts: async () => api.facts,
  fetchRecs: async () => api.recs,
  fetchItunesArtwork: async () => null,
}));

import { RecordView } from "../../src/components/RecordView";

const heaven: Album = {
  id: "discogs:138667", artist: "Cocteau Twins", title: "Heaven Or Las Vegas", year: 1990, labels: ["4AD", "Rough Trade"],
  catalogNos: ["RTD 120.1187.1"], format: "LP, Album, Pau", discs: 1, dateAdded: "2024-10-15T10:15:40", discogsReleaseId: 138667,
};
const paleSaints: Album = { ...heaven, id: "discogs:9", artist: "Pale Saints", title: "The Comforts of Madness", discogsReleaseId: 9 };
const rec = (artist: string, title: string): Rec => ({ artist, title, why: `why ${title}` });

function renderRecord(album: Album, shelf: Album[] = [album], onRemove = vi.fn(async () => {})) {
  render(
    <MemoryRouter initialEntries={["/r/x"]}>
      <Routes>
        <Route path="/r/x" element={<RecordView album={album} cover={undefined} shelf={shelf} onRemove={onRemove} />} />
        <Route path="/shelf" element={<p>shelf page</p>} />
      </Routes>
    </MemoryRouter>,
  );
  return onRemove;
}

beforeEach(() => {
  api.facts = { status: "empty" };
  api.recs = { status: "empty" };
  api.detailsCalls = 0;
});

describe("RecordView", () => {
  it("shows details from Discogs", async () => {
    renderRecord(heaven);
    expect(screen.getByRole("heading", { name: "Heaven Or Las Vegas" })).toBeInTheDocument();
    expect(await screen.findByText("Dream Pop, Ethereal")).toBeInTheDocument();
    expect(screen.getByText("17 Sep 1990")).toBeInTheDocument();
    expect(screen.getByText("RTD 120.1187.1")).toBeInTheDocument();
  });

  it("lists fun facts with their source", async () => {
    api.facts = { status: "ok", data: {
      facts: [{ text: "One.", quote: "q" }, { text: "Two.", quote: "q" }, { text: "Three.", quote: "q" }],
      source: { title: "Heaven or Las Vegas", url: "https://en.wikipedia.org/wiki/Heaven_or_Las_Vegas" },
    } };
    renderRecord(heaven);
    expect(await screen.findByText("Three.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Fun facts" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Source: Wikipedia/ })).toHaveAttribute("href", "https://en.wikipedia.org/wiki/Heaven_or_Las_Vegas");
  });

  it("says the facts are resting when the cap is reached, and still shows details", async () => {
    api.facts = { status: "capped" };
    renderRecord(heaven);
    expect(await screen.findByText("Fun facts are resting until tomorrow.")).toBeInTheDocument();
    expect(await screen.findByText("Dream Pop, Ethereal")).toBeInTheDocument();
  });

  it("hides the facts section when there are none", async () => {
    renderRecord(heaven);
    await screen.findByText("Dream Pop, Ethereal");
    expect(screen.queryByRole("heading", { name: "Fun facts" })).not.toBeInTheDocument();
  });

  it("recommends only albums that are not on the shelf", async () => {
    api.recs = { status: "ok", data: { recs: [rec("Lush", "Spooky"), rec("Pale Saints", "The Comforts of Madness"), rec("His Name Is Alive", "Livonia")] } };
    renderRecord(heaven, [heaven, paleSaints]);
    expect(await screen.findByText("Spooky")).toBeInTheDocument();
    expect(screen.getByText("Livonia")).toBeInTheDocument();
    expect(screen.queryByText("The Comforts of Madness")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Not on your shelf yet" })).toBeInTheDocument();
  });

  it("removes the record and returns to the shelf", async () => {
    const onRemove = renderRecord(heaven);
    await userEvent.click(screen.getByRole("button", { name: "Remove from shelf" }));
    expect(onRemove).toHaveBeenCalledWith("discogs:138667");
    expect(await screen.findByText("shelf page")).toBeInTheDocument();
  });

  it("opens at the top of the page", async () => {
    const scrollTo = vi.fn();
    window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
    renderRecord(heaven);
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
  });

  it("does not ask Discogs about albums added by search", async () => {
    renderRecord({ ...heaven, id: "mb-rg:abc", discogsReleaseId: undefined, mbReleaseGroupId: "abc", year: 1990 } as Album);
    expect(await screen.findByText("1990")).toBeInTheDocument();
    expect(api.detailsCalls).toBe(0);
  });
});
