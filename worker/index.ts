import { Hono } from "hono";
import type { Env } from "./env";
import { findArtwork } from "./itunes";

const app = new Hono<{ Bindings: Env }>();

app.get("/api/health", (c) => c.json({ ok: true }));

app.get("/api/itunes", async (c) => {
  const artist = c.req.query("artist") ?? "";
  const title = c.req.query("title") ?? "";
  if (!artist || !title) return c.json({ url: null }, 400);
  try {
    return c.json({ url: await findArtwork(artist, title) });
  } catch {
    return c.json({ url: null }, 502);
  }
});

export default app;
