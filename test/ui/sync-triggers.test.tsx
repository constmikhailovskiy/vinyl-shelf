// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SyncResult } from "../../src/lib/sync/engine";
import { createSyncRunner } from "../../src/lib/sync/runner";
import { SyncStatusContext } from "../../src/lib/sync/useSync";
import { SHELF_CHANGED, SYNC_APPLIED } from "../../src/lib/store";

vi.mock("../../src/lib/api", () => ({
  fetchDetails: async () => ({ status: "empty" }), fetchFacts: async () => ({ status: "empty" }),
  fetchRecs: async () => ({ status: "empty" }), fetchCover: async () => null, searchAlbums: async () => [],
}));
import { ShelfPage } from "../../src/components/Shelf";

function fakeEngine(result: SyncResult = "synced") {
  let release: (() => void) | null = null;
  const engine = {
    calls: 0,
    hold: false,
    async sync() {
      engine.calls++;
      if (engine.hold) await new Promise<void>((r) => { release = r; });
      return result;
    },
    release: () => { const r = release; release = null; r?.(); },
  };
  return engine;
}
const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

describe("when sync runs", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("syncs on start, when the tab becomes visible again, and when the device comes back online", async () => {
    const e = fakeEngine();
    const stop = createSyncRunner(e).start();
    await flush();
    expect(e.calls).toBe(1);
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    await flush();
    window.dispatchEvent(new Event("online"));
    await flush();
    expect(e.calls).toBe(3);
    stop();
  });

  it("one change syncs once, 3 seconds later; a sync's own write doesn't set off another", async () => {
    const e = fakeEngine();
    const stop = createSyncRunner(e).start();
    await flush();
    window.dispatchEvent(new Event(SHELF_CHANGED));
    window.dispatchEvent(new Event(SHELF_CHANGED));
    window.dispatchEvent(new Event(SYNC_APPLIED));
    await vi.advanceTimersByTimeAsync(2900);
    expect(e.calls).toBe(1);
    await vi.advanceTimersByTimeAsync(200);
    expect(e.calls).toBe(2);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(e.calls).toBe(2);
    stop();
  });

  it("while it can't reach the server it tries again every minute, and stops trying once it's back", async () => {
    let result: SyncResult = "offline";
    const e = { calls: 0, async sync() { e.calls++; return result; } };
    const stop = createSyncRunner(e).start();
    await flush();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(e.calls).toBe(2);
    result = "synced";
    await vi.advanceTimersByTimeAsync(60_000);
    expect(e.calls).toBe(3);
    await vi.advanceTimersByTimeAsync(180_000);
    expect(e.calls).toBe(3);
    stop();
  });

  it("doesn't keep retrying a refusal that retrying can't fix", async () => {
    const e = { calls: 0, async sync() { e.calls++; return "rejected" as SyncResult; } };
    const stop = createSyncRunner(e).start();
    await flush();
    await vi.advanceTimersByTimeAsync(300_000);
    expect(e.calls).toBe(1);
    stop();
  });

  it("a trigger during a sync runs exactly one more afterwards", async () => {
    const e = fakeEngine();
    e.hold = true;
    const runner = createSyncRunner(e);
    const stop = runner.start();
    await flush();
    void runner.syncNow();
    void runner.syncNow();
    expect(e.calls).toBe(1);
    e.hold = false;
    e.release();
    await flush();
    await flush();
    expect(e.calls).toBe(2);
    stop();
  });
});

describe("sync trouble on the Shelf", () => {
  const show = (status: SyncResult | "syncing" | "idle") => render(
    <SyncStatusContext.Provider value={{ status, syncNow: async () => {} }}>
      <MemoryRouter><ShelfPage /></MemoryRouter>
    </SyncStatusContext.Provider>,
  );

  it("says so quietly when sync can't reach the server", async () => {
    show("offline");
    expect(await screen.findByText("Sync paused: couldn't reach the server. Retrying.")).toBeInTheDocument();
  });

  it("says when sync stopped for a reason retrying can't fix, and where to look", async () => {
    show("rejected");
    const line = (await screen.findByText(/Sync stopped/)).closest("p")!;
    expect(line).toHaveTextContent("Sync stopped: the synced copy refused this device's records. See Devices.");
    expect(line.querySelector("a")).toHaveAttribute("href", "/devices");
  });

  it("says nothing while all is well", async () => {
    show("synced");
    await screen.findByRole("heading", { name: "Shelf" });
    expect(screen.queryByText(/Sync paused/)).toBeNull();
  });
});
