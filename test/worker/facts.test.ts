import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { fromNumbered, splitSentences } from "../../worker/facts";
import { cleanArticle } from "../../worker/wikipedia";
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
// The model answers with sentence numbers; [1] is the article's first sentence (realQuote).
const fakeLlm = (facts: { text: string; sentence: number }[] | null, usd = 0.001): Llm & { calls: number; prompt: string } => {
  const llm = {
    calls: 0,
    prompt: "",
    async parse(_s: unknown, _sys: string, user: string) { llm.calls++; llm.prompt = user; return { data: facts ? { facts } : null, usd } as never; },
  };
  return llm;
};

const spent = async (env: ReturnType<typeof fakeEnv>) =>
  Number(await env.KV.get(`spend:${new Date().toISOString().slice(0, 10)}`));
const url = "/api/facts?artist=Cocteau%20Twins&title=Heaven%20Or%20Las%20Vegas";

describe("splitSentences", () => {
  const sentences = splitSentences(cleanArticle(ARTICLE));

  it("numbers whole sentences, each found word for word in the article", () => {
    expect(sentences[0]).toBe(realQuote);
    const flat = ARTICLE.replace(/\s+/g, " ");
    for (const s of sentences) expect(flat).toContain(s);
  });

  it("leaves out headings and fragments under 40 characters", () => {
    expect(sentences.some((s) => s.startsWith("="))).toBe(false);
    expect(sentences.every((s) => s.length >= 40)).toBe(true);
  });

  it("does not split inside a quotation", () => {
    const text = 'The lines "It\'s in the trees! It\'s coming!" from the title track are sampled from a 1957 film. Next one here.';
    expect(splitSentences(text)[0]).toBe('The lines "It\'s in the trees! It\'s coming!" from the title track are sampled from a 1957 film.');
  });

  it("does not split after abbreviations, initials or numbers", () => {
    const [first] = splitSentences("It reached No. 7 on the U.K. Albums Chart and Mr. Guthrie produced it in St. Albans. Then it fell away.");
    expect(first).toBe("It reached No. 7 on the U.K. Albums Chart and Mr. Guthrie produced it in St. Albans.");
  });
});

describe("fromNumbered", () => {
  const sentences = ["First sentence of the article, long enough to count.", "Second sentence of the article, long enough as well."];
  it("turns sentence numbers into exact quotes", () => {
    expect(fromNumbered([{ text: "A fact.", sentence: 2 }], sentences)).toEqual([{ text: "A fact.", quote: sentences[1] }]);
  });
  it("drops numbers out of range, repeated sentences, and empty or over-long facts", () => {
    const kept = fromNumbered([
      { text: "Zero.", sentence: 0 }, { text: "Three.", sentence: 3 }, { text: "One.", sentence: 1 },
      { text: "One again.", sentence: 1 }, { text: " ", sentence: 2 }, { text: "x".repeat(301), sentence: 2 },
    ], sentences);
    expect(kept).toEqual([{ text: "One.", quote: sentences[0] }]);
  });
});

describe("GET /api/facts", () => {
  it("returns facts quoting the numbered sentences, with the Wikipedia source", async () => {
    const llm = fakeLlm([
      { text: "Sixth album.", sentence: 1 },
      { text: "Made up.", sentence: 9999 },
    ]);
    const env = fakeEnv();
    const res = await createApp({ fetch: wiki(), llm: () => llm }).request(url, {}, env);
    const body = (await res.json()) as { status: string; data: FactsData };
    expect(body.status).toBe("ok");
    expect(body.data.facts).toEqual([{ text: "Sixth album.", quote: realQuote }]);
    expect(body.data.source).toEqual({ title: "Heaven or Las Vegas", url: "https://en.wikipedia.org/wiki/Heaven_or_Las_Vegas" });
    // The model sees numbered prose only: no list sections.
    expect(llm.prompt).toContain(`[1] ${realQuote}`);
    expect(llm.prompt).not.toContain("Track listing");
    // The call cost $0.001, more than the $0.0005 reserved before it: the real cost is what counts.
    expect(await spent(env)).toBeCloseTo(0.001, 9);
  });

  it("books the reservation when the call cost less than it", async () => {
    const env = fakeEnv();
    await createApp({ fetch: wiki(), llm: () => fakeLlm([{ text: "Sixth album.", sentence: 1 }], 0.0001) }).request(url, {}, env);
    expect(await spent(env)).toBeCloseTo(0.0005, 9);
  });


  it("serves the second request from KV", async () => {
    const llm = fakeLlm([{ text: "Sixth album.", sentence: 1 }]);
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
    const llm = fakeLlm([{ text: "x", sentence: 1 }]);
    const res = await createApp({ fetch: wiki(), llm: () => llm }).request(url, {}, env);
    expect(await res.json()).toEqual({ status: "capped" });
    expect(llm.calls).toBe(0);
  });
});
