// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Album, CoverInfo, Details, FactsData, Rec, Section } from "../../shared/types";
import { setPhone } from "../phone";

const api = vi.hoisted(() => ({
  details: { status: "ok", data: { genres: ["Rock"], styles: ["Dream Pop", "Ethereal"], released: "1990-09-17" } } as Section<Details>,
  facts: { status: "empty" } as Section<FactsData>,
  recs: { status: "empty" } as Section<{ recs: Rec[] }>,
  detailsCalls: 0,
  factsCalls: 0,
  recsCalls: 0,
  search: [] as Album[],
  hold: null as Promise<void> | null,
}));
vi.mock("../../src/lib/api", () => ({
  fetchDetails: async () => { api.detailsCalls++; return api.details; },
  fetchFacts: async () => { api.factsCalls++; if (api.hold) await api.hold; return api.facts; },
  fetchRecs: async () => { api.recsCalls++; if (api.hold) await api.hold; return api.recs; },
  fetchCover: async () => null,
  searchAlbums: async () => api.search,
}));

import { RecordView } from "../../src/components/RecordView";
import type { Place } from "../../src/lib/place";

const heaven: Album = {
  id: "discogs:138667", artist: "Cocteau Twins", title: "Heaven Or Las Vegas", year: 1990, labels: ["4AD", "Rough Trade"],
  catalogNos: ["RTD 120.1187.1"], format: "LP, Album, Pau", discs: 1, dateAdded: "2024-10-15T10:15:40", discogsReleaseId: 138667,
};
const paleSaints: Album = { ...heaven, id: "discogs:9", artist: "Pale Saints", title: "The Comforts of Madness", discogsReleaseId: 9 };
const rec = (artist: string, title: string): Rec => ({ artist, title, why: `why ${title}` });

function Probe() {
  const loc = useLocation();
  const st = (loc.state ?? {}) as { album?: Album; from?: string };
  return <p data-testid="probe">{`${loc.pathname} · ${st.album?.title ?? ""} · ${st.from ?? ""}`}</p>;
}

function renderWithProbe(wish?: { has(r: { artist: string; title: string }): boolean; addRec(r: Rec): Promise<"added" | "nomatch"> }) {
  render(
    <MemoryRouter initialEntries={["/r/x"]}>
      <Routes>
        <Route path="/r/x" element={<RecordView album={heaven} cover={undefined} shelf={[heaven]} wish={wish} />} />
        <Route path="/r/:other" element={<Probe />} />
      </Routes>
    </MemoryRouter>,
  );
}

function renderRecord(album: Album, shelf: Album[] = [album], onRemove = vi.fn(async () => {}), cover?: CoverInfo) {
  render(
    <MemoryRouter initialEntries={["/r/x"]}>
      <Routes>
        <Route path="/r/x" element={<RecordView album={album} cover={cover} shelf={shelf} onRemove={onRemove} />} />
        <Route path="/shelf" element={<p>shelf page</p>} />
      </Routes>
    </MemoryRouter>,
  );
  return onRemove;
}

beforeEach(() => {
  api.details = { status: "ok", data: { genres: ["Rock"], styles: ["Dream Pop", "Ethereal"], released: "1990-09-17" } };
  api.facts = { status: "empty" };
  api.recs = { status: "empty" };
  api.detailsCalls = 0;
  api.factsCalls = 0;
  api.recsCalls = 0;
  api.search = [];
  api.hold = null;
});

describe("RecordView places (shelf, wishlist, neither)", () => {
  const souvlaki: Album = { ...heaven, id: "deezer:224401", artist: "Slowdive", title: "Souvlaki", discogsReleaseId: undefined } as Album;
  const handlers = () => ({
    onAddShelf: vi.fn(async () => {}), onAddWish: vi.fn(async () => {}),
    onTake: vi.fn(async () => {}), onRemoveWish: vi.fn(async () => {}),
  });
  function renderPlace(place: Place, h = handlers(), album = souvlaki) {
    const ui = (p: Place) => (
      <MemoryRouter initialEntries={["/r/x"]}>
        <Routes>
          <Route path="/r/x" element={<RecordView album={album} cover={undefined} shelf={[]} place={p} backTo="/wishlist" {...h} />} />
          <Route path="/wishlist" element={<p>wishlist page</p>} />
        </Routes>
      </MemoryRouter>
    );
    const r = render(ui(place));
    return { ...h, rerenderAt: (p: Place) => r.rerender(ui(p)) };
  }
  const tick = () => new Promise((r) => setTimeout(r, 20));

  it("in neither list: Add to shelf and Add to wishlist, and never asks for fun facts or suggestions", async () => {
    const h = renderPlace("none");
    await tick();
    expect(screen.getByRole("button", { name: "Add to shelf" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add to wishlist" })).toBeInTheDocument();
    expect(screen.getByText("Add it to your shelf or wishlist to see fun facts and suggestions.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove from shelf" })).toBeNull();
    expect(api.factsCalls).toBe(0);
    expect(api.recsCalls).toBe(0);
    await userEvent.click(screen.getByRole("button", { name: "Add to wishlist" }));
    expect(h.onAddWish).toHaveBeenCalledTimes(1);
  });

  it("on the wishlist: Got it and Remove from wishlist, with fun facts but no suggestions", async () => {
    api.recs = { status: "ok", data: { recs: [rec("Lush", "Spooky")] } };
    const h = renderPlace("wishlist");
    expect(screen.getByRole("button", { name: "Got it" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add to shelf" })).toBeNull();
    await tick();
    expect(api.factsCalls).toBe(1);
    expect(api.recsCalls).toBe(0);
    expect(screen.queryByRole("heading", { name: "Not on your shelf yet" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(h.onTake).toHaveBeenCalledTimes(1);
  });

  it("asks for fun facts once, when the album lands in a list", async () => {
    const { rerenderAt } = renderPlace("none");
    await tick();
    expect(api.factsCalls).toBe(0);
    rerenderAt("shelf");
    await tick();
    expect(api.factsCalls).toBe(1);
    expect(api.recsCalls).toBe(1);
  });

  it("going from one record to another drops the first one's details and facts", async () => {
    api.facts = { status: "ok", data: { facts: [{ text: "About Heaven.", quote: "q" }], source: { title: "t", url: "https://x" } } };
    const ui = (a: Album, p: Place) => (
      <MemoryRouter initialEntries={["/r/x"]}>
        <Routes><Route path="/r/x" element={<RecordView album={a} cover={undefined} shelf={[]} place={p} />} /></Routes>
      </MemoryRouter>
    );
    const r = render(ui(heaven, "shelf"));
    expect(await screen.findByText("Dream Pop, Ethereal")).toBeInTheDocument();
    expect(await screen.findByText("About Heaven.")).toBeInTheDocument();
    r.rerender(ui(souvlaki, "none"));
    await tick();
    expect(screen.queryByText("Dream Pop, Ethereal")).toBeNull();
    expect(screen.queryByText("17 Sep 1990")).toBeNull();
    expect(screen.queryByText("About Heaven.")).toBeNull();
  });

  it("Remove from wishlist goes back", async () => {
    const h = renderPlace("wishlist");
    await userEvent.click(screen.getByRole("button", { name: "Remove from wishlist" }));
    expect(h.onRemoveWish).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("wishlist page")).toBeInTheDocument();
  });
});

describe("RecordView", () => {
  it("shows details from Discogs", async () => {
    renderRecord(heaven);
    expect(screen.getByRole("heading", { name: "Heaven Or Las Vegas" })).toBeInTheDocument();
    expect(await screen.findByText("Dream Pop, Ethereal")).toBeInTheDocument();
    expect(screen.getByText("17 Sep 1990")).toBeInTheDocument();
    expect(screen.getByText("RTD 120.1187.1")).toBeInTheDocument();
  });

  it("shows the original release year, and this pressing's date when it is a reissue", async () => {
    // A 2014 repress of a 1990 album: Discogs dates the pressing, MusicBrainz the album.
    api.details = { status: "ok", data: { genres: ["Rock"], styles: ["Dream Pop"], released: "2014-04-14" } };
    renderRecord({ ...heaven, year: 2014, originalYear: 1990 });
    expect(await screen.findByText("Dream Pop")).toBeInTheDocument();
    expect(screen.getByText("Released").nextElementSibling).toHaveTextContent(/^1990$/);
    expect(screen.getByText("Pressing").nextElementSibling).toHaveTextContent("14 Apr 2014");
  });

  it("shows no Pressing row when the pressing is from the album's own year", async () => {
    renderRecord({ ...heaven, originalYear: 1990 });
    expect(await screen.findByText("Dream Pop, Ethereal")).toBeInTheDocument();
    expect(screen.getByText("Released").nextElementSibling).toHaveTextContent("17 Sep 1990");
    expect(screen.queryByText("Pressing")).toBeNull();
  });

  it("turns a souvlaki on a spit instead of the record while Souvlaki's page loads (an easter egg)", async () => {
    let release!: () => void;
    api.hold = new Promise<void>((r) => { release = r; });
    renderRecord({ ...heaven, id: "discogs:5", artist: "Slowdive", title: "Souvlaki (Remastered)", discogsReleaseId: 5 });
    const loaders = screen.getAllByRole("status");
    expect(loaders.length).toBeGreaterThan(0);
    for (const l of loaders) expect(l.querySelector("[data-egg='souvlaki']")).not.toBeNull();
    release();
  });

  it("on any Molly Nilsson record, a moon cycles its phases instead (Hey Moon)", () => {
    api.hold = new Promise<void>(() => {});
    renderRecord({ ...heaven, id: "discogs:6", artist: "Molly Nilsson", title: "Zenith", discogsReleaseId: 6 });
    const loaders = screen.getAllByRole("status");
    for (const l of loaders) expect(l.querySelector("[data-egg='moon']")).not.toBeNull();
  });

  it("keeps the spinning record for every other album", () => {
    api.hold = new Promise<void>(() => {});
    renderRecord(heaven);
    for (const l of screen.getAllByRole("status")) expect(l.querySelector("[data-egg]")).toBeNull();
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

  it("spins a scratched vinyl while fun facts and recommendations load, then shows them", async () => {
    let release!: () => void;
    api.hold = new Promise((r) => { release = r; });
    api.facts = { status: "ok", data: { facts: [{ text: "One.", quote: "q" }], source: { title: "T", url: "https://x" } } };
    api.recs = { status: "ok", data: { recs: [rec("Lush", "Spooky")] } };
    renderRecord(heaven);
    const loaders = screen.getAllByRole("status");
    expect(loaders.map((l) => l.textContent)).toEqual(["Finding fun facts…", "Digging for records you don't own yet…"]);
    expect(loaders[0]!.querySelector(".spin-disc")).not.toBeNull();
    release();
    expect(await screen.findByText("One.")).toBeInTheDocument();
    expect(screen.queryAllByRole("status")).toHaveLength(0);
  });

  it("offers five places to listen, upgrading Apple Music and Deezer to the album's own pages", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      apple: "https://music.apple.com/us/album/heaven-or-las-vegas-remastered/258198881", deezer: null,
    }))));
    renderRecord(heaven);
    const row = screen.getByRole("navigation", { name: "Listen on" });
    const links = within(row).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual(["Apple Music", "Spotify", "YouTube Music", "Deezer", "Bandcamp"]);
    for (const l of links) {
      expect(l).toHaveAttribute("target", "_blank");
      expect(l.getAttribute("rel")).toContain("noopener");
    }
    await waitFor(() => expect(within(row).getByRole("link", { name: "Apple Music" }))
      .toHaveAttribute("href", "https://music.apple.com/us/album/heaven-or-las-vegas-remastered/258198881"));
    expect(within(row).getByRole("link", { name: "Spotify" }).getAttribute("href")).toContain("open.spotify.com/search/");
    vi.unstubAllGlobals();
  });

  it("＋ Wish adds a suggestion on tap and shows Wished ✓", async () => {
    api.recs = { status: "ok", data: { recs: [rec("Lush", "Spooky")] } };
    const wished = new Set<string>();
    const wish = { has: (r: { title: string }) => wished.has(r.title), addRec: vi.fn(async (r: Rec) => { wished.add(r.title); return "added" as const; }) };
    render(
      <MemoryRouter initialEntries={["/r/x"]}>
        <Routes><Route path="/r/x" element={<RecordView album={heaven} cover={undefined} shelf={[heaven]} wish={wish} />} /></Routes>
      </MemoryRouter>,
    );
    await userEvent.click(await screen.findByRole("button", { name: "Wish for Spooky by Lush" }));
    expect(wish.addRec).toHaveBeenCalledWith(expect.objectContaining({ title: "Spooky" }));
    expect(await screen.findByText("Wished ✓")).toBeInTheDocument();
  });

  it("＋ Wish with no Deezer match says so and keeps the button", async () => {
    api.recs = { status: "ok", data: { recs: [rec("Lush", "Spooky")] } };
    const wish = { has: () => false, addRec: vi.fn(async () => "nomatch" as const) };
    render(
      <MemoryRouter initialEntries={["/r/x"]}>
        <Routes><Route path="/r/x" element={<RecordView album={heaven} cover={undefined} shelf={[heaven]} wish={wish} />} /></Routes>
      </MemoryRouter>,
    );
    await userEvent.click(await screen.findByRole("button", { name: "Wish for Spooky by Lush" }));
    expect(await screen.findByText("Couldn't find this one to wish for")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Wish for Spooky by Lush" })).toBeEnabled();
  });

  it("shows no ＋ Wish without a wish handler", async () => {
    api.recs = { status: "ok", data: { recs: [rec("Lush", "Spooky")] } };
    renderRecord(heaven);
    await screen.findByText("Spooky");
    expect(screen.queryByRole("button", { name: /Wish for/ })).toBeNull();
  });

  it("opens a suggestion's own page on tap, with the album and the way back", async () => {
    api.recs = { status: "ok", data: { recs: [rec("Lush", "Spooky")] } };
    api.search = [{ ...heaven, id: "deezer:3", artist: "Lush", title: "Spooky", discogsReleaseId: undefined, deezerAlbumId: 3 } as Album];
    renderWithProbe();
    await userEvent.click(await screen.findByRole("button", { name: "Open Spooky by Lush" }));
    expect(await screen.findByTestId("probe")).toHaveTextContent("/r/deezer-3 · Spooky · /r/x");
  });

  it("keeps the Wish button beside the open control, never inside it (screen readers reach both)", async () => {
    api.recs = { status: "ok", data: { recs: [rec("Lush", "Spooky")] } };
    const wish = { has: () => false, addRec: vi.fn(async () => "added" as const) };
    renderWithProbe(wish);
    const opener = await screen.findByRole("button", { name: "Open Spooky by Lush" });
    const wishBtn = screen.getByRole("button", { name: "Wish for Spooky by Lush" });
    expect(opener.contains(wishBtn)).toBe(false);
    expect(opener.querySelector("button, a, [role=link]")).toBeNull();
  });

  it("tapping ＋ Wish inside a suggestion wishes, without opening it", async () => {
    api.recs = { status: "ok", data: { recs: [rec("Lush", "Spooky")] } };
    const wish = { has: () => false, addRec: vi.fn(async () => "added" as const) };
    renderWithProbe(wish);
    await userEvent.click(await screen.findByRole("button", { name: "Wish for Spooky by Lush" }));
    expect(wish.addRec).toHaveBeenCalled();
    expect(screen.queryByTestId("probe")).toBeNull();
  });

  it("says so when a suggestion can't be found on Deezer, and stays", async () => {
    api.recs = { status: "ok", data: { recs: [rec("Lush", "Spooky")] } };
    renderWithProbe();
    await userEvent.click(await screen.findByRole("button", { name: "Open Spooky by Lush" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Couldn't find this one");
    expect(screen.queryByTestId("probe")).toBeNull();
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

describe("RecordView on a phone", () => {
  beforeEach(() => { localStorage.clear(); setPhone(true); });
  const cover: CoverInfo = { url: "https://covers.test/heaven.jpg", color: "#c8432b", ink: "#F4F3EF", resolvedAt: "2026-11-20T00:00:00Z" };

  it("opens with the sleeve and a vinyl labelled in the cover's colour", () => {
    renderRecord(heaven, [heaven], undefined, cover);
    const sleeve = screen.getByTestId("sleeve");
    expect(within(sleeve).getByRole("img", { name: "Heaven Or Las Vegas by Cocteau Twins" })).toBeInTheDocument();
    expect(sleeve.querySelector(".vinyl-label")).toHaveAttribute("fill", "#c8432b");
    expect(sleeve).toHaveTextContent("COCTEAU TWINS");
    expect(sleeve).toHaveTextContent("4AD · 1990");
  });

  it("puts the title right under the sleeve, before the details", () => {
    renderRecord(heaven, [heaven], undefined, cover);
    const title = screen.getByRole("heading", { name: "Heaven Or Las Vegas" });
    const details = screen.getByText("Cat. no.");
    expect(screen.getByTestId("sleeve").compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(title.compareDocumentPosition(details) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("colours the vinyl from the Discogs format, and keeps black when there is none", () => {
    renderRecord({ ...heaven, format: "LP, Album, Ltd, Whi" });
    expect(screen.getByTestId("sleeve").querySelector(".vinyl-disc")!.getAttribute("fill")).not.toBe("#0e0d0c");
    expect(screen.getByTestId("sleeve").querySelector(".vinyl")).toHaveAttribute("aria-label", "white vinyl");
  });

  it("draws classic black vinyl for a plain LP", () => {
    renderRecord({ ...heaven, format: "LP, Album" });
    expect(screen.getByTestId("sleeve").querySelector(".vinyl-disc")).toHaveAttribute("fill", "#0e0d0c");
  });

  it("uses a colour tile as the sleeve when there is no cover", () => {
    renderRecord(heaven);
    expect(within(screen.getByTestId("sleeve")).queryByRole("img")).toBeNull();
  });

  it("says ← Crate when the phone shelf is the crate", () => {
    renderRecord(heaven);
    expect(screen.getByRole("link", { name: "← Crate" })).toHaveAttribute("href", "/shelf");
  });

  it("says ← Back to shelf when the phone shelf is spines", () => {
    localStorage.setItem("vs:view:phone", "spines");
    renderRecord(heaven);
    expect(screen.getByRole("link", { name: "← Back to shelf" })).toBeInTheDocument();
  });
});

describe("RecordView on desktop", () => {
  it("has no sleeve", () => {
    renderRecord(heaven);
    expect(screen.queryByTestId("sleeve")).toBeNull();
    expect(screen.getByRole("link", { name: "← Back to shelf" })).toBeInTheDocument();
  });
});
