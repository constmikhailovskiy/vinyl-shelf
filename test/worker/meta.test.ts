import { describe, expect, it } from "vitest";
import { findReleaseGroup } from "../../worker/musicbrainz";
import { createApp } from "../../worker/index";
import { fakeEnv, routeFetch } from "./fakes";

const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status });
const rg = (id: string, title: string, artist: string, type: string, date: string) =>
  ({ id, title, "primary-type": type, "first-release-date": date, "artist-credit": [{ name: artist }] });
// "Slowdive" by Slowdive is both a 1990 EP and a 2017 album: the album is the one on a shelf.
const slowdive = json({ "release-groups": [rg("rg-ep", "Slowdive", "Slowdive", "EP", "1990-11-19"), rg("rg-lp", "Slowdive", "Slowdive", "Album", "2017-05-05")] });
const souvlaki = json({ "release-groups": [rg("rg-s", "Souvlaki", "Slowdive", "Album", "1993-06-01")] });
const releases = json({ releases: [
  { date: "2008-10-03", "label-info": [{ label: { name: "Cherry Red" } }] },
  { date: "1993-05-17", "label-info": [{ label: { name: "[no label]" } }] },
  { date: "1993-06-01", "label-info": [{ label: { name: "Creation Records" } }] },
] });
const meta = (q: string) => `/api/meta?${q}`;

describe("findReleaseGroup", () => {
  it("waits and tries once more when MusicBrainz says slow down (503)", async () => {
    let n = 0;
    const f = routeFetch([[/musicbrainz/, () => (++n === 1 ? new Response("", { status: 503 }) : souvlaki())]]);
    expect((await findReleaseGroup("Slowdive", "Souvlaki", f))?.id).toBe("rg-s");
    expect(n).toBe(2);
  });

  it("prefers the album over an EP or single of the same name", async () => {
    expect((await findReleaseGroup("Slowdive", "Slowdive", routeFetch([[/musicbrainz/, slowdive]])))?.id).toBe("rg-lp");
  });
});

describe("GET /api/meta", () => {
  it("gives the original release year from MusicBrainz, not a reissue's", async () => {
    const res = await createApp({ fetch: routeFetch([[/musicbrainz/, souvlaki]]) }).request(meta("artist=Slowdive&title=Souvlaki"), {}, fakeEnv());
    expect(await res.json()).toEqual({ originalYear: 1993, label: null });
  });

  it("asks for a label only when told to, from Deezer when the record has a Deezer id", async () => {
    const f = routeFetch([[/musicbrainz/, souvlaki], [/api\.deezer\.com\/album\/224401/, json({ label: "Creation Records", release_date: "2008-10-03" })]]);
    const res = await createApp({ fetch: f }).request(meta("artist=Slowdive&title=Souvlaki&label=1&deezer=224401"), {}, fakeEnv());
    expect(await res.json()).toEqual({ originalYear: 1993, label: "Creation Records" });
    expect(f.calls.some((u) => u.includes("/ws/2/release?"))).toBe(false);
  });

  it("otherwise takes the label of the earliest release that names a real one", async () => {
    const f = routeFetch([[/ws\/2\/release-group/, souvlaki], [/ws\/2\/release\?release-group=rg-s/, releases]]);
    const res = await createApp({ fetch: f }).request(meta("artist=Slowdive&title=Souvlaki&label=1"), {}, fakeEnv());
    expect(await res.json()).toEqual({ originalYear: 1993, label: "Creation Records" });
  });

  it("caches a hit, and serves the cached one without asking MusicBrainz again", async () => {
    const env = fakeEnv();
    const f = routeFetch([[/musicbrainz/, souvlaki]]);
    const app = createApp({ fetch: f });
    await app.request(meta("artist=Slowdive&title=Souvlaki"), {}, env);
    await app.request(meta("artist=Slowdive&title=Souvlaki"), {}, env);
    expect(f.calls.filter((u) => u.includes("musicbrainz"))).toHaveLength(1);
  });

  it("answers nulls for an unknown album, and 502 when MusicBrainz refuses", async () => {
    const miss = await createApp({ fetch: routeFetch([[/musicbrainz/, json({ "release-groups": [] })]]) }).request(meta("artist=A&title=B"), {}, fakeEnv());
    expect(await miss.json()).toEqual({ originalYear: null, label: null });
    const busy = await createApp({ fetch: routeFetch([[/musicbrainz/, json({}, 503)]]) }).request(meta("artist=A&title=B"), {}, fakeEnv());
    expect(busy.status).toBe(502);
  });

  it("needs an artist and a title", async () => {
    expect((await createApp({ fetch: routeFetch([]) }).request(meta("artist=A"), {}, fakeEnv())).status).toBe(400);
  });
});
