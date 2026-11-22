import { describe, expect, it } from "vitest";
import { encodeDoc } from "../../src/lib/sync/codec";
import { SyncRejected } from "../../src/lib/sync/api";
import { createSyncEngine, inTabLock } from "../../src/lib/sync/engine";
import { sameDoc, type SyncDoc } from "../../src/lib/sync/merge";
import type { Album } from "../../shared/types";
import { fakeDevice, fakeServer } from "./sync-fakes";

const KEY = "k".repeat(43);
const al = (id: string, title: string): Album =>
  ({ id, artist: "A", title, year: null, labels: ["L"], catalogNos: [], format: "LP", discs: 1, dateAdded: "2026-01-01T00:00:00Z" });
const doc = (shelf: Album[] = []): SyncDoc => ({ shelf, wishlist: [] });
const titles = (d: SyncDoc) => d.shelf.map((a) => a.title).sort();
const linked = (base: SyncDoc, rev: number) => ({ key: KEY, rev, base, linkedAt: "t", lastSyncAt: null, lastError: null });

async function serverWith(d: SyncDoc) {
  const s = fakeServer();
  s.docs.set(KEY, { rev: 1, body: await encodeDoc(d) });
  return s;
}
const engineFor = (dev: ReturnType<typeof fakeDevice>, server: ReturnType<typeof fakeServer>, lock = inTabLock()) =>
  createSyncEngine({ store: dev.store, api: server.api, state: dev.state, lock, now: () => new Date("2026-11-21T10:00:00Z") });

describe("sync engine", () => {
  it("brings the other device's records here and this device's records there, then remembers the agreed copy", async () => {
    const base = doc([al("discogs:1", "One")]);
    const server = await serverWith(doc([al("discogs:1", "One"), al("discogs:2", "From there")]));
    const dev = fakeDevice(doc([al("discogs:1", "One"), al("discogs:3", "From here")]), linked(base, 1));
    expect(await engineFor(dev, server).sync()).toBe("synced");
    expect(titles(dev.lists())).toEqual(["From here", "From there", "One"]);
    expect(dev.link()!.rev).toBe(2);
    expect(sameDoc(dev.link()!.base, dev.lists())).toBe(true);
    expect(dev.link()!.lastSyncAt).toBe("2026-11-21T10:00:00.000Z");
  });

  it("does nothing when both sides already agree", async () => {
    const d = doc([al("discogs:1", "One")]);
    const server = await serverWith(d);
    const dev = fakeDevice(d, linked(d, 1));
    expect(await engineFor(dev, server).sync()).toBe("unchanged");
    expect(server.log).toEqual(["get"]);
  });

  it("merges again and retries when another device wrote first", async () => {
    const d = doc([al("discogs:1", "One")]);
    const server = await serverWith(d);
    const dev = fakeDevice(doc([...d.shelf, al("discogs:2", "Mine")]), linked(d, 1));
    const theirs = await encodeDoc(doc([...d.shelf, al("discogs:9", "Theirs")]));
    let raced = false;
    server.onBeforePut(() => { // another device's write lands just before ours
      if (raced) return;
      raced = true;
      server.docs.set(KEY, { rev: 2, body: theirs });
    });
    expect(await engineFor(dev, server).sync()).toBe("synced");
    expect(titles(dev.lists())).toEqual(["Mine", "One", "Theirs"]);
  });

  it("gives up after three conflicts in a row and says so", async () => {
    const d = doc([al("discogs:1", "One")]);
    const server = await serverWith(d);
    const dev = fakeDevice(doc([...d.shelf, al("discogs:2", "Mine")]), linked(d, 1));
    server.api.put = async () => ({ ok: false, rev: 99 });
    expect(await engineFor(dev, server).sync()).toBe("error");
    expect(dev.link()!.lastError).toBeTruthy();
  });

  it("starts over when the person changes something during the sync, and keeps that change", async () => {
    const d = doc([al("discogs:1", "One")]);
    const server = await serverWith(doc([...d.shelf, al("discogs:2", "From there")]));
    const dev = fakeDevice(d, linked(d, 1));
    dev.onNextRead(() => dev.edit((x) => ({ ...x, shelf: [...x.shelf, al("discogs:5", "Added mid-sync")] })));
    expect(await engineFor(dev, server).sync()).toBe("synced");
    expect(titles(dev.lists())).toEqual(["Added mid-sync", "From there", "One"]);
  });

  it("offline: leaves everything as it is and remembers why", async () => {
    const d = doc([al("discogs:1", "One")]);
    const server = await serverWith(d);
    server.setOffline(true);
    const dev = fakeDevice(doc([...d.shelf, al("discogs:2", "Mine")]), linked(d, 1));
    expect(await engineFor(dev, server).sync()).toBe("offline");
    expect(titles(dev.lists())).toEqual(["Mine", "One"]);
    expect(dev.link()!.lastError).toBe("offline");
  });

  it("stopped on another device: unlinks here and keeps the records", async () => {
    const server = fakeServer();
    const d = doc([al("discogs:1", "One")]);
    const dev = fakeDevice(d, linked(d, 3));
    expect(await engineFor(dev, server).sync()).toBe("stopped");
    expect(dev.link()).toBeNull();
    expect(titles(dev.lists())).toEqual(["One"]);
  });

  it("not linked: does nothing", async () => {
    const server = fakeServer();
    expect(await engineFor(fakeDevice(), server).sync()).toBe("not-linked");
    expect(server.log).toEqual([]);
  });

  it("two syncs sharing one lock never overlap", async () => {
    const d = doc([al("discogs:1", "One")]);
    const server = await serverWith(d);
    const lock = inTabLock();
    const order: string[] = [];
    const wrap = (name: string, dev: ReturnType<typeof fakeDevice>) => {
      const read = dev.store.read;
      dev.store.read = async () => { order.push(`${name}:start`); const r = await read(); await new Promise((x) => setTimeout(x, 5)); return r; };
      return dev;
    };
    const a = wrap("a", fakeDevice(doc([...d.shelf, al("discogs:2", "A")]), linked(d, 1)));
    const b = wrap("b", fakeDevice(doc([...d.shelf, al("discogs:3", "B")]), linked(d, 1)));
    const ea = engineFor(a, server, lock), eb = engineFor(b, server, lock);
    const ra = ea.sync().then((r) => { order.push("a:end"); return r; });
    const rb = eb.sync().then((r) => { order.push("b:end"); return r; });
    await Promise.all([ra, rb]);
    expect(order.slice(0, 2)).toEqual(["a:start", "a:end"]);
  });

  it("a phone and a desktop end up identical after each syncs twice", async () => {
    const start = doc([al("discogs:1", "One"), al("discogs:2", "Two")]);
    const server = await serverWith(start);
    const phone = fakeDevice(start, linked(start, 1));
    const desktop = fakeDevice(start, linked(start, 1));
    phone.edit((x) => ({ ...x, shelf: [...x.shelf, al("deezer:7", "Fair find"), al("deezer:8", "Another")] }));
    desktop.edit((x) => ({ ...x, shelf: x.shelf.filter((r) => r.title !== "Two") }));
    const ep = engineFor(phone, server), ed = engineFor(desktop, server);
    await ep.sync(); await ed.sync(); await ep.sync(); await ed.sync();
    expect(titles(phone.lists())).toEqual(["Another", "Fair find", "One"]);
    expect(sameDoc(phone.lists(), desktop.lists())).toBe(true);
  });

  it("two devices that looked up the same records at different times settle, and then stop uploading", async () => {
    const one = (metaAt: string) => ({ ...al("discogs:1", "One"), originalYear: 1990, metaAt });
    const server = await serverWith(doc([one("2026-11-01T00:00:00Z")]));
    const phone = fakeDevice(doc([one("2026-11-02T00:00:00Z")]), linked(doc([one("2026-11-01T00:00:00Z")]), 1));
    const desktop = fakeDevice(doc([one("2026-11-03T00:00:00Z")]), linked(doc([one("2026-11-01T00:00:00Z")]), 1));
    const ep = engineFor(phone, server), ed = engineFor(desktop, server);
    await ep.sync(); await ed.sync(); await ep.sync(); await ed.sync();
    server.log.length = 0;
    await ep.sync(); await ed.sync();
    expect(server.log.filter((x) => x === "put")).toEqual([]);
  });

  it("unlinking while a sync is running stays unlinked", async () => {
    const d = doc([al("discogs:1", "One")]);
    const server = await serverWith(doc([...d.shelf, al("discogs:2", "Two")]));
    const dev = fakeDevice(d, linked(d, 1));
    dev.onNextRead(() => { void dev.state.clear(); }); // the person taps Unlink mid-sync
    await engineFor(dev, server).sync();
    expect(dev.link()).toBeNull();
  });

  it("an upload that fails after the local write doesn't bring back what the other device then removes", async () => {
    const start = doc([al("discogs:1", "One")]);
    const server = await serverWith(doc([...start.shelf, al("discogs:2", "Y")]));
    const phone = fakeDevice(doc([...start.shelf, al("discogs:3", "Z")]), linked(start, 1));
    const desktop = fakeDevice(doc([...start.shelf, al("discogs:2", "Y")]), linked(doc([...start.shelf, al("discogs:2", "Y")]), 1));
    const ep = engineFor(phone, server), ed = engineFor(desktop, server);
    server.onBeforePut(() => server.setOffline(true)); // the phone writes Y and Z here, then loses the network
    expect(await ep.sync()).toBe("offline");
    server.onBeforePut(null); server.setOffline(false);
    desktop.edit((x) => ({ ...x, shelf: x.shelf.filter((r) => r.title !== "Y") })); // the desktop removes Y
    await ed.sync(); await ep.sync(); await ed.sync();
    expect(titles(phone.lists())).toEqual(["One", "Z"]);
    expect(sameDoc(phone.lists(), desktop.lists())).toBe(true);
  });

  it("a refusal retrying can't fix is reported as such, not as offline", async () => {
    const d = doc([al("discogs:1", "One")]);
    const server = await serverWith(d);
    const dev = fakeDevice(doc([...d.shelf, al("discogs:2", "Mine")]), linked(d, 1));
    server.api.put = async () => { throw new SyncRejected("sync 413"); };
    expect(await engineFor(dev, server).sync()).toBe("rejected");
    expect(dev.link()!.lastError).toBe("rejected");
  });
});
