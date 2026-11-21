import { Hono } from "hono";
import { albumKey } from "../shared/normalize";
import type { Details, FactsData, Rec, Section } from "../shared/types";
import { addSpend, underCap } from "./budget";
import { cached } from "./cache";
import { getDetails } from "./discogs";
import type { Env } from "./env";
import { buildFacts } from "./facts";
import { findCoverArt } from "./coverart";
import { earliestLabel, findReleaseGroup, firstYear } from "./musicbrainz";
import type { FetchFn } from "./http";
import { findDeezerCover, searchDeezer, deezerAlbum, deezerAlbumUrl, deezerLabel, findDeezerUrl } from "./deezer";
import { findAppleMusicUrl, findArtwork } from "./itunes";
import { anthropicLlm, type Llm } from "./llm";
import { getCandidates, rankRecs } from "./recs";
import { shareRoutes } from "./shareRoutes";
import { findArticle } from "./wikipedia";
import { registerSyncRoutes } from "./syncRoutes";

const DAY = 24 * 60 * 60;
// Reserved before every model call, so a failed counter write means "no call", never "free call".
// A typical Haiku 5.5 facts or recs call costs $0.0003–0.0005; when a call costs more than the reservation,
// the difference is booked after it (settle), so the cap counts max(real cost, reservation).
const RESERVE_USD = 0.0005;

export interface Deps {
  fetch?: FetchFn;
  llm?: (env: Env) => Llm;
  /** The clock for sync codes (tests move it). */
  now?: () => Date;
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
  app.route("/api/shares", shareRoutes());
  registerSyncRoutes(app, deps.now);

  /**
   * 20 uncached lookups a minute per visitor (cached answers are free and never limited).
   * Without the binding (local dev) there is no limit; production config always binds it.
   */
  async function overLimit(env: Env, ip: string | undefined, limiter = env.RATE_LIMITER): Promise<boolean> {
    if (!limiter) return false;
    const { success } = await limiter.limit({ key: ip ?? "anon" });
    return !success;
  }

  /** Reserves spend for one model call; false when over the cap or the counter can't be written. */
  async function reserve(kv: KVNamespace, env: Env): Promise<boolean> {
    try {
      if (!(await underCap(kv, env))) return false;
      await addSpend(kv, RESERVE_USD);
      return true;
    } catch {
      return false;
    }
  }

  /** Books what a call cost beyond its reservation. A failed write here is tolerated: the reservation stands. */
  async function settle(kv: KVNamespace, usd: number): Promise<void> {
    if (usd <= RESERVE_USD) return;
    try { await addSpend(kv, usd - RESERVE_USD); } catch { /* KV write limit: the reservation is still counted */ }
  }

  // Where to listen: the album's own Apple Music and Deezer pages. Stored only when both lookups answered and
  // one found something, like covers: a miss or a failure is retried next time rather than costing a KV write.
  app.get("/api/listen", async (c) => {
    const artist = c.req.query("artist") ?? "";
    const title = c.req.query("title") ?? "";
    if (!artist || !title) return c.json({ apple: null, deezer: null }, 400);
    const deezerId = c.req.query("deezerId") ?? "";
    const key = `listen:${albumKey(artist, title)}`;
    try {
      const hit = await c.env.KV.get<{ apple: string | null; deezer: string | null }>(key, "json");
      if (hit) return c.json(hit);
    } catch { /* KV unavailable: look it up */ }
    if (await overLimit(c.env, c.req.header("cf-connecting-ip"), c.env.COVER_LIMITER)) return c.json({ apple: null, deezer: null }, 429);
    const [apple, deezer] = await Promise.allSettled([
      findAppleMusicUrl(artist, title, fetchFn),
      /^\d{1,15}$/.test(deezerId) ? Promise.resolve(deezerAlbumUrl(deezerId)) : findDeezerUrl(artist, title, fetchFn),
    ]);
    const links = {
      apple: apple.status === "fulfilled" ? apple.value : null,
      deezer: deezer.status === "fulfilled" ? deezer.value : null,
    };
    const answered = apple.status === "fulfilled" && deezer.status === "fulfilled";
    if (answered && (links.apple || links.deezer)) {
      try { await c.env.KV.put(key, JSON.stringify(links), { expirationTtl: 30 * DAY }); } catch { /* next time */ }
    }
    return c.json(links);
  });

  // Cover for one album: Deezer, then iTunes, then the Cover Art Archive. Only hits are stored, misses would spend KV writes.
  app.get("/api/cover", async (c) => {
    const artist = c.req.query("artist") ?? "";
    const title = c.req.query("title") ?? "";
    if (!artist || !title) return c.json({ url: null }, 400);
    const key = `cover:${albumKey(artist, title)}`;
    try {
      const hit = await c.env.KV.get<{ url: string }>(key, "json");
      if (hit) return c.json(hit);
      if (await overLimit(c.env, c.req.header("cf-connecting-ip"), c.env.COVER_LIMITER)) return c.json({ url: null }, 429);
      const url = (await findDeezerCover(artist, title, fetchFn)) ?? (await findArtwork(artist, title, fetchFn))
        ?? (await findCoverArt(artist, title, fetchFn));
      if (url) await c.env.KV.put(key, JSON.stringify({ url }), { expirationTtl: 30 * DAY });
      return c.json({ url });
    } catch {
      return c.json({ url: null }, 502);
    }
  });

  // Original release year (MusicBrainz) and, when asked, a label: for records added without Discogs details,
  // and for reissues whose pressing year isn't the album's. Hits are cached; MusicBrainz allows ~1 request a second.
  app.get("/api/meta", async (c) => {
    const artist = c.req.query("artist") ?? "";
    const title = c.req.query("title") ?? "";
    if (!artist || !title) return c.json({ originalYear: null, label: null }, 400);
    const wantLabel = c.req.query("label") === "1";
    const deezerId = Number(c.req.query("deezer"));
    const key = `meta:${albumKey(artist, title)}`;
    type Meta = { originalYear: number | null; label: string | null; labelAsked?: boolean; groupId?: string };
    try {
      let meta = await c.env.KV.get<Meta>(key, "json");
      if (meta && (!wantLabel || meta.labelAsked)) return c.json({ originalYear: meta.originalYear, label: meta.label });
      if (await overLimit(c.env, c.req.header("cf-connecting-ip"), c.env.COVER_LIMITER)) return c.json({ originalYear: null, label: null }, 429);
      if (!meta) {
        const group = await findReleaseGroup(artist, title, fetchFn);
        meta = { originalYear: firstYear(group), label: null, ...(group ? { groupId: group.id } : {}) };
      }
      if (wantLabel) {
        meta.label = Number.isInteger(deezerId) && deezerId > 0 ? await deezerLabel(deezerId, fetchFn)
          : meta.groupId ? await earliestLabel(meta.groupId, fetchFn) : null;
        meta.labelAsked = true;
      }
      if (meta.originalYear !== null || meta.label !== null) await c.env.KV.put(key, JSON.stringify(meta), { expirationTtl: 30 * DAY });
      return c.json({ originalYear: meta.originalYear, label: meta.label });
    } catch {
      return c.json({ originalYear: null, label: null }, 502);
    }
  });

  // One Deezer album, for a suggestion's page opened by link or reload (a tap passes the album along instead).
  app.get("/api/album/:deezerId", async (c) => {
    const id = Number(c.req.param("deezerId"));
    if (!/^\d{1,15}$/.test(c.req.param("deezerId")) || !Number.isInteger(id)) return c.json({ album: null }, 400);
    if (await overLimit(c.env, c.req.header("cf-connecting-ip"), c.env.COVER_LIMITER)) return c.json({ album: null }, 429);
    try {
      const album = await deezerAlbum(id, fetchFn);
      return album ? c.json({ album }) : c.json({ album: null }, 404);
    } catch {
      return c.json({ album: null }, 502);
    }
  });

  app.get("/api/search", async (c) => {
    const q = (c.req.query("q") ?? "").trim();
    if (q.length < 2) return c.json({ albums: [] }, 400);
    if (await overLimit(c.env, c.req.header("cf-connecting-ip"), c.env.COVER_LIMITER)) return c.json({ albums: [] }, 429);
    try {
      return c.json({ albums: await searchDeezer(q, fetchFn) });
    } catch {
      return c.json({ albums: [] }, 502);
    }
  });

  app.get("/api/details/:releaseId", async (c) => {
    const id = Number(c.req.param("releaseId"));
    if (!Number.isInteger(id) || id <= 0) return c.json({ status: "error" }, 400);
    try {
      const hit = await c.env.KV.get<Section<Details>>(`details:${id}`, "json");
      if (hit) return c.json(hit);
      if (await overLimit(c.env, c.req.header("cf-connecting-ip"))) return c.json({ status: "error" }, 429);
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
    if (await overLimit(c.env, c.req.header("cf-connecting-ip"))) return c.json({ status: "error" }, 429);
    try {
      const article = await findArticle(artist, title, fetchFn);
      if (!article) return c.json(await writeSection<FactsData>(kv, key, { status: "empty" }));
      if (!(await reserve(kv, c.env))) return c.json({ status: "capped" } satisfies Section<FactsData>);
      const { facts, usd } = await buildFacts(article, llmFor(c.env));
      await settle(kv, usd);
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
    if (await overLimit(c.env, c.req.header("cf-connecting-ip"))) return c.json({ status: "error" }, 429);
    try {
      const candidates = await getCandidates(artist, fetchFn);
      if (!candidates.length) return c.json(await writeSection<{ recs: Rec[] }>(kv, key, { status: "empty" }));
      if (!(await reserve(kv, c.env))) return c.json({ status: "capped" } satisfies Section<{ recs: Rec[] }>);
      const { recs, usd } = await rankRecs({ artist, title }, candidates, llmFor(c.env));
      await settle(kv, usd);
      const section: Section<{ recs: Rec[] }> = recs.length ? { status: "ok", data: { recs } } : { status: "empty" };
      return c.json(await writeSection(kv, key, section));
    } catch {
      return c.json({ status: "error" } satisfies Section<{ recs: Rec[] }>);
    }
  });

  return app;
}

export default createApp();
