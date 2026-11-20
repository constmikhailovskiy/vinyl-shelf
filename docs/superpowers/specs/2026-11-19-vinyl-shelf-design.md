# Vinyl Shelf — design

Date: 2026-11-19 · Status: ready for approval (visual direction settled)

## Intent

A public website where anyone turns their record collection into a minimal, stylish vinyl shelf with real
album covers. Clicking a record shows its cover large, and below it: album details, a few sourced fun facts,
and 3–5 albums with a similar vibe that the visitor does **not** own. It starts on localhost, then goes live on
a real host with a domain the owner buys.

The first visitor is the owner (Discogs collection of 150 LPs, `drwhyonearth-collection-20261119-2024.csv`), but
the site is built for anyone: import a Discogs CSV, or build a shelf from scratch through search.

## Goals

- First screen: one clear action, **Import from Discogs CSV**, with a secondary **Start from scratch (search)**.
- The shelf: real covers, sort by label / artist / year / date added.
- Record view: big cover; details (artist, title, year, label, catalog no., format, genres/styles; no
  tracklist — owner's call);
  3–4 fun facts, each with a source link; 3–5 recommendations outside the collection, each with a cover, one line
  on why it fits, and a link out (MusicBrainz / Discogs).
- Search: find any album and add it to the shelf; remove albums.
- Look: minimal, with unexpected **sans-serif** display fonts for titles. Designed with Claude Design (mockups
  first), then built.

## Non-goals (for v1)

- Accounts, sync across devices, sharing a shelf by link (the collection lives in the visitor's browser).
  Sharing by link confirmed as later, not v1 (owner, 2026-11-19).
- Discogs OAuth / live sync with a Discogs account (CSV import only).
- Prices, marketplace data, playback/streaming.

## Anti-goals (a failure even if it works)

- Invented facts or recommendations of albums that do not exist. Every fact links to its source and its quote
  is checked against the source text in code; every recommendation comes from a real candidate list.
- Recommending something already on the visitor's shelf.
- A public endpoint anyone can use to run up the Anthropic bill.
- A shelf that sits grey for minutes after import, or a cluttered, template-looking UI.

## Constraints

- MusicBrainz: ~1 request/second **per IP**. Discogs API: 60 requests/minute per token, shared by all visitors
  if called from the server.
- Cloudflare Workers free plan: 100k requests/day, **50 subrequests per request**, 10 ms CPU per request;
  KV free: 100k reads/day, **1,000 writes/day**. Workers Paid ($5/month) lifts these if the site gets traffic.
- Discogs artist names carry disambiguation suffixes (`Destroyer (4)`, `La Femme (4)`, `Hope (38)`): strip
  `\s\(\d+\)$` for display and for searching other sources.
- The CSV has quoted fields with commas, several catalog numbers/labels per row, and stray spaces in titles.
- Secrets (`ANTHROPIC_API_KEY`, `DISCOGS_TOKEN`, `LASTFM_API_KEY`) only on the server, never in the browser or git.
- Source terms are checked before launch (task in the plan): Discogs API terms on image display/caching and
  attribution ("Data provided by Discogs"), Last.fm API terms, Apple's iTunes Search API terms.

## Approaches considered

1. **Vite + React front end, Hono API on Cloudflare Workers (chosen).** API hides keys, caches each album's
   AI output once for all visitors, hosting free to start, domain at cost through Cloudflare Registrar. Hono is
   already familiar from the relocation-platform repo.
2. Next.js on Vercel: same features, one framework; caching and usage limits less generous for a public app,
   domains slightly pricier.
3. Static site with keyless sources only: no server or bills, but facts become plain Wikipedia excerpts and
   recommendations are artist-level, weakening the record view.

The owner picked 1.

## Architecture

The split follows the rate limits: **keyless sources are called from the browser** (limits then apply per
visitor, not to the whole site), **keyed sources and the model only from the Worker**.

```
browser (Vite + React SPA)
  ├─ collection + resolved covers in IndexedDB; CSV parsed in the browser
  ├─ direct, keyless: MusicBrainz (1 req/s queue), Cover Art Archive, iTunes Search, Wikipedia
  └─ /api/*  ──►  Cloudflare Worker (Hono)
                    ├─ KV: facts:{key}, recs:{key}, discogs:{release_id}
                    └─ keyed: Discogs (details only), Last.fm, Anthropic
```

One repo, one deploy: the Worker serves the built SPA as static assets and the API under `/api`. Local dev with
`@cloudflare/vite-plugin`, so localhost runs the Worker in workerd like production.

### Album identity

- From CSV: `discogs:{release_id}`. From search: `mb-rg:{release-group mbid}`.
- Every album also gets a normalized `artist|title` key (lowercased, diacritics folded, Discogs suffix stripped,
  punctuation removed) used to exclude owned albums from recommendations.

### Covers (changed 2026-11-19: Deezer replaced MusicBrainz, which was often 10–15 s or "busy")

Covers and search go through the Worker: `/api/cover` (Deezer, then iTunes; hits cached in KV) and
`/api/search` (Deezer). The text below is the original MusicBrainz design, kept for history.

### Covers (browser, original)

Order per album: MusicBrainz lookup (CSV: by Discogs release URL relation; search: the release group) → Cover
Art Archive front 500px → iTunes artwork 600px by artist + title → typographic placeholder. Resolved cover URL
and dominant colour stored in IndexedDB, so a shelf resolves once per visitor. Discogs images are **not** used
until the terms check allows it.

**First import:** the shelf renders immediately from the CSV (typographic placeholders with artist/title and a
colour derived from the label), and covers fade in as the 1 req/s queue resolves them, nearest-to-viewport
first. 150 albums ≈ 2.5 minutes in the background; a small "fetching covers 63/150" counter shows progress.

### API (Worker)

| Route | Does |
| --- | --- |
| `GET /api/details/:release_id` | Discogs release (genres, styles, release date) for CSV albums; cached in KV. Search albums get the same from MusicBrainz in the browser instead. |
| `GET /api/facts?mbid=&artist=&title=` | Wikipedia article (via the MusicBrainz/Wikidata link the client sends, else Wikipedia search) → Claude Haiku returns 3–4 facts, each with an exact quote. Code keeps only facts whose quote is a substring of the article text. No article or no surviving facts → empty list, the section is hidden. Cached in KV. |
| `GET /api/recs?artist=&title=&mbid=` | Candidates: Last.fm `artist.getSimilar` (1 call) → `artist.getTopAlbums` for the top 6 similar artists (6 calls) → ~30 albums with names and mbids. Claude Haiku ranks the 10 best vibe matches with one line each; code drops any pick not in the candidate list. ~9 subrequests, under the 50 limit. Ranked list of 10 cached in KV. |

The browser then resolves covers for the recs (Cover Art Archive / iTunes) and shows the top 3–5 whose
`artist|title` key is not on its shelf and whose artist is not the viewed album's artist. "More" pages through
the same cached 10 — no second model call. If fewer than 3 survive, show what's left.

### Cost and abuse

- Claude Haiku 5.5 only. One facts call and one recs call per album, ever (KV); ≈ $0.001 per album.
- **Hard cap:** a dedicated Anthropic workspace with its own spend limit (the owner sets it, e.g. $5/month).
- Soft cap: daily counter in KV; past $1/day uncached facts/recs return "back tomorrow", rest of the site works.
- Per-IP rate limit on `/api/facts` and `/api/recs` (Workers rate-limiting binding; if unavailable on the free
  plan, a fixed-window counter in KV).
- KV writes ≈ 2–3 per new album: fine within 1,000/day at launch; Workers Paid if it grows.

## Interface

Reference mockups: Claude Design canvas "Vinyl Shelf" (https://claude.ai/artifact/PH5e7xNb5yRER9HPttEE1b),
**Round 3** row, palette Graphite & bone, font Space Grotesk. Rounds 1–2 are history.

**Header (every page).** The LP mark (solid disc, faint grooves, centre label in the accent, spindle hole, a
curved scratch with a small second nick) + "Vinyl Shelf"; nav Shelf · Add · About, current page underlined in
the accent. The mark appears only here and at the end of the landing headline (later: favicon, empty shelf).

**Landing.** "Your records" + large mark; one line of what it does; full-width hairline rows: **Import Discogs
CSV** (accent round arrow; file picker + drop zone) and **Start from scratch** (opens search); a 3-step strip
(Export from Discogs · Drop the file here · Pull a record).
Behind it, a dimmed home movie from a past that didn't quite happen (owner's direction, 2026-11-19): one of
seven loops picked at random per visit (since 2026-11-20: starling murmurations, a shorebird flock, water
lilies, a spinning record and two 1940s Soundies), each Public Domain or CC BY with author and licence in the
on-page credit (sources in `public/film/CREDITS.md`). Each loop is slowed to 65%, played forward then backwards, some shots
mirrored into symmetry, graded off-colour; in the browser: gate weave, flicker, grain, dust, a scratch, a
vignette and the readability veil. A credit line names the film. Still frame under `prefers-reduced-motion`.

**Shelf.** Title "Shelf" + count; **Spines / Grid** switch; sort pills (label · artist · year · added — fixed
as mocked, owner liked it: small uppercase mono pills, active one filled with the accent); find-or-add search.
- *Spines:* records as spines tinted from the cover's colour, all the same height, double/triple LPs thicker;
  artist (500) + title (400, 60%) set vertically; label divider cards when sorted by label; hover/focus pulls
  a record out face-forward; click opens it; a plank under each row with "from – to" caption.
- *Grid:* groups by the sort key (e.g. decades) with a heading + count; hairline cells; cover first, then
  artist, *title*, year · label, and the catalogue number in mono on the right.

**Record view.** Left column: back link, cover, details list (released, label, cat. no., format, style, on
shelf since), Remove from shelf. Right: artist, title (large); **Fun facts** (numbered rows, source link);
**Not on your shelf yet** (3–5 cover cards with one line on why). No tracklist. Esc / back returns to the shelf
at the same scroll position. Each record has its own URL (`/r/discogs-14941059`).

**Type.** Space Grotesk (UI and headings, sentence case, weights 400–500) + Space Mono (catalogue numbers,
counts, sort pills).

**Colour — Graphite & bone (chosen).** bg `#1C1B19`, text `#ECE7DD`, muted `#A39D92`, rules `#3A3834`, accent
(brass) `#D9C59A`, text on accent `#1C1B19`, divider cards `#252421`, plank `#4A4741`. Colour otherwise comes
from the covers. Dark only for v1.

**Direction after mockup rounds (2026-11-19, canvas "Vinyl Shelf", round 3).** Owner liked the round-2
grid (inspired by warp.net) and its type, but wanted less of a Warp look-alike. Round 3: Familjen Grotesk
in sentence case (no uppercase headings, no "●"/"↳" markers, no colour block in the header), DM Mono for
catalogue numbers and counts, 1px hairline rules, the owner's sort pills, and a **Spines / Grid** switch
on the shelf. Four palettes to choose from: Graphite & bone (default), Inner sleeve (light), Tape deck,
Oxblood. Anybody, the squashed widths and heavy display weights are dropped.

**Fonts (owner rejected Familjen Grotesk).** Label sites checked 2026-11-19: Warp — ABC Favorit (Dinamo,
paid); Dead Oceans — Nimbus Sans + Geist Mono; Ninja Tune — Franklin Gothic; Sacred Bones — Libre Franklin +
EB Garamond; Ghostly — Lars (paid); 4AD shop — Arial. Free pairings on the canvas (Tweaks › font): Space
Grotesk + Space Mono (default, nearest free relative of Favorit), Geist + Geist Mono, Libre Franklin + DM Mono.
Using real ABC Favorit needs a web licence bought from Dinamo by the owner and self-hosted font files.
**Chosen (owner, 2026-11-19): Space Grotesk + Space Mono.**

## Testing

- Vitest, offline: CSV parser against the owner's real export (quoted commas, multiple labels/catalog numbers,
  Discogs suffixes, trailing spaces); normalization and owned-album filtering; each adapter against recorded
  fixtures; facts quote-substring guard; recs candidate guard; spend cap and rate limit.
- One manual pass on localhost with the full 150-album CSV before deploying.

## Deploy

1. Local: `pnpm dev`, secrets in `.dev.vars` (gitignored).
2. Cloudflare: owner creates the account, `wrangler login`, KV namespace, secrets via `wrangler secret put`,
   `pnpm deploy` → `*.workers.dev` URL.
3. Domain: owner buys it in Cloudflare Registrar and attaches it to the Worker as a custom domain.

Accounts, payments and API keys are the owner's; the code and step-by-step instructions are the builder's.

## Calls made by the builder (owner may override)

- Collection in IndexedDB, no accounts; JSON export/import of the shelf as a backup.
- Keyless sources from the browser, keyed ones from the Worker; Discogs images off until terms are checked.
- ListenBrainz similar-artists left out: it is a labs (experimental) endpoint. Last.fm is the candidate source.
- Recommendations cached globally (10 per album), filtered per visitor in the browser.
- Soft cap $1/day plus a hard workspace limit; Haiku only.
- Project at `~/StudioProjects/vinyl-shelf`, its own git repo, pnpm, TypeScript strict.
- Facts only from Wikipedia; albums without an article show no facts section.
- MusicBrainz identifies the app by name and site URL, not a personal email.

## Questions for the owner

All answered: shelf has both Spines and Grid; sharing by link is later, not v1; font Space Grotesk; palette
Graphite & bone; no tracklist.
