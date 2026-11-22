// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { clear } from "idb-keyval";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Album } from "../../shared/types";

vi.mock("../../src/lib/api", () => ({
  fetchDetails: async () => ({ status: "empty" }), fetchFacts: async () => ({ status: "empty" }),
  fetchRecs: async () => ({ status: "empty" }), fetchCover: async () => null, searchAlbums: async () => [],
  fetchMeta: async () => ({ originalYear: null, label: null }),
}));

import { AppRoutes } from "../../src/App";
import { saveShelf } from "../../src/lib/store";
import { saveSync } from "../../src/lib/sync/state";
import { SyncStatusContext } from "../../src/lib/sync/useSync";

const al = (i: number): Album => ({ id: `discogs:${i}`, artist: `A${i}`, title: `T${i}`, year: 1990, labels: ["L"], catalogNos: [], format: "LP", discs: 1, dateAdded: null });
const open = (path: string, status = "idle") => render(
  <SyncStatusContext.Provider value={{ status: status as never, syncNow: async () => {} }}>
    <MemoryRouter initialEntries={[path]}><AppRoutes /></MemoryRouter>
  </SyncStatusContext.Provider>,
);
const link = () => saveSync({ key: "k".repeat(43), rev: 1, base: { shelf: [], wishlist: [] }, linkedAt: "x", lastSyncAt: "x", lastError: null });

beforeEach(async () => { await clear(); localStorage.clear(); });

describe("reaching Devices", () => {
  it("sits with the other page actions (Import, Share) on the Shelf and the Wishlist", async () => {
    await saveShelf([al(1)]);
    open("/shelf");
    const share = await screen.findByRole("button", { name: "Share your shelf" });
    const devices = within(share.closest(".page-actions") as HTMLElement).getByRole("link", { name: "Link a device" });
    expect(devices).toHaveAttribute("href", "/devices");
  });

  it("is on the Wishlist's page actions too", async () => {
    await saveShelf([al(1)]);
    open("/wishlist");
    const actions = (await screen.findByRole("heading", { level: 1, name: "Wishlist" })).closest(".toolbar")!.querySelector(".page-actions") as HTMLElement;
    expect(await within(actions).findByRole("link", { name: "Link a device" })).toHaveAttribute("href", "/devices");
  });

  it("once linked, says so with a dot: synced, or paused", async () => {
    await saveShelf([al(1)]);
    await link();
    open("/shelf", "synced");
    const devices = await screen.findByRole("link", { name: "Devices: linked, in sync" });
    expect(devices).toHaveAttribute("data-sync", "ok");
  });

  it("shows paused when sync can't reach the server", async () => {
    await saveShelf([al(1)]);
    await link();
    open("/shelf", "offline");
    expect(await screen.findByRole("link", { name: "Devices: linked, sync paused" })).toHaveAttribute("data-sync", "paused");
  });
});

describe("the one-time nudge", () => {
  it("appears once the shelf has 10 records on an unlinked device, and Dismiss makes it go for good", async () => {
    await saveShelf(Array.from({ length: 10 }, (_, i) => al(i)));
    const first = open("/shelf");
    const nudge = await screen.findByText(/Use Reshelved on your phone too\?/);
    expect(within(nudge.closest("p") as HTMLElement).getByRole("link", { name: "Link a device" })).toHaveAttribute("href", "/devices");
    await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByText(/Use Reshelved on your phone too\?/)).toBeNull();
    first.unmount();
    open("/shelf");
    await screen.findByRole("heading", { level: 1, name: "Shelf" });
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByText(/Use Reshelved on your phone too\?/)).toBeNull();
  });

  it("stays away with fewer than 10 records, or once the device is linked", async () => {
    await saveShelf(Array.from({ length: 9 }, (_, i) => al(i)));
    const r = open("/shelf");
    await screen.findByRole("heading", { level: 1, name: "Shelf" });
    await new Promise((x) => setTimeout(x, 30));
    expect(screen.queryByText(/Use Reshelved on your phone too\?/)).toBeNull();
    r.unmount();
    await saveShelf(Array.from({ length: 12 }, (_, i) => al(i)));
    await link();
    open("/shelf");
    await waitFor(() => expect(screen.getByRole("link", { name: /Devices: linked/ })).toBeInTheDocument());
    expect(screen.queryByText(/Use Reshelved on your phone too\?/)).toBeNull();
  });
});
