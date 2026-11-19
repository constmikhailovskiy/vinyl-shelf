import { Hono } from "hono";
import { albumKey } from "../shared/normalize";
import type { Details, FactsData, Rec, Section } from "../shared/types";
import { addSpend, underCap } from "./budget";
import { cached } from "./cache";
import { getDetails } from "./discogs";
import type { Env } from "./env";
import { buildFacts } from "./facts";
import type { FetchFn } from "./http";
import { findArtwork } from "./itunes";
import { anthropicLlm, type Llm } from "./llm";
import { getCandidates, rankRecs } from "./recs";
import { findArticle } from "./wikipedia";

const DAY = 24 * 60 * 60;

export interface Deps {
  fetch?: FetchFn;
  llm?: (env: Env) => Llm;
}

async function readSection<T>(kv: KVNamespace, key: string): Promise<Section<T> | null> {
  return kv.get<Section<T>>(key, "json");
}

async function writeSection<T>(kv: KVNamespace, key: string, s: Section<T>): Promise<Section<T>> {
  // Only answers are cached: "ok" for 90 days, "empty" for 7; errors and "capped" never.
  if (s.status === "ok") await kv.put(key, JSON.stringify(s), { expirationTtl: 90 * DAY });
  if (s.status === "empty") await kv.put(key, JSON.stringify(s), { expirationTtl: 7 * DAY });
  return s;
}

export function createApp(deps: Deps = {}) {
  const fetchFn: FetchFn = deps.fetch ?? ((input, init) => fetch(input, init));
  const llmFor = deps.llm ?? ((env: Env) => anthropicLlm(env.ANTHROPIC_API_KEY));
  const app = new Hono<{ Bindings: Env }>();

  app.get("/api/health", (c) => c.json({ ok: true }));

  // Model-backed routes: 20 requests a minute per visitor when the Workers rate limiter is bound.
  for (const path of ["/api/facts", "/api/recs"]) {
    app.use(path, async (c, next) => {
      const limiter = c.env.RATE_LIMITER;
      if (limiter) {
        const ip = c.req.header("cf-connecting-ip") ?? "anon";
        const { success } = await limiter.limit({ key: ip });
        if (!success) return c.json({ status: "error" }, 429);
      }
      await next();
    });
  }

  app.get("/api/itunes", async (c) => {
    const artist = c.req.query("artist") ?? "";
    const title = c.req.query("title") ?? "";
    if (!artist || !title) return c.json({ url: null }, 400);
    try {
      const hit = await cached(c.env.KV, `itunes:${albumKey(artist, title)}`, 30 * DAY, async () => ({
        url: await findArtwork(artist, title, fetchFn),
      }));
      return c.json(hit ?? { url: null });
    } catch {
      return c.json({ url: null }, 502);
    }
  });

  app.get("/api/details/:releaseId", async (c) => {
    const id = Number(c.req.param("releaseId"));
    if (!Number.isInteger(id) || id <= 0) return c.json({ status: "error" }, 400);
    try {
      const section = await cached<Section<Details>>(c.env.KV, `details:${id}`, 30 * DAY, async () => {
        const d = await getDetails(id, c.env.DISCOGS_TOKEN, fetchFn);
        return d ? { status: "ok", data: d } : { status: "empty" };
      });
      return c.json(section ?? { status: "empty" });
    } catch {
      return c.json({ status: "error" } satisfies Section<Details>);
    }
  });

  app.get("/api/facts", async (c) => {
    const artist = c.req.query("artist") ?? "";
    const title = c.req.query("title") ?? "";
    if (!artist || !title) return c.json({ status: "error" }, 400);
    const kv = c.env.KV;
    const key = `facts:${albumKey(artist, title)}`;
    const hit = await readSection<FactsData>(kv, key);
    if (hit) return c.json(hit);
    try {
      const article = await findArticle(artist, title, fetchFn);
      if (!article) return c.json(await writeSection<FactsData>(kv, key, { status: "empty" }));
      if (!(await underCap(kv, c.env))) return c.json({ status: "capped" } satisfies Section<FactsData>);
      const { facts, usd } = await buildFacts(article, llmFor(c.env));
      await addSpend(kv, usd);
      const section: Section<FactsData> = facts.length
        ? { status: "ok", data: { facts, source: { title: article.title, url: article.url } } }
        : { status: "empty" };
      return c.json(await writeSection(kv, key, section));
    } catch {
      return c.json({ status: "error" } satisfies Section<FactsData>);
    }
  });

  app.get("/api/recs", async (c) => {
    const artist = c.req.query("artist") ?? "";
    const title = c.req.query("title") ?? "";
    if (!artist || !title) return c.json({ status: "error" }, 400);
    const kv = c.env.KV;
    const key = `recs:${albumKey(artist, title)}`;
    const hit = await readSection<{ recs: Rec[] }>(kv, key);
    if (hit) return c.json(hit);
    try {
      const candidates = await getCandidates(artist, c.env.LASTFM_API_KEY, fetchFn);
      if (!candidates.length) return c.json(await writeSection<{ recs: Rec[] }>(kv, key, { status: "empty" }));
      if (!(await underCap(kv, c.env))) return c.json({ status: "capped" } satisfies Section<{ recs: Rec[] }>);
      const { recs, usd } = await rankRecs({ artist, title }, candidates, llmFor(c.env));
      await addSpend(kv, usd);
      const section: Section<{ recs: Rec[] }> = recs.length ? { status: "ok", data: { recs } } : { status: "empty" };
      return c.json(await writeSection(kv, key, section));
    } catch {
      return c.json({ status: "error" } satisfies Section<{ recs: Rec[] }>);
    }
  });

  return app;
}

export default createApp();
