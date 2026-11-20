import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { keepGrounded } from "../../worker/facts";
import { createApp } from "../../worker/index";
import type { Llm } from "../../worker/llm";
import { fakeEnv, routeFetch } from "./fakes";
import type { FactsData } from "../../shared/types";

const fx = (n: string) => readFileSync(`test/fixtures/${n}`, "utf8");
const ARTICLE = JSON.parse(fx("wiki-extract-heaven.json")).query.pages[0].extract as string;
const wiki = () =>
  routeFetch([
    [/rest\.php\/v1\/search\/page/, () => new Response(fx("wiki-search-heaven.json"))],
    [/action=query/, () => new Response(fx("wiki-extract-heaven.json"))],
  ]);

const realQuote = "Heaven or Las Vegas is the sixth studio album by the Scottish band Cocteau Twins, released on 17 September 1990 by 4AD.";
const fakeLlm = (facts: { text: string; quote: string }[] | null, usd = 0.001): Llm & { calls: number } => {
  const llm = { calls: 0, async parse() { llm.calls++; return { data: facts ? { facts } : null, usd } as never; } };
  return llm;
};

const spent = async (env: ReturnType<typeof fakeEnv>) =>
  Number(await env.KV.get(`spend:${new Date().toISOString().slice(0, 10)}`));
const url = "/api/facts?artist=Cocteau%20Twins&title=Heaven%20Or%20Las%20Vegas";

describe("keepGrounded", () => {
  it("drops facts whose quote is not in the article", () => {
    const kept = keepGrounded([{ text: "a", quote: realQuote }, { text: "b", quote: "Invented sentence." }], ARTICLE);
    expect(kept.map((f) => f.text)).toEqual(["a"]);
  });
  it("tolerates whitespace differences", () => {
    const q = realQuote.replace("sixth studio", "sixth   studio");
    expect(keepGrounded([{ text: "a", quote: q }], ARTICLE)).toHaveLength(1);
  });
});

describe("GET /api/facts", () => {
  it("returns only grounded facts with the Wikipedia source", async () => {
    const llm = fakeLlm([
      { text: "Sixth album.", quote: realQuote },
      { text: "Made up.", quote: "This sentence is not in the article." },
    ]);
    const env = fakeEnv();
    const res = await createApp({ fetch: wiki(), llm: () => llm }).request(url, {}, env);
    const body = (await res.json()) as { status: string; data: FactsData };
    expect(body.status).toBe("ok");
    expect(body.data.facts).toEqual([{ text: "Sixth album.", quote: realQuote }]);
    expect(body.data.source).toEqual({ title: "Heaven or Las Vegas", url: "https://en.wikipedia.org/wiki/Heaven_or_Las_Vegas" });
    // The call cost $0.001, more than the $0.0005 reserved before it: the real cost is what counts.
    expect(await spent(env)).toBeCloseTo(0.001, 9);
  });

  it("books the reservation when the call cost less than it", async () => {
    const env = fakeEnv();
    await createApp({ fetch: wiki(), llm: () => fakeLlm([{ text: "Sixth album.", quote: realQuote }], 0.0001) }).request(url, {}, env);
    expect(await spent(env)).toBeCloseTo(0.0005, 9);
  });


  it("serves the second request from KV", async () => {
    const llm = fakeLlm([{ text: "Sixth album.", quote: realQuote }]);
    const env = fakeEnv();
    const app = createApp({ fetch: wiki(), llm: () => llm });
    await app.request(url, {}, env);
    await app.request(url, {}, env);
    expect(llm.calls).toBe(1);
  });

  it("is empty when the model returns nothing usable", async () => {
    const res = await createApp({ fetch: wiki(), llm: () => fakeLlm(null) }).request(url, {}, fakeEnv());
    expect(await res.json()).toEqual({ status: "empty" });
  });

  it("is empty when Wikipedia has no album article", async () => {
    const fetchFn = routeFetch([[/rest\.php/, () => new Response(JSON.stringify({ pages: [{ key: "X", title: "X", description: "Scottish rock band" }] }))]]);
    const res = await createApp({ fetch: fetchFn, llm: () => fakeLlm([]) }).request(url, {}, fakeEnv());
    expect(await res.json()).toEqual({ status: "empty" });
  });

  it("reports an error and caches nothing when Wikipedia is down", async () => {
    const env = fakeEnv();
    const fetchFn = routeFetch([[/wikipedia/, () => { throw new Error("down"); }]]);
    const res = await createApp({ fetch: fetchFn, llm: () => fakeLlm([]) }).request(url, {}, env);
    expect(await res.json()).toEqual({ status: "error" });
    expect([...env.KV.data.keys()].filter((k) => k.startsWith("facts:"))).toEqual([]);
  });

  it("is capped without calling the model once the daily cap is spent", async () => {
    const env = fakeEnv();
    await env.KV.put(`spend:${new Date().toISOString().slice(0, 10)}`, "5");
    const llm = fakeLlm([{ text: "x", quote: realQuote }]);
    const res = await createApp({ fetch: wiki(), llm: () => llm }).request(url, {}, env);
    expect(await res.json()).toEqual({ status: "capped" });
    expect(llm.calls).toBe(0);
  });
});
