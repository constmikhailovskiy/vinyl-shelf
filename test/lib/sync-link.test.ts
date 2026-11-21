// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { decodeDoc, encodeDoc } from "../../src/lib/sync/codec";
import { createSyncEngine, inTabLock } from "../../src/lib/sync/engine";
import { createLinker, readKeyFromHash } from "../../src/lib/sync/link";
import { sameDoc, type SyncDoc } from "../../src/lib/sync/merge";
import type { Album } from "../../shared/types";
import { fakeDevice, fakeServer } from "./sync-fakes";

const al = (id: string, title: string): Album =>
  ({ id, artist: "A", title, year: null, labels: ["L"], catalogNos: [], format: "LP", discs: 1, dateAdded: "2026-01-01T00:00:00Z" });
const doc = (shelf: Album[] = []): SyncDoc => ({ shelf, wishlist: [] });
const titles = (d: SyncDoc) => d.shelf.map((a) => a.title).sort();

function linkerFor(dev: ReturnType<typeof fakeDevice>, server: ReturnType<typeof fakeServer>) {
  const backups: SyncDoc[] = [];
  const now = () => new Date("2026-11-21T10:00:00Z");
  const engine = createSyncEngine({ store: dev.store, api: server.api, state: dev.state, lock: inTabLock(), now });
  const linker = createLinker({ store: dev.store, api: server.api, state: { ...dev.state, backup: async (d) => { backups.push(d); } }, now, sync: engine.sync });
  return { linker, backups };
}

describe("linking devices", () => {
  it("starting a link uploads this device's records and gives a code and a QR address with the key after #", async () => {
    const server = fakeServer();
    const desktop = fakeDevice(doc([al("discogs:1", "One")]));
    const { linker } = linkerFor(desktop, server);
    const got = await linker.startLink("https://reshelved.space");
    const key = desktop.link()!.key;
    expect(key).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(got.code).toBe("ABCDEFGH");
    expect(got.url).toBe(`https://reshelved.space/link#k=${key}`);
    expect(titles(await decodeDoc(server.docs.get(key)!.body))).toEqual(["One"]);
  });

  it("a linked device reuses its key for the next device", async () => {
    const server = fakeServer();
    const desktop = fakeDevice(doc([al("discogs:1", "One")]));
    const { linker } = linkerFor(desktop, server);
    await linker.startLink("https://x");
    const key = desktop.link()!.key;
    await linker.startLink("https://x");
    expect(desktop.link()!.key).toBe(key);
    expect(server.docs.size).toBe(1);
  });

  it("previewing a join changes nothing anywhere, and counts what combining would give", async () => {
    const server = fakeServer();
    const desktop = fakeDevice(doc([al("discogs:1", "One"), al("discogs:2", "Two")]));
    await linkerFor(desktop, server).linker.startLink("https://x");
    const key = desktop.link()!.key;
    const before = server.docs.get(key)!.body;
    const phone = fakeDevice(doc([al("discogs:2", "Two"), al("deezer:9", "Fair find")]));
    const p = await linkerFor(phone, server).linker.previewJoin({ key });
    expect(p).toMatchObject({ here: 2, there: 2, combined: 3, empty: false });
    expect(phone.link()).toBeNull();
    expect(titles(phone.lists())).toEqual(["Fair find", "Two"]);
    expect(server.docs.get(key)!.body).toBe(before);
  });

  it("a wrong or expired code says so", async () => {
    const server = fakeServer();
    expect(await linkerFor(fakeDevice(), server).linker.previewJoin({ code: "NOPE1234" })).toBe("bad-code");
  });

  it("confirming combines both, keeps a backup, links, and the other device gets this one's records on its next sync", async () => {
    const server = fakeServer();
    const desktop = fakeDevice(doc([al("discogs:1", "One")]));
    const d = linkerFor(desktop, server);
    await d.linker.startLink("https://x");
    const phone = fakeDevice(doc([al("deezer:9", "Fair find")]));
    const ph = linkerFor(phone, server);
    const p = await ph.linker.previewJoin({ key: desktop.link()!.key });
    if (p === "bad-code") throw new Error("bad");
    await ph.linker.confirmJoin(p);
    expect(ph.backups.map(titles)).toEqual([["Fair find"]]);
    expect(titles(phone.lists())).toEqual(["Fair find", "One"]);
    expect(phone.link()!.key).toBe(desktop.link()!.key);
    const engine = createSyncEngine({ store: desktop.store, api: server.api, state: desktop.state, lock: inTabLock(), now: () => new Date() });
    await engine.sync();
    expect(sameDoc(desktop.lists(), phone.lists())).toBe(true);
  });

  it("an empty device's preview says it's empty (it links without asking)", async () => {
    const server = fakeServer();
    const desktop = fakeDevice(doc([al("discogs:1", "One")]));
    await linkerFor(desktop, server).linker.startLink("https://x");
    const p = await linkerFor(fakeDevice(), server).linker.previewJoin({ key: desktop.link()!.key });
    expect(p).toMatchObject({ empty: true, combined: 1 });
  });

  it("unlinking keeps this device's records; stopping everywhere deletes the server copy", async () => {
    const server = fakeServer();
    const desktop = fakeDevice(doc([al("discogs:1", "One")]));
    const { linker } = linkerFor(desktop, server);
    await linker.startLink("https://x");
    await linker.unlink();
    expect(desktop.link()).toBeNull();
    expect(titles(desktop.lists())).toEqual(["One"]);
    expect(server.docs.size).toBe(1);
    await linker.startLink("https://x");
    await linker.stopEverywhere();
    expect(desktop.link()).toBeNull();
    expect(server.docs.has(desktop.link()?.key ?? "")).toBe(false);
    expect([...server.docs.values()]).toHaveLength(1); // only the first, unlinked copy remains
  });
});

describe("the key in a scanned QR", () => {
  it("is read from after the #, then wiped from the address bar", () => {
    const key = "Q".repeat(43);
    window.history.replaceState(null, "", `/link#k=${key}`);
    expect(readKeyFromHash()).toBe(key);
    expect(window.location.hash).toBe("");
    expect(window.location.href).not.toContain(key);
  });

  it("ignores an address without a key", () => {
    window.history.replaceState(null, "", "/link");
    expect(readKeyFromHash()).toBeNull();
  });
});

void encodeDoc;
