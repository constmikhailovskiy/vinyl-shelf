import { describe, expect, it } from "vitest";
import { createApp } from "../../worker/index";
import { fakeEnv, routeFetch } from "./fakes";

const json = (body: unknown) => () => new Response(JSON.stringify(body));
const souvlaki = { id: 224401, title: "Souvlaki", record_type: "album", label: "Creation Records", artist: { name: "Slowdive" }, nb_tracks: 10, duration: 2940 };

describe("GET /api/album/:deezerId", () => {
  it("returns the Deezer album as a record: deezer id, label, no year (Deezer's date is often a reissue's)", async () => {
    const res = await createApp({ fetch: routeFetch([[/api\.deezer\.com\/album\/224401$/, json(souvlaki)]]) })
      .request("/api/album/224401", {}, fakeEnv());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ album: {
      id: "deezer:224401", artist: "Slowdive", title: "Souvlaki", year: null, labels: ["Creation Records"], catalogNos: [],
      format: "Album", discs: 1, dateAdded: null, deezerAlbumId: 224401,
    }, tracks: 10, durationSec: 2940 });
  });

  it("is 404 when Deezer has no such album", async () => {
    const res = await createApp({ fetch: routeFetch([[/deezer/, json({ error: { type: "DataException", code: 800 } })]]) })
      .request("/api/album/1", {}, fakeEnv());
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ album: null });
  });

  it("is 400 for an id that isn't a number", async () => {
    expect((await createApp({ fetch: routeFetch([]) }).request("/api/album/abc", {}, fakeEnv())).status).toBe(400);
  });

  it("is 502 when Deezer can't be reached", async () => {
    const f = (async () => { throw new Error("down"); }) as typeof fetch;
    expect((await createApp({ fetch: f }).request("/api/album/5", {}, fakeEnv())).status).toBe(502);
  });
});
