// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { clear, set } from "idb-keyval";
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadMyClaims, type MyClaim } from "../../src/lib/claims";
import { useClaims } from "../../src/lib/useClaims";

const mineClaim = (albumId: string, at = new Date().toISOString()): MyClaim => ({ shareId: "s1", albumId, claimKey: "k", at });

beforeEach(async () => { await clear(); sessionStorage.clear(); });
afterEach(() => vi.unstubAllGlobals());

describe("useClaims after a reload", () => {
  it("keeps a friend's claim while the shared shelf is still loading, and shows it as theirs once it has", async () => {
    await set("myClaims", [mineClaim("deezer:1")]);
    const { result, rerender } = renderHook(({ ids }) => useClaims("s1", ids, true), { initialProps: { ids: null as string[] | null } });
    await new Promise((r) => setTimeout(r, 20));
    expect(await loadMyClaims("s1")).toHaveLength(1);
    rerender({ ids: ["deezer:1"] });
    await waitFor(() => expect(result.current.status("deezer:1")).toBe("mine"));
  });

  it("doesn't drop a fresh claim the server's list hasn't caught up with yet (KV is eventually consistent)", async () => {
    sessionStorage.setItem("vs:claims:s1", "1");
    await set("myClaims", [mineClaim("deezer:1")]);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ claimed: {} }))));
    const { result } = renderHook(() => useClaims("s1", ["deezer:1"], true));
    await waitFor(() => expect(result.current.revealed).toBe(true));
    await new Promise((r) => setTimeout(r, 30));
    expect(result.current.status("deezer:1")).toBe("mine");
    expect(await loadMyClaims("s1")).toHaveLength(1);
  });

  it("still drops an old claim the server no longer lists (the owner got the record, or it expired)", async () => {
    sessionStorage.setItem("vs:claims:s1", "1");
    await set("myClaims", [mineClaim("deezer:1", new Date(Date.now() - 60 * 60 * 1000).toISOString())]);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ claimed: {} }))));
    renderHook(() => useClaims("s1", ["deezer:1"], true));
    await waitFor(async () => expect(await loadMyClaims("s1")).toHaveLength(0));
  });
});
