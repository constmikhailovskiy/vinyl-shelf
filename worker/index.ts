import { Hono } from "hono";
import { albumKey } from "../shared/normalize";
import { cached } from "./cache";
import type { Env } from "./env";
import { findArtwork } from "./itunes";

const DAY = 24 * 60 * 60;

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
      url: await findArtwork(artist, title),
    }));
    return c.json(hit ?? { url: null });
  } catch {
    return c.json({ url: null }, 502);
  }
});

export default app;
