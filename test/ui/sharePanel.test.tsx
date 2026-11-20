// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { clear } from "idb-keyval";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Album } from "../../shared/types";

const sh = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  fetch: vi.fn(),
}));
vi.mock("../../src/lib/shares", async (orig) => {
  const real = await orig<typeof import("../../src/lib/shares")>();
  return { ...real, createShare: sh.create, updateShare: sh.update, deleteShare: sh.remove, fetchShare: sh.fetch };
});
vi.mock("../../src/lib/api", () => ({
  fetchDetails: async () => ({ status: "empty" }), fetchFacts: async () => ({ status: "empty" }),
  fetchRecs: async () => ({ status: "empty" }), fetchCover: async () => null, searchAlbums: async () => [],
}));

import { AppRoutes } from "../../src/App";
import { SharePanel } from "../../src/components/SharePanel";
import { ShareError } from "../../src/lib/shares";
import { loadMyShare, saveMyShare } from "../../src/lib/sharedStore";
import { saveShelf } from "../../src/lib/store";

const album: Album = {
  id: "discogs:1", artist: "A", title: "T", year: 1990, labels: ["L"], catalogNos: [], format: "LP", discs: 1, dateAdded: null,
};
const ID = "AbCdEfGhIj";
const mine = { id: ID, ownerKey: "key", name: "Konstie", createdAt: "2026-11-01T00:00:00Z", updatedAt: "2026-11-01T00:00:00Z" };
const panel = () => render(<MemoryRouter><SharePanel albums={[album]} /></MemoryRouter>);

beforeEach(async () => {
  await clear();
  Object.values(sh).forEach((f) => f.mockReset());
});

describe("SharePanel", () => {
  it("creates a link once, stores myShare and shows the link", async () => {
    let finish!: (v: { id: string; ownerKey: string }) => void;
    sh.create.mockImplementation(() => new Promise((r) => { finish = r; }));
    panel();
    await userEvent.click(await screen.findByRole("button", { name: "Share" }));
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("My shelf");
    const create = screen.getByRole("button", { name: "Create link" });
    fireEvent.click(create);
    fireEvent.click(create);
    expect(create).toBeDisabled();
    finish({ id: ID, ownerKey: "key" });
    expect(await screen.findByDisplayValue(`${location.origin}/s/${ID}`)).toBeInTheDocument();
    expect(sh.create).toHaveBeenCalledTimes(1);
    expect(sh.create).toHaveBeenCalledWith("My shelf", [album]);
    expect(await loadMyShare()).toMatchObject({ id: ID, ownerKey: "key", name: "My shelf" });
    expect(screen.getByRole("button", { name: "Shared" })).toBeInTheDocument();
  });

  it("disables Create when the name is blank", async () => {
    panel();
    await userEvent.click(await screen.findByRole("button", { name: "Share" }));
    await userEvent.clear(screen.getByRole("textbox", { name: "Name" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "   ");
    expect(screen.getByRole("button", { name: "Create link" })).toBeDisabled();
  });

  it("updates with the current shelf and name and shows the new expiry", async () => {
    await saveMyShare(mine);
    sh.update.mockResolvedValue({ updatedAt: "2026-11-20T00:00:00Z" });
    panel();
    await userEvent.click(await screen.findByRole("button", { name: "Shared" }));
    expect(screen.getByText(/Expires 1 Nov 2027/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Update shared shelf" }));
    expect(sh.update).toHaveBeenCalledWith(ID, "key", "Konstie", [album]);
    expect(await screen.findByText(/Expires 20 Nov 2027/)).toBeInTheDocument();
    expect((await loadMyShare())!.updatedAt).toBe("2026-11-20T00:00:00Z");
  });

  it("stops sharing only after confirmation and clears myShare", async () => {
    await saveMyShare(mine);
    sh.remove.mockResolvedValue(undefined);
    panel();
    await userEvent.click(await screen.findByRole("button", { name: "Shared" }));
    await userEvent.click(screen.getByRole("button", { name: "Stop sharing" }));
    expect(sh.remove).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Yes, stop sharing" }));
    expect(sh.remove).toHaveBeenCalledWith(ID, "key");
    await waitFor(async () => expect(await loadMyShare()).toBeNull());
    expect(await screen.findByRole("button", { name: "Create link" })).toBeInTheDocument();
  });

  it.each([404, 403])("clears myShare and offers Create link again when update answers %i", async (status) => {
    await saveMyShare(mine);
    sh.update.mockRejectedValue(new ShareError(status));
    panel();
    await userEvent.click(await screen.findByRole("button", { name: "Shared" }));
    await userEvent.click(screen.getByRole("button", { name: "Update shared shelf" }));
    expect(await screen.findByRole("button", { name: "Create link" })).toBeInTheDocument();
    expect(await loadMyShare()).toBeNull();
  });
});

describe("owner's own link", () => {
  it("shows This is your shared shelf on the owner's own link", async () => {
    await saveMyShare(mine);
    await saveShelf([album]);
    sh.fetch.mockResolvedValue({ name: "Konstie", albums: [album], createdAt: mine.createdAt, updatedAt: mine.updatedAt });
    render(<MemoryRouter initialEntries={[`/s/${ID}`]}><AppRoutes /></MemoryRouter>);
    expect(await screen.findByText("This is your shared shelf")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Update shared shelf" })).toBeInTheDocument();
  });

  it("puts the Share button on your own shelf", async () => {
    await saveShelf([album]);
    render(<MemoryRouter initialEntries={["/shelf"]}><AppRoutes /></MemoryRouter>);
    expect(await screen.findByRole("button", { name: "Share" })).toBeInTheDocument();
  });
});
