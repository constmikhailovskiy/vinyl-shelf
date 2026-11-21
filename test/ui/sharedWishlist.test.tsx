// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { clear, set as idbSet } from "idb-keyval";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Album, PublicShare } from "../../shared/types";
import { sha256Hex } from "../../shared/hash";

const net = vi.hoisted(() => ({ shares: new Map<string, unknown>() }));
vi.mock("../../src/lib/shares", async (orig) => {
  const real = await orig<typeof import("../../src/lib/shares")>();
  return { ...real, fetchShare: async (id: string) => (net.shares.get(id) ?? null) as PublicShare | null };
});
vi.mock("../../src/lib/api", () => ({
  fetchDetails: async () => ({ status: "empty" }), fetchFacts: async () => ({ status: "empty" }),
  fetchRecs: async () => ({ status: "empty" }), fetchCover: async () => null, searchAlbums: async () => [],
}));

import { AppRoutes } from "../../src/App";
import { loadMyClaims } from "../../src/lib/claims";
import { saveMyShare } from "../../src/lib/sharedStore";

const dz = (n: number, title: string): Album => ({
  id: `deezer:${n}`, artist: "Cocteau Twins", title, year: 1990, labels: [], catalogNos: [], format: "Album", discs: 1, dateAdded: null, deezerAlbumId: n,
});
const shelfRec = { ...dz(1, "Heaven Or Las Vegas"), id: "discogs:1" };
const w1 = dz(101, "Treasure");
const w2 = dz(102, "Victorialand");
const share = (wishlist: Album[]): PublicShare =>
  ({ name: "Olena", albums: [shelfRec], wishlist, createdAt: "2026-11-01T00:00:00Z", updatedAt: "2026-11-20T00:00:00Z" });

// A small claims server: id → { albumId → key }.
let server: Map<string, Map<string, string>>;
let claimsGets = 0;
let failGet = false;
async function fp(key: string) { return (await sha256Hex(key)).slice(0, 8); }
function installServer() {
  server = new Map();
  claimsGets = 0;
  failGet = false;
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const m = /\/api\/shares\/(\w+)\/claims(?:\/([\w-]+))?$/.exec(url);
    if (!m) return new Response("{}", { status: 404 });
    const [, id, path] = m;
    const claims = server.get(id!) ?? new Map<string, string>();
    server.set(id!, claims);
    const albumId = path?.replace("-", ":");
    const method = init?.method ?? "GET";
    if (method === "GET") {
      claimsGets++;
      if (failGet) return new Response("{}", { status: 500 });
      const claimed: Record<string, string> = {};
      for (const [k, v] of claims) claimed[k] = await fp(v);
      return new Response(JSON.stringify({ claimed }));
    }
    if (method === "POST") {
      if (claims.has(albumId!)) return new Response("{}", { status: 409 });
      const key = `key-${albumId}-${Math.random()}`;
      claims.set(albumId!, key);
      return new Response(JSON.stringify({ claimKey: key }), { status: 201 });
    }
    claims.delete(albumId!);
    return new Response(null, { status: 204 });
  }));
}

let n = 0;
const freshId = () => `Wish${String(++n).padStart(6, "0")}`;
const open = (id: string) => render(<MemoryRouter initialEntries={[`/s/${id}`]}><AppRoutes /></MemoryRouter>);
async function openWishlistTab(id: string) {
  open(id);
  await userEvent.click(await screen.findByRole("button", { name: /^Wishlist/ }));
}
const card = (title: string) => screen.getAllByText(title)[0]!.closest("li")!;

beforeEach(async () => { await clear(); localStorage.clear(); sessionStorage.clear(); installServer(); });
afterEach(() => vi.unstubAllGlobals());

describe("shared wishlist", () => {
  it("shows a Wishlist tab with its count only when the share has wishes", async () => {
    const a = freshId();
    net.shares.set(a, share([w1, w2]));
    open(a);
    expect(await screen.findByRole("button", { name: "Wishlist (2)" })).toBeInTheDocument();
  });

  it("a share without a wishlist shows no Wishlist tab", async () => {
    const a = freshId();
    net.shares.set(a, share([]));
    open(a);
    await screen.findByTestId("shared-bar");
    expect(screen.queryByRole("button", { name: /^Wishlist/ })).toBeNull();
  });

  it("fetches no claims until Planning a present? Show what's taken is tapped", async () => {
    const a = freshId();
    net.shares.set(a, share([w1, w2]));
    server.set(a, new Map([["deezer:101", "someone-else"]]));
    await openWishlistTab(a);
    expect(within(card("Treasure")).getByRole("button", { name: "I'll bring this" })).toBeInTheDocument();
    expect(claimsGets).toBe(0);
    await userEvent.click(screen.getByRole("button", { name: "Planning a present? Show what's taken" }));
    expect(await within(card("Treasure")).findByText("Someone's bringing this")).toBeInTheDocument();
    expect(claimsGets).toBe(1);
  });

  it("after revealing: You're bringing this · Undo for our own claim", async () => {
    const a = freshId();
    net.shares.set(a, share([w1, w2]));
    await openWishlistTab(a);
    await userEvent.click(screen.getByRole("button", { name: "Planning a present? Show what's taken" }));
    await userEvent.click(await within(card("Victorialand")).findByRole("button", { name: "I'll bring this" }));
    expect(await within(card("Victorialand")).findByText("You're bringing this")).toBeInTheDocument();
    await userEvent.click(within(card("Victorialand")).getByRole("button", { name: "Undo" }));
    expect(await within(card("Victorialand")).findByRole("button", { name: "I'll bring this" })).toBeInTheDocument();
    expect(await loadMyClaims(a)).toEqual([]);
  });

  it("before revealing, a 409 says Someone's already bringing this — pick another?", async () => {
    const a = freshId();
    net.shares.set(a, share([w1, w2]));
    server.set(a, new Map([["deezer:101", "someone-else"]]));
    await openWishlistTab(a);
    await userEvent.click(within(card("Treasure")).getByRole("button", { name: "I'll bring this" }));
    expect(await screen.findByText("Someone's already bringing this — pick another?")).toBeInTheDocument();
  });

  it("remembers the reveal for this link within the session", async () => {
    const a = freshId();
    net.shares.set(a, share([w1]));
    await openWishlistTab(a);
    await userEvent.click(screen.getByRole("button", { name: "Planning a present? Show what's taken" }));
    expect(sessionStorage.getItem(`vs:claims:${a}`)).toBe("1");
  });

  it("Couldn't load what's taken right now when the claims request fails; claiming still works", async () => {
    const a = freshId();
    net.shares.set(a, share([w1]));
    failGet = true;
    await openWishlistTab(a);
    await userEvent.click(screen.getByRole("button", { name: "Planning a present? Show what's taken" }));
    expect(await screen.findByText("Couldn't load what's taken right now")).toBeInTheDocument();
    await userEvent.click(within(card("Treasure")).getByRole("button", { name: "I'll bring this" }));
    expect(await within(card("Treasure")).findByText("You're bringing this")).toBeInTheDocument();
  });

  it("a claim whose record left the wishlist disappears and is dropped from myClaims", async () => {
    const a = freshId();
    net.shares.set(a, share([w1, w2]));
    await openWishlistTab(a);
    await userEvent.click(screen.getByRole("button", { name: "Planning a present? Show what's taken" }));
    await userEvent.click(await within(card("Treasure")).findByRole("button", { name: "I'll bring this" }));
    await within(card("Treasure")).findByText("You're bringing this");
    // The owner pressed Got it and updated: the record is gone and the server pruned the claim.
    server.get(a)!.delete("deezer:101");
    net.shares.set(a, share([w2]));
    const b = freshId();
    net.shares.set(b, share([w2])); // a fresh page session sees the update
    expect(await loadMyClaims(a)).toHaveLength(1);
    // Minutes later (a claim seconds old is trusted over the server's list, which may still be catching up).
    const [mine] = await loadMyClaims(a);
    await idbSet("myClaims", [{ ...mine!, at: new Date(Date.now() - 5 * 60 * 1000).toISOString() }]);
    document.body.innerHTML = "";
    sessionStorage.setItem(`vs:claims:${a}`, "1");
    render(<MemoryRouter initialEntries={[`/s/${a}`]}><AppRoutes /></MemoryRouter>);
    await userEvent.click(await screen.findByRole("button", { name: /^Wishlist/ }));
    await new Promise((r) => setTimeout(r, 50));
    expect(await loadMyClaims(a)).toEqual([]);
  });

  it("an unrevealed visit forgets a local claim whose record left the wishlist, without asking the server", async () => {
    const a = freshId();
    net.shares.set(a, share([w2]));
    await idbSet("myClaims", [{ shareId: a, albumId: "deezer:101", claimKey: "k", at: new Date().toISOString() }]);
    await openWishlistTab(a);
    await screen.findAllByText("Victorialand");
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText("You're bringing this")).toBeNull();
    expect(await loadMyClaims(a)).toEqual([]);
    expect(claimsGets).toBe(0);
  });

  it("the owner's own link never asks for claims, even with the reveal flag set in this session", async () => {
    const a = freshId();
    net.shares.set(a, share([w1]));
    sessionStorage.setItem(`vs:claims:${a}`, "1");
    await saveMyShare({ id: a, ownerKey: "k", name: "Olena", createdAt: "2026-11-01T00:00:00Z", updatedAt: "2026-11-20T00:00:00Z" });
    await openWishlistTab(a);
    await screen.findAllByText("Treasure");
    await new Promise((r) => setTimeout(r, 50));
    expect(claimsGets).toBe(0);
  });

  it("the owner's own link: no reveal line, no claim buttons, no claims request", async () => {
    const a = freshId();
    net.shares.set(a, share([w1, w2]));
    await saveMyShare({ id: a, ownerKey: "k", name: "Olena", createdAt: "2026-11-01T00:00:00Z", updatedAt: "2026-11-20T00:00:00Z" });
    await openWishlistTab(a);
    await screen.findAllByText("Treasure");
    expect(screen.queryByRole("button", { name: "Planning a present? Show what's taken" })).toBeNull();
    expect(screen.queryByRole("button", { name: "I'll bring this" })).toBeNull();
    expect(claimsGets).toBe(0);
  });
});
