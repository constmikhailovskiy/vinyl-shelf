# Reshelved

A record shelf for your vinyl collection, filed your way. Import a Discogs CSV (or add albums by search), see real
covers as spines or a grid, and open any record for sourced fun facts and 3–5 albums you don't own yet.

- Front end: Vite + React. The collection lives in the visitor's browser (IndexedDB), no accounts.
- API: Hono on a Cloudflare Worker (`worker/`), cached per album in Workers KV.
- Covers and search: Deezer (through the Worker), iTunes as a fallback. Fun facts: Wikipedia + Claude Haiku 5.5,
  kept only when their quote is really in the article. Recommendations: Deezer's related artists (no key needed), ranked by Haiku.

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
| `DAILY_CAP_USD` | Optional soft cap per day, default `1`. Above it, new facts and recommendations wait until tomorrow. |

Cost: one facts call and one recommendations call per album, ever (cached for everyone), about $0.001 per album.

## Deploy to Cloudflare

1. Create a Cloudflare account, then `pnpm wrangler login`.
2. The KV namespace already exists (its id is in `wrangler.jsonc`). On a new account, run
   `pnpm wrangler kv namespace create KV` and replace that id.
3. `pnpm deploy` → the site is live on `vinyl-shelf.<your-subdomain>.workers.dev`.
4. Add the secrets (each asks for the value; it never goes into git):
   ```bash
   pnpm wrangler secret put ANTHROPIC_API_KEY
   pnpm wrangler secret put DISCOGS_TOKEN
   ```
   Optional plain-text variables (dashboard → Worker → Settings → Variables and Secrets): `DAILY_CAP_USD` (default 1),
   `SHARE_WRITES_PER_DAY` (default 100).
5. Deploy on every push: dashboard → Workers & Pages → `vinyl-shelf` → Settings → Build → Connect → GitHub, branch
   `main`, build command `pnpm build`, deploy command `pnpm wrangler deploy`, root directory `/`.

The free Workers plan allows 100k requests/day and 1,000 KV writes/day (about 3 writes per new album).
Switch to Workers Paid ($5/month) if the site gets traffic.

## Your own domain

The site's domain is `reshelved.space`, attached to the Worker `vinyl-shelf` (an internal name visitors never see).

1. Cloudflare dashboard → Domain Registration → Register Domains, buy the name (sold at cost).
2. Workers & Pages → `vinyl-shelf` → Settings → Domains & Routes → Add → Custom domain → your domain.

## Before going public: check the sources' terms

- **Discogs API terms**: attribution ("Data provided by Discogs") and caching limits. The site uses Discogs only for
  genres/styles/release date, never images; the footer credits Discogs.
- **Apple iTunes Search API**: artwork may be shown to promote the album; check the current terms.
- **Deezer API**: free, attribution expected, restrictions on commercial use; covers are shown, not re-hosted.
- **Wikipedia**: facts link to the article (CC BY-SA).
