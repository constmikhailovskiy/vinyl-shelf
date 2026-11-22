// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Album, CoverInfo } from "../../shared/types";

const state = vi.hoisted(() => ({ shelf: [] as Album[], covers: new Map<string, CoverInfo>() }));
vi.mock("../../src/lib/store", () => ({
  loadShelf: async () => state.shelf,
  saveShelf: async (a: Album[]) => { state.shelf = a; },
  addToShelf: async (a: Album) => { state.shelf = [...state.shelf.filter((x) => x.id !== a.id), a]; },
  importShelf: async (a: Album[]) => { state.shelf = [...state.shelf, ...a]; return { added: a.length, existing: 0 }; },
  patchAlbum: async (id: string, patch: Partial<Album>) => { state.shelf = state.shelf.map((a) => (a.id === id ? { ...a, ...patch } : a)); },
  removeAlbum: async () => state.shelf,
  onShelfChange: () => () => {},
  getCover: async (id: string) => state.covers.get(id),
  setCover: async (id: string, c: CoverInfo) => { state.covers.set(id, c); },
}));
vi.mock("../../src/lib/covers", () => ({
  resolveCover: async (a: Album) => ({ url: `https://caa.example/${a.id}`, color: "#111111", ink: "#F4F3EF", resolvedAt: "now" }),
  coverColor: async () => null,
}));

import { useShelf } from "../../src/lib/useShelf";

describe("useShelf.add", () => {
  it("finds a cover for an added album and the counter completes", async () => {
    const { result } = renderHook(() => useShelf());
    await waitFor(() => expect(result.current.loaded).toBe(true));
    const spooky = { id: "mb-rg:rg-1", artist: "Lush", title: "Spooky", year: 1992, labels: [], catalogNos: [], format: "Album", discs: 1, dateAdded: null, mbReleaseGroupId: "rg-1" } as Album;
    await act(() => result.current.add(spooky));
    await waitFor(() => expect(result.current.covers["mb-rg:rg-1"]?.url).toBe("https://caa.example/mb-rg:rg-1"));
    expect(result.current.resolved).toBe(result.current.albums.length);
  });
});
