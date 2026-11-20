// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { clear } from "idb-keyval";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CoverInfo, SharedAlbum } from "../../shared/types";

const fetchCover = vi.hoisted(() => vi.fn(async () => "https://covers.test/shared.jpg"));
vi.mock("../../src/lib/api", () => ({ fetchCover }));
vi.mock("../../src/lib/covers", async (orig) => ({ ...(await orig<typeof import("../../src/lib/covers")>()), coverColor: async () => null }));

import { useSharedCovers } from "../../src/lib/useSharedCovers";
import { getCover, getCoverByKey, setCover, setCoverByKey } from "../../src/lib/store";
import { albumKey } from "../../shared/normalize";

const heaven: SharedAlbum = {
  id: "discogs:138667", artist: "Cocteau Twins", title: "Heaven Or Las Vegas", year: 1990, labels: ["4AD"],
  catalogNos: [], format: "LP", discs: 1, dateAdded: null,
};
const own: CoverInfo = { url: "https://covers.test/own.jpg", color: "#111111", ink: "#F4F3EF", resolvedAt: "2026-11-01T00:00:00Z" };

beforeEach(async () => { await clear(); fetchCover.mockClear(); });

describe("useSharedCovers", () => {
  it("stores shared covers under scover:<artist|title>, never cover:<id>", async () => {
    const { result } = renderHook(() => useSharedCovers([heaven]));
    await waitFor(() => expect(result.current[heaven.id]?.url).toBe("https://covers.test/shared.jpg"));
    expect(await getCoverByKey(`scover:${albumKey(heaven.artist, heaven.title)}`)).toMatchObject({ url: "https://covers.test/shared.jpg" });
    expect(await getCover(heaven.id)).toBeUndefined();
  });

  it("does not change the viewer's own cover when a shared album has the same id but another artist", async () => {
    await setCover(heaven.id, own);
    const impostor = { ...heaven, artist: "Someone Else" };
    const { result } = renderHook(() => useSharedCovers([impostor]));
    await waitFor(() => expect(result.current[impostor.id]?.url).toBe("https://covers.test/shared.jpg"));
    expect(await getCover(heaven.id)).toEqual(own);
  });

  it("reuses a cached shared cover without a lookup", async () => {
    await setCoverByKey(`scover:${albumKey(heaven.artist, heaven.title)}`, own);
    const { result } = renderHook(() => useSharedCovers([heaven]));
    await waitFor(() => expect(result.current[heaven.id]).toEqual(own));
    expect(fetchCover).not.toHaveBeenCalled();
  });
});
