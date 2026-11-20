# Vinyl Shelf

A minimal vinyl shelf for your record collection. Import a Discogs CSV (or add albums by search), see real
covers as spines or a grid, and open any record for sourced fun facts and 3–5 albums you don't own yet.

- Front end: Vite + React. The collection lives in the visitor's browser (IndexedDB), no accounts.
- API: Hono on a Cloudflare Worker (`worker/`), cached per album in Workers KV.
- Covers and search: Deezer (through the Worker), iTunes as a fallback. Fun facts: Wikipedia + Claude Haiku 5.5,
  kept only when their quote is really in the article. Recommendations: Deezer's related artists (no key needed), ranked by Haiku;
  Last.fm's similar artists are the fallback when a `LASTFM_API_KEY` is set.

Design: `docs/superpowers/specs/2026-11-19-vinyl-shelf-design.md`. Plan: `docs/superpowers/plans/`.

## Run it locally

```bash
pnpm install
cp .dev.vars.example .dev.vars   # then fill in the keys below
pnpm dev                         # http://localhost:5173 — the Worker runs inside Vite
pnpm test                        # offline, no keys needed
pnpm typecheck
```

Without keys the site still works: covers and search need no keys; fun facts and recommendations need
`ANTHROPIC_API_KEY`, and show "Couldn't load this right now." without it.

## Keys (`.dev.vars` locally, Worker secrets in production)

| Name | Where to get it |
| --- | --- |
| `ANTHROPIC_API_KEY` | console.anthropic.com → create a **separate workspace** for this site, set its monthly spend limit (e.g. $5), create a key there. The limit is the hard cap. |
| `DISCOGS_TOKEN` | discogs.com → Settings → Developers → Generate new token. |
| `LASTFM_API_KEY` | Optional. last.fm/api/account/create. Used only when Deezer has no related artists or is down. |
| `DAILY_CAP_USD` | Optional soft cap per day, default `1`. Above it, new facts and recommendations wait until tomorrow. |

Cost: one facts call and one recommendations call per album, ever (cached for everyone), about $0.001 per album.

## Deploy to Cloudflare

1. Create a Cloudflare account, then `pnpm wrangler login`.
2. `pnpm wrangler kv namespace create KV` and paste the printed `id` into `wrangler.jsonc` (`REPLACE_WITH_KV_ID`).
3. Add the secrets:
   ```bash
   pnpm wrangler secret put ANTHROPIC_API_KEY
   pnpm wrangler secret put DISCOGS_TOKEN
   pnpm wrangler secret put LASTFM_API_KEY
   ```
4. `pnpm deploy` → the site is live on `vinyl-shelf.<your-subdomain>.workers.dev`.

The free Workers plan allows 100k requests/day and 1,000 KV writes/day (about 3 writes per new album).
Switch to Workers Paid ($5/month) if the site gets traffic.

## Your own domain

1. Cloudflare dashboard → Domain Registration → Register Domains, buy the name (sold at cost).
2. Workers & Pages → `vinyl-shelf` → Settings → Domains & Routes → Add → Custom domain → your domain.

## Before going public: check the sources' terms

- **Discogs API terms**: attribution ("Data provided by Discogs") and caching limits. The site uses Discogs only for
  genres/styles/release date, never images; the footer credits Discogs.
- **Last.fm API terms**: non-commercial use and attribution.
- **Apple iTunes Search API**: artwork may be shown to promote the album; check the current terms.
- **Deezer API**: free, attribution expected, restrictions on commercial use; covers are shown, not re-hosted.
- **Wikipedia**: facts link to the article (CC BY-SA).
