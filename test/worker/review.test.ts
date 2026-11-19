import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createApp } from "../../worker/index";
import { keepGrounded } from "../../worker/facts";
import { keepCandidates } from "../../worker/recs";
import { findArticle } from "../../worker/wikipedia";
import type { Llm } from "../../worker/llm";
import { fakeEnv, routeFetch } from "./fakes";

const fx = (n: string) => readFileSync(`test/fixtures/${n}`, "utf8");
const json = (v: unknown) => new Response(JSON.stringify(v));

describe("iTunes misses", () => {
  it("are not written to KV", async () => {
    const env = fakeEnv();
    const fetchFn = routeFetch([[/itunes\.apple\.com/, () => new Response(fx("itunes-search.json"))]]);
    const res = await createApp({ fetch: fetchFn }).request("/api/itunes?artist=Nobody&title=Nothing", {}, env);
    expect(await res.json()).toEqual({ url: null });
    expect(env.KV.data.size).toBe(0);
  });
});

describe("spend is reserved before the model is called", () => {
  it("answers capped and skips the model when the spend counter cannot be written", async () => {
    const env = fakeEnv();
    const put = env.KV.put.bind(env.KV);
    env.KV.put = async (k: string, v: string, o?: { expirationTtl?: number }) => {
      if (k.startsWith("spend:")) throw new Error("KV write limit");
      return put(k, v, o);
    };
    let calls = 0;
    const llm: Llm = { async parse() { calls++; return { data: null, usd: 0 } as never; } };
    const fetchFn = routeFetch([
      [/rest\.php/, () => new Response(fx("wiki-search-heaven.json"))],
      [/action=query/, () => new Response(fx("wiki-extract-heaven.json"))],
    ]);
    const res = await createApp({ fetch: fetchFn, llm: () => llm })
      .request("/api/facts?artist=Cocteau%20Twins&title=Heaven%20Or%20Las%20Vegas", {}, env);
    expect(await res.json()).toEqual({ status: "capped" });
    expect(calls).toBe(0);
  });
});

describe("findArticle picks the right album", () => {
  const search = (pages: { title: string; description: string }[]) =>
    routeFetch([
      [/rest\.php/, () => json({ pages })],
      [/action=query/, () => json({ query: { pages: [{ title: "Blue (Joni Mitchell album)", extract: "Blue is the fourth studio album." }] } })],
    ]);

  it("rejects another artist's album whose title only starts the same", async () => {
    const f = search([{ title: "Blue Lines", description: "1991 studio album by Massive Attack" }]);
    expect(await findArticle("Joni Mitchell", "Blue", f)).toBeNull();
  });

  it("rejects a same-titled album by someone else", async () => {
    const f = search([{ title: "Blue (Weezer album)", description: "1994 studio album by Weezer" }]);
    expect(await findArticle("Joni Mitchell", "Blue", f)).toBeNull();
  });

  it("accepts the album page with the artist in its description", async () => {
    const f = search([
      { title: "Blue Lines", description: "1991 studio album by Massive Attack" },
      { title: "Blue (Joni Mitchell album)", description: "1971 studio album by Joni Mitchell" },
    ]);
    expect((await findArticle("Joni Mitchell", "Blue", f))?.title).toBe("Blue (Joni Mitchell album)");
  });
});

describe("model output limits", () => {
  const article = "Heaven or Las Vegas is the sixth studio album by the Scottish band Cocteau Twins, released on 17 September 1990 by 4AD. The album was recorded in the band's own studio.";
  it("rejects quotes shorter than 40 characters", () => {
    expect(keepGrounded([{ text: "x", quote: "the" }], article)).toEqual([]);
  });
  it("drops facts longer than 300 characters", () => {
    const quote = "Heaven or Las Vegas is the sixth studio album by the Scottish band Cocteau Twins";
    expect(keepGrounded([{ text: "a".repeat(301), quote }], article)).toEqual([]);
  });
  it("drops recommendations with a reason longer than 200 characters", () => {
    const cands = [{ artist: "Lush", title: "Spooky" }];
    expect(keepCandidates([{ artist: "Lush", title: "Spooky", why: "w".repeat(201) }], cands)).toEqual([]);
  });
});
