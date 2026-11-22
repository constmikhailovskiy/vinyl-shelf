// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { StrictMode } from "react";
import { describe, expect, it, vi } from "vitest";
import { DevicesPage, type DevicesDeps } from "../../src/components/DevicesPage";
import type { JoinPreview } from "../../src/lib/sync/link";
import type { SyncState } from "../../src/lib/sync/state";
import { SyncStatusContext } from "../../src/lib/sync/useSync";

const KEY = "Q".repeat(43);
const linkedState = (): SyncState => ({ key: KEY, rev: 1, base: { shelf: [], wishlist: [] }, linkedAt: "x", lastSyncAt: new Date().toISOString(), lastError: null });
const preview = (over: Partial<JoinPreview> = {}): JoinPreview =>
  ({ key: KEY, here: 12, there: 150, combined: 158, empty: false, rev: 1, remote: { shelf: [], wishlist: [] }, ...over });

function setup(opts: { linked?: boolean; preview?: JoinPreview | "bad-code"; initialKey?: string | null; status?: string } = {}) {
  let link: SyncState | null = opts.linked ? linkedState() : null;
  const linker = {
    startLink: vi.fn(async () => { link = linkedState(); return { code: "K7QA4MZP", expiresAt: "x", url: `https://reshelved.space/link#k=${KEY}` }; }),
    previewJoin: vi.fn(async () => opts.preview ?? preview()),
    confirmJoin: vi.fn(async () => { link = linkedState(); }),
    unlink: vi.fn(async () => { link = null; }),
    stopEverywhere: vi.fn(async () => { link = null; }),
  };
  const deps: DevicesDeps = { linker, loadLink: async () => link, initialKey: opts.initialKey ?? null };
  render(
    <SyncStatusContext.Provider value={{ status: (opts.status ?? "idle") as never, syncNow: async () => {} }}>
      <MemoryRouter><DevicesPage deps={deps} /></MemoryRouter>
    </SyncStatusContext.Provider>,
  );
  return linker;
}

describe("Devices page", () => {
  it("Link a device shows the code, a QR and how long it lasts", async () => {
    setup();
    await userEvent.click(await screen.findByRole("button", { name: "Link a device" }));
    expect(await screen.findByText("K7QA-4MZP")).toBeInTheDocument();
    expect(await screen.findByRole("img", { name: "QR code to link a device" })).toBeInTheDocument();
    expect(screen.getByText(/Expires in 10 min/)).toBeInTheDocument();
  });

  it("a wrong code says so", async () => {
    setup({ preview: "bad-code" });
    await userEvent.type(await screen.findByRole("textbox", { name: "Code from your other device" }), "nope1234");
    await userEvent.click(screen.getByRole("button", { name: "Link" }));
    expect(await screen.findByText("That code didn't work. Codes last 10 minutes.")).toBeInTheDocument();
  });

  it("a good code asks before combining, and Cancel changes nothing", async () => {
    const linker = setup();
    await userEvent.type(await screen.findByRole("textbox", { name: "Code from your other device" }), "k7q-a4mzp");
    await userEvent.click(screen.getByRole("button", { name: "Link" }));
    expect(await screen.findByText("This device has 12 records, your other device has 150. Linking combines them: both will have 158.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(linker.confirmJoin).not.toHaveBeenCalled();
    expect(await screen.findByRole("button", { name: "Link a device" })).toBeInTheDocument();
  });

  it("says 1 record, not 1 records, in the question", async () => {
    setup({ preview: preview({ here: 1, there: 2, combined: 3 }) });
    await userEvent.type(await screen.findByRole("textbox", { name: "Code from your other device" }), "K7QA4MZP");
    await userEvent.click(screen.getByRole("button", { name: "Link" }));
    expect(await screen.findByText("This device has 1 record, your other device has 2. Linking combines them: both will have 3.")).toBeInTheDocument();
  });

  it("Link and combine links this device", async () => {
    const linker = setup();
    await userEvent.type(await screen.findByRole("textbox", { name: "Code from your other device" }), "K7QA4MZP");
    await userEvent.click(screen.getByRole("button", { name: "Link" }));
    await userEvent.click(await screen.findByRole("button", { name: "Link and combine" }));
    expect(linker.confirmJoin).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/Linked · synced just now/)).toBeInTheDocument();
  });

  it("an empty device links without asking", async () => {
    const linker = setup({ preview: preview({ empty: true, here: 0, combined: 150 }) });
    await userEvent.type(await screen.findByRole("textbox", { name: "Code from your other device" }), "K7QA4MZP");
    await userEvent.click(screen.getByRole("button", { name: "Link" }));
    await waitFor(() => expect(linker.confirmJoin).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("button", { name: "Link and combine" })).toBeNull();
  });

  it("opened from a scanned QR, it asks the same question", async () => {
    const linker = setup({ initialKey: KEY });
    expect(await screen.findByRole("button", { name: "Link and combine" })).toBeInTheDocument();
    expect(linker.previewJoin).toHaveBeenCalledWith({ key: KEY });
  });

  it("linked: unlink, or stop syncing everywhere after a second yes", async () => {
    const linker = setup({ linked: true });
    expect(await screen.findByRole("button", { name: "Unlink this device" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Stop syncing everywhere" }));
    expect(linker.stopEverywhere).not.toHaveBeenCalled();
    await userEvent.click(await screen.findByRole("button", { name: "Yes, stop syncing everywhere" }));
    expect(linker.stopEverywhere).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("button", { name: "Link a device" })).toBeInTheDocument();
  });

  it("says when another device stopped the link", async () => {
    setup({ status: "stopped" });
    expect(await screen.findByText("This link was stopped on another device.")).toBeInTheDocument();
  });

  it("notices on an open page when another device stops the link", async () => {
    let link: SyncState | null = linkedState();
    const linker = { startLink: vi.fn(), previewJoin: vi.fn(), confirmJoin: vi.fn(), unlink: vi.fn(), stopEverywhere: vi.fn() };
    const deps: DevicesDeps = { linker: linker as never, loadLink: async () => link, initialKey: null };
    const ui = (status: string) => (
      <SyncStatusContext.Provider value={{ status: status as never, syncNow: async () => {} }}>
        <MemoryRouter><DevicesPage deps={deps} /></MemoryRouter>
      </SyncStatusContext.Provider>
    );
    const r = render(ui("synced"));
    expect(await screen.findByText(/Linked · synced/)).toBeInTheDocument();
    link = null; // this device's sync got "no copy" and unlinked itself
    r.rerender(ui("stopped"));
    expect(await screen.findByText("This link was stopped on another device.")).toBeInTheDocument();
    expect(screen.queryByText(/Linked ·/)).toBeNull();
  });

  it("shows when sync can't reach the server, or was refused", async () => {
    const link = { ...linkedState(), lastError: "offline" };
    const deps: DevicesDeps = { linker: {} as never, loadLink: async () => link, initialKey: null };
    render(
      <SyncStatusContext.Provider value={{ status: "offline", syncNow: async () => {} }}>
        <MemoryRouter><DevicesPage deps={deps} /></MemoryRouter>
      </SyncStatusContext.Provider>,
    );
    expect(await screen.findByText(/Linked · sync paused: couldn't reach the server/)).toBeInTheDocument();
  });

  it("takes the key from a scanned QR before anything loads, once, even when React renders twice", async () => {
    window.history.replaceState(null, "", `/link#k=${KEY}`);
    const linker = {
      startLink: vi.fn(), previewJoin: vi.fn(async () => preview()), confirmJoin: vi.fn(), unlink: vi.fn(), stopEverywhere: vi.fn(),
    };
    const deps = { linker, loadLink: async () => null } as unknown as DevicesDeps; // no initialKey: the page reads it
    render(
      <StrictMode>
        <SyncStatusContext.Provider value={{ status: "idle", syncNow: async () => {} }}>
          <MemoryRouter><DevicesPage deps={deps} /></MemoryRouter>
        </SyncStatusContext.Provider>
      </StrictMode>,
    );
    expect(window.location.hash).toBe(""); // gone on the first render, before any await
    expect(await screen.findByRole("button", { name: "Link and combine" })).toBeInTheDocument();
    expect(linker.previewJoin).toHaveBeenCalledWith({ key: KEY });
  });
});
