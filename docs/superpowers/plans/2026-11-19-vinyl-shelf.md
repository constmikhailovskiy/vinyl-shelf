# Vinyl Shelf Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A public web app that turns a Discogs CSV (or albums found by search) into a minimal vinyl shelf with real covers, and a record view with sourced fun facts and 3–5 recommendations the visitor doesn't own.

**Architecture:** One repo, one Cloudflare Worker deploy. A Vite + React SPA keeps the collection in IndexedDB and calls keyless sources (MusicBrainz, Cover Art Archive) directly from the browser. A Hono API in the Worker handles everything that needs a key or a shared cache (Discogs, Last.fm, Wikipedia + Claude Haiku, iTunes fallback), caching per album in KV. Local dev runs the same Worker through `@cloudflare/vite-plugin`.

**Tech Stack:** TypeScript (strict), pnpm, Vite 6, React 18, react-router-dom 6, Hono 4, `@anthropic-ai/sdk` + zod, papaparse, idb-keyval, Vitest (+ jsdom, @testing-library/react, fake-indexeddb), Wrangler 4, `@cloudflare/vite-plugin`.

**Spec:** `docs/superpowers/specs/2026-11-19-vinyl-shelf-design.md` (read it with this plan). Visual reference: Claude Design canvas https://claude.ai/artifact/PH5e7xNb5yRER9HPttEE1b, **Round 3** row (`R3Landing`, `R3Spines`, `R3Shelf`, `R3Record`), palette Graphite & bone, font Space Grotesk.

## Global Constraints

- Node ≥ 22, pnpm; TS `strict`, `noUncheckedIndexedAccess`. Tests run offline: no network, no keys.
- Model `claude-haiku-5-5` only, via `@anthropic-ai/sdk` `client.messages.parse` + `zodOutputFormat`, `output_config.effort: "low"`, `max_tokens: 2000`. Price for the spend counter: $0.10 / 1M input, $0.50 / 1M output.
- Soft cap: `DAILY_CAP_USD` default `1`; above it uncached facts/recs return `{ status: "capped" }`. Hard cap = owner's Anthropic workspace limit (not code).
- Secrets (Worker only, never in the browser or git): `ANTHROPIC_API_KEY`, `DISCOGS_TOKEN`, `LASTFM_API_KEY`. Local: `.dev.vars` (gitignored), template `.dev.vars.example`.
- Discogs images are never used (terms unchecked). Discogs is called only for `/api/details`.
- MusicBrainz: ≤ 1 request/second per visitor (browser queue). Requests from the Worker (none planned) would need `User-Agent: VinylShelf/0.1 (+<site url>)` — never a personal email.
- Facts come only from Wikipedia; a fact is kept only if its `quote` is a substring of the article text (whitespace-collapsed, case-sensitive). Recs are kept only if their `artist|title` key is in the candidate list.
- KV keys: `details:<releaseId>`, `facts:<albumKey>`, `recs:<albumKey>`, `itunes:<albumKey>`, `spend:<YYYY-MM-DD>`. Never cache an upstream failure.
- Tokens (Graphite & bone): bg `#1C1B19`, fg `#ECE7DD`, muted `#A39D92`, rule `#3A3834`, accent `#D9C59A`, on-accent `#1C1B19`, card `#252421`, plank `#4A4741`. Fonts: Space Grotesk 400/500 (UI), Space Mono 400 (numbers, counts, sort pills). Sentence case; no uppercase headings except the mono sort pills.
- Copy (exact): landing headline "Your records", rows "Import Discogs CSV" / "Start from scratch", steps "Export from Discogs" · "Drop the file here" · "Pull a record"; record sections "Fun facts" and "Not on your shelf yet"; button "Remove from shelf".

## Review Focus

1. **A CSV that isn't a Discogs export** (wrong columns, empty file, a .numbers export) → a clear error on the landing page, nothing saved. Test in Task 3.
2. **Re-importing a CSV over an existing shelf** → merge by album `id`, no duplicates, albums added by search are kept. Test in Task 4.
3. **An album with no cover anywhere** → typographic placeholder, the miss is remembered (`url: null`) and not retried for 7 days; the progress counter still reaches the total. Test in Task 5.
4. **Upstream failure or cap hit** (Wikipedia/Last.fm/Anthropic down, `capped`) → record view still shows details; the failing section shows one quiet line; the failure is not cached. Tests in Tasks 7 and 11.
5. **Non-Latin and odd titles** (`موسيقى أصلية للأفلام`, `Kokoro - こころ`, `>>>>`, `Technø Primitiv`, `13" Frank Beltrame…`) → `albumKey` is non-empty and stable, URLs are encoded. Test in Task 2.

---

## File structure

```
vinyl-shelf/
  package.json  tsconfig.json  vite.config.ts  vitest.config.ts  wrangler.jsonc
  .gitignore  .dev.vars.example  index.html  README.md
  shared/types.ts            domain types used by both sides
  shared/normalize.ts        cleanArtist, albumKey, colorFromString
  worker/index.ts            Hono app: routes, middleware, static assets
  worker/env.ts              Env type
  worker/cache.ts            cached() KV helper
  worker/budget.ts           spend counter + cap
  worker/llm.ts              Llm interface + Anthropic implementation
  worker/discogs.ts          getDetails()
  worker/itunes.ts           findArtwork()
  worker/wikipedia.ts        findArticle()
  worker/facts.ts            buildFacts(), keepGrounded()
  worker/recs.ts             getCandidates(), rankRecs(), keepCandidates()
  src/main.tsx  src/App.tsx  src/theme.css
  src/lib/csv.ts             parseDiscogsCsv()
  src/lib/store.ts           IndexedDB shelf + cover cache, mergeAlbums()
  src/lib/queue.ts           createRateQueue()
  src/lib/mb.ts              MusicBrainz client
  src/lib/covers.ts          resolveCover(), dominantColor()
  src/lib/api.ts             typed fetchers for /api/*
  src/lib/recsFilter.ts      visibleRecs()
  src/lib/useShelf.ts        React hook over store + cover resolution
  src/components/Mark.tsx Header.tsx Haze.tsx Landing.tsx SortPills.tsx
  src/components/Shelf.tsx SpinesView.tsx GridView.tsx RecordView.tsx AddSearch.tsx
  test/fixtures/collection.csv   copy of the owner's export (150 rows)
  test/fixtures/*.json           recorded upstream responses
  test/**/*.test.ts(x)
```

---

### Task 1: Project skeleton, Worker health route, deploy config

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `wrangler.jsonc`, `.gitignore`, `.dev.vars.example`, `index.html`, `src/main.tsx`, `src/App.tsx`, `worker/index.ts`, `worker/env.ts`
- Test: `test/worker/health.test.ts`

**Interfaces:**
- Produces: `app` (Hono, default export of `worker/index.ts` as `{ fetch: app.fetch }`); `Env` in `worker/env.ts`:
  `{ KV: KVNamespace; ASSETS: Fetcher; ANTHROPIC_API_KEY: string; DISCOGS_TOKEN: string; LASTFM_API_KEY: string; DAILY_CAP_USD?: string; RATE_LIMITER?: RateLimit }`
- Scripts: `dev` (vite), `build` (vite build), `test` (vitest run), `typecheck` (tsc --noEmit), `deploy` (vite build && wrangler deploy).

- [ ] **Step 1:** `git init` in `~/StudioProjects/vinyl-shelf` (the spec and plan are already there), add `.gitignore` (`node_modules`, `dist`, `.wrangler`, `.dev.vars`), install deps listed in Tech Stack.
- [ ] **Step 2: Write the failing test** `health.test.ts`: `await app.request("/api/health")` → status 200, JSON `{ ok: true }`.
- [ ] **Step 3:** Run `pnpm test test/worker/health.test.ts` → FAIL (module not found).
- [ ] **Step 4:** Implement `worker/index.ts` with `GET /api/health`; `wrangler.jsonc` with `main: "worker/index.ts"`, `assets: { not_found_handling: "single-page-application" }`, one KV binding `KV`, `compatibility_flags: ["nodejs_compat"]`; `vite.config.ts` with `react()` + `cloudflare()`; `App.tsx` renders "Vinyl Shelf".
- [ ] **Step 5:** `pnpm test` → PASS; `pnpm typecheck` → clean; `pnpm dev` serves `/` and `/api/health` on localhost.
- [ ] **Step 6:** Commit `chore: project skeleton with Worker health route`.

### Task 2: Shared types and normalisation

**Files:**
- Create: `shared/types.ts`, `shared/normalize.ts`
- Test: `test/shared/normalize.test.ts`

**Interfaces:**
- Produces (`shared/types.ts`):
  ```ts
  export interface Album { id: string; artist: string; title: string; year: number | null;
    labels: string[]; catalogNos: string[]; format: string; discs: number; dateAdded: string | null;
    discogsReleaseId?: number; mbReleaseGroupId?: string }
  export interface CoverInfo { url: string | null; color: string; ink: "#141414" | "#F4F3EF"; resolvedAt: string; mbReleaseGroupId?: string }
  export interface Details { genres: string[]; styles: string[]; released: string | null }
  export interface Fact { text: string; quote: string }
  export type Section<T> = { status: "ok"; data: T } | { status: "empty" } | { status: "capped" } | { status: "error" }
  export interface FactsData { facts: Fact[]; source: { title: string; url: string } }
  export interface Candidate { artist: string; title: string; mbid?: string; image?: string }
  export interface Rec extends Candidate { why: string }
  ```
  `id` format: `discogs:<releaseId>` or `mb-rg:<mbid>`.
- Produces (`shared/normalize.ts`): `cleanArtist(name: string): string` (strips `\s\(\d+\)$`, trims, `▪` → `·`); `albumKey(artist: string, title: string): string` (NFKD, strip combining marks, lowercase, drop punctuation except letters/digits of any script, collapse spaces, `artist|title`); `colorFromString(s: string): { color: string; ink: CoverInfo["ink"] }` (stable pick from the spec's spine palette).

- [ ] **Step 1: Write failing tests:** `cleanArtist("Destroyer (4)") === "Destroyer"`, `cleanArtist("La Femme (4)") === "La Femme"`, `cleanArtist("Hope (38)") === "Hope"`, `cleanArtist("Beak>") === "Beak>"`; `albumKey("Molly Nilsson", "Imaginations ") === albumKey("molly nilsson", "Imaginations")`; `albumKey("Chris & Cosey", "Technø Primitiv")` is non-empty and equals itself on a second call; `albumKey("Ahmed Malek", "موسيقى أصلية للأفلام")` contains Arabic letters; `albumKey("Beak>", ">>>>")` is non-empty (falls back to the raw trimmed title when only punctuation is left); `colorFromString("4AD")` is deterministic.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement the three functions.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: shared album types and normalisation`.

### Task 3: Discogs CSV parser

**Files:**
- Create: `src/lib/csv.ts`, `test/fixtures/collection.csv` (copy of `/Users/konstie/Downloads/drwhyonearth-collection-20261119-2024.csv`)
- Test: `test/lib/csv.test.ts`

**Interfaces:**
- Consumes: `Album`, `cleanArtist` (Task 2)
- Produces: `parseDiscogsCsv(text: string): { albums: Album[] } | { error: "not_discogs" | "empty" }`

- [ ] **Step 1: Write failing tests** against the fixture: 150 albums; every `id` starts `discogs:`; the row with `release_id` `23507426` → artist `"Destroyer"`, title `"Labyrinthitis"`, labels `["Bella Union"]`, catalogNos `["BELLA1293V","BELLA1293VX"]`, year `2022`, discs `1`; `"BADBADNOTGOOD IV"` row (`8716935`) discs `2`; Cindy Lee `Diamond Jubilee` (`33132765`) discs `3`; `"Imaginations "` title trimmed; Cabaret Voltaire `"The Covenant, The Sword And The Arm Of The Lord"` keeps its commas; `dateAdded` of `14941059` is `"2025-05-27T14:41:29"`; duplicate labels collapse (`"Island Records, Island Records"` → `["Island Records"]`). Error cases: `""` → `{ error: "empty" }`; `"a,b\n1,2"` → `{ error: "not_discogs" }` (required headers: `Artist`, `Title`, `release_id`).
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement with `Papa.parse(text, { header: true, skipEmptyLines: true })`; discs = leading `N×` of `Format` (default 1); year `0` or blank → `null`.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: parse Discogs collection CSV`.

### Task 4: Browser storage and merge

**Files:**
- Create: `src/lib/store.ts`
- Test: `test/lib/store.test.ts` (uses `fake-indexeddb/auto`)

**Interfaces:**
- Consumes: `Album`, `CoverInfo`
- Produces: `loadShelf(): Promise<Album[]>`, `saveShelf(a: Album[]): Promise<void>`, `mergeAlbums(existing: Album[], incoming: Album[]): Album[]` (pure), `getCover(id: string): Promise<CoverInfo | undefined>`, `setCover(id: string, c: CoverInfo): Promise<void>`, `removeAlbum(id: string): Promise<Album[]>`, `exportShelf(): Promise<string>` (JSON).

- [ ] **Step 1: Write failing tests:** `mergeAlbums([a1, s1], [a1v2, a2])` → `[a1v2, s1, a2]` (incoming wins on same `id`, search-added `s1` kept, order: existing then new); save → load round-trip; `removeAlbum` returns the shelf without it; `getCover` of unknown id → `undefined`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement with `idb-keyval` (`get`/`set` on keys `shelf`, `cover:<id>`). **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: shelf storage in IndexedDB`.

### Task 5: Covers in the browser (MusicBrainz, Cover Art Archive, iTunes fallback)

**Files:**
- Create: `src/lib/queue.ts`, `src/lib/mb.ts`, `src/lib/covers.ts`, `src/lib/api.ts` (only `fetchItunesArtwork` for now), `worker/itunes.ts`
- Modify: `worker/index.ts` (add `GET /api/itunes`)
- Test: `test/lib/queue.test.ts`, `test/lib/covers.test.ts`, `test/worker/itunes.test.ts`, fixtures `test/fixtures/mb-url-lookup.json`, `itunes-search.json`

**Interfaces:**
- Produces: `createRateQueue(minIntervalMs: number, clock?: { now(): number; sleep(ms: number): Promise<void> }): <T>(job: () => Promise<T>) => Promise<T>`
- Produces (`mb.ts`): `releaseGroupForDiscogs(releaseId: number): Promise<string | null>` (GET `https://musicbrainz.org/ws/2/url?resource=https://www.discogs.com/release/<id>&inc=release-rels+release-group-rels&fmt=json`, follow to the release group id); `searchReleaseGroups(q: string): Promise<Album[]>` (GET `/ws/2/release-group?query=<q> AND (primarytype:album OR primarytype:ep)&fmt=json&limit=10`, ids `mb-rg:<mbid>`). Both go through one shared queue at 1100 ms.
- Produces (`covers.ts`): `resolveCover(album: Album, deps: { mb; probe(url: string): Promise<boolean>; itunes(artist: string, title: string): Promise<string | null>; now(): Date }): Promise<CoverInfo>`; `dominantColor(img: HTMLImageElement): string | null` (canvas 8×8 average; `null` when tainted).
- Produces (worker): `GET /api/itunes?artist=&title=` → `{ url: string | null }` (600×600 artwork), KV `itunes:<albumKey>` 30 days; `findArtwork(artist, title, fetchFn): Promise<string | null>` matches by `albumKey` of `artistName|collectionName` with remaster/edition suffixes in parentheses stripped.

- [ ] **Step 1: Write failing tests:** queue runs 3 jobs at fake times 0, 1100, 2200; `resolveCover` order: CAA `https://coverartarchive.org/release-group/<rg>/front-500` when `probe` is true → that url; CAA probe false → iTunes url; both missing → `{ url: null, color: colorFromString(label).color }`; a cached miss younger than 7 days is returned without calling `mb` (Review Focus 3); worker `findArtwork` on the recorded fixture returns the `600x600bb` url for "Heaven Or Las Vegas (Remastered)".
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: resolve covers from Cover Art Archive with iTunes fallback`.

### Task 6: Worker plumbing — KV cache, spend cap, rate limit, LLM client

**Files:**
- Create: `worker/cache.ts`, `worker/budget.ts`, `worker/llm.ts`
- Modify: `worker/index.ts` (rate-limit middleware for `/api/facts` and `/api/recs`)
- Test: `test/worker/plumbing.test.ts` (in-memory KV fake implementing `get/put` with `expirationTtl`)

**Interfaces:**
- Produces: `cached<T>(kv: KVNamespace, key: string, ttlSec: number, fn: () => Promise<T | undefined>): Promise<T | undefined>` (writes only when `fn` returns a value; exceptions propagate, nothing written).
- Produces: `costUsd(u: { input_tokens: number; output_tokens: number }): number`; `underCap(kv, env): Promise<boolean>`; `addSpend(kv, usd: number, today?: string): Promise<void>` (key `spend:<YYYY-MM-DD>`, TTL 2 days).
- Produces: `interface Llm { parse<T>(schema: z.ZodType<T>, system: string, user: string): Promise<{ data: T | null; usd: number }> }`; `anthropicLlm(apiKey: string): Llm` (model, effort, max_tokens from Global Constraints; `stop_reason === "refusal"` → `data: null`).
- Rate limit: when `env.RATE_LIMITER` exists use `limit({ key: ip })` (20 req/min); otherwise allow. Over limit → 429 `{ status: "error" }`.

- [ ] **Step 1: Write failing tests:** `cached` calls `fn` once for two calls; `fn` returning `undefined` → second call calls `fn` again; `fn` throwing → nothing in KV; `costUsd({input_tokens: 1_000_000, output_tokens: 1_000_000}) === 0.6`; `underCap` false after `addSpend(1.01)` with default cap; a fake `RATE_LIMITER` returning `{ success: false }` makes `/api/facts` answer 429.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: worker cache, spend cap, rate limit and LLM client`.

### Task 7: `/api/details` and `/api/facts`

**Files:**
- Create: `worker/discogs.ts`, `worker/wikipedia.ts`, `worker/facts.ts`
- Modify: `worker/index.ts`
- Test: `test/worker/facts.test.ts`, `test/worker/details.test.ts`, fixtures `discogs-138667.json`, `wiki-search-heaven.json`, `wiki-extract-heaven.json`

**Interfaces:**
- Consumes: `cached`, `underCap`, `addSpend`, `Llm` (Task 6); `albumKey` (Task 2)
- Produces: `getDetails(releaseId: number, token: string, fetchFn): Promise<Details>` (Discogs `GET https://api.discogs.com/releases/<id>` with `Authorization: Discogs token=<token>`; `released` from `released`); route `GET /api/details/:releaseId` → `Section<Details>`, KV 30 days.
- Produces: `findArticle(artist, title, fetchFn): Promise<{ title: string; url: string; text: string } | null>` (search `https://en.wikipedia.org/w/rest.php/v1/search/page?q=<title> <artist> album&limit=5`, accept the first page whose description mentions "album" or "soundtrack" and whose title starts with the album title; text from `action=query&prop=extracts&explaintext=1`).
- Produces: `keepGrounded(facts: Fact[], text: string): Fact[]`; `buildFacts(article, llm): Promise<{ facts: Fact[]; usd: number }>` (zod schema `{ facts: { text: string; quote: string }[] }`, max 4 kept); route `GET /api/facts?artist=&title=` → `Section<FactsData>`: no article or 0 kept → `empty` (cached 7 days); cap reached and not cached → `capped`; upstream error → `error` (not cached); KV `facts:<albumKey>` 90 days.
- System prompt (exact): "You write short fun facts about one music album for a record-collector site. Use only the article provided. For each fact give one plain sentence (max 30 words) and the exact sentence from the article it comes from, copied character for character. Return 3 or 4 facts; fewer if the article has little to say."

- [ ] **Step 1: Write failing tests:** `keepGrounded` drops a fact whose quote is not in the text and keeps one whose quote differs only in whitespace; with a fake `Llm` returning 4 facts (1 invented quote) the route returns 3 facts and the Wikipedia url; fake `Llm` returning `data: null` → `empty`; Wikipedia fetch throwing → `error` and KV untouched (Review Focus 4); `underCap` false and no cache → `capped`, `Llm` not called; `/api/details/138667` on the fixture → styles include `"Dream Pop"`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: album details and grounded fun facts`.

### Task 8: `/api/recs` and the owned-album filter

**Files:**
- Create: `worker/recs.ts`, `src/lib/recsFilter.ts`
- Modify: `worker/index.ts`, `src/lib/api.ts`
- Test: `test/worker/recs.test.ts`, `test/lib/recsFilter.test.ts`, fixtures `lastfm-similar-cocteau.json`, `lastfm-topalbums-*.json`

**Interfaces:**
- Produces: `getCandidates(artist: string, key: string, fetchFn): Promise<Candidate[]>` (Last.fm `artist.getsimilar&limit=6`, then `artist.gettopalbums&limit=5` for each, dropping `(null)` titles and duplicates by `albumKey`; ≤ 7 subrequests).
- Produces: `keepCandidates(picks: Rec[], candidates: Candidate[]): Rec[]`; `rankRecs(seed: { artist: string; title: string }, candidates, llm): Promise<{ recs: Rec[]; usd: number }>` (zod `{ picks: { artist: string; title: string; why: string }[] }`, ≤ 10, `mbid`/`image` copied from the matching candidate); route `GET /api/recs?artist=&title=` → `Section<{ recs: Rec[] }>`, same cap/empty/error/cache rules as facts, KV `recs:<albumKey>` 90 days.
- System prompt (exact): "You recommend albums to a record collector. From the candidate list only, pick up to 10 albums that share the mood and sound of the seed album. Rank best first. For each, write one sentence (max 20 words) on why it fits, mentioning something concrete (producer, era, label, sound)."
- Produces (client): `visibleRecs(recs: Rec[], shelf: Album[], seedArtist: string, offset = 0, n = 5): Rec[]` — drops recs whose `albumKey` is on the shelf or whose `cleanArtist` equals the seed's.

- [ ] **Step 1: Write failing tests:** `keepCandidates` drops a pick not in candidates (case/punctuation-insensitive match keeps "the comforts of madness" for "The Comforts of Madness"); fake `Llm` returning 12 picks → route returns ≤ 10, all from candidates; `visibleRecs` with "Pale Saints – The Comforts of Madness" on the shelf returns the rest; a rec by "Cocteau Twins" is hidden on a Cocteau Twins record; `offset: 5` returns the next batch with no second fetch.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: recommendations from Last.fm ranked by Claude`.

### Task 9: Look and landing (theme, mark, haze, import flow)

**Files:**
- Create: `src/theme.css`, `src/components/Mark.tsx`, `Header.tsx`, `Haze.tsx`, `Landing.tsx`
- Modify: `src/App.tsx` (routes `/`, `/shelf`, `/r/:id`), `index.html` (Google Fonts link for Space Grotesk 400;500 and Space Mono 400)
- Test: `test/ui/landing.test.tsx`

**Interfaces:**
- Consumes: `parseDiscogsCsv` (Task 3), `loadShelf`/`saveShelf`/`mergeAlbums` (Task 4)
- Produces: `<Mark size={number} />` (SVG per the spec: disc, two faint grooves, accent label, spindle hole, curved scratch + nick; path data as in canvas `R3Landing`); `<Header active="shelf" | "add" | "about" | null />`.
- Landing behaviour: file input + drop zone on the "Import Discogs CSV" row; on success merge, save, navigate `/shelf`; on `not_discogs`/`empty` show "This doesn't look like a Discogs collection export. On Discogs: Collection → Export → Download." under the row. "Start from scratch" → `/shelf?add=1`. If a shelf already exists, the landing shows "Open your shelf (N records)" as the first row.
- `<Haze />`: four blurred radial blobs (faded orange `rgba(199,131,75,.55)`, teal `rgba(94,140,131,.6)`, straw `rgba(216,194,122,.45)`, dusty rose `rgba(185,135,127,.5)`), drift 39–64 s, light sweep 22 s, feTurbulence grain at 0.16 opacity, veil `linear-gradient(180deg, rgba(28,27,25,.5) 0%, rgba(28,27,25,.62) 40%, rgba(28,27,25,.88) 68%, rgba(28,27,25,.97) 100%)`; animations off under `prefers-reduced-motion`. Landing only.

- [ ] **Step 1: Write failing tests:** dropping the fixture CSV calls `saveShelf` with 150 albums and navigates to `/shelf`; dropping `"a,b\n1,2"` shows the error text and does not call `saveShelf`; with a saved shelf of 3, "Open your shelf (3 records)" is shown.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement, matching `R3Landing` on the canvas. **Step 4:** Run → PASS; check in `pnpm dev` that headline and rows read clearly over the haze.
- [ ] **Step 5:** Commit `feat: landing page with import, mark and haze`.

### Task 10: Shelf — sort, Spines view, Grid view, cover progress

**Files:**
- Create: `src/lib/useShelf.ts`, `src/components/SortPills.tsx`, `Shelf.tsx`, `SpinesView.tsx`, `GridView.tsx`
- Test: `test/ui/shelf.test.tsx`

**Interfaces:**
- Consumes: store (Task 4), `resolveCover` (Task 5), `colorFromString` (Task 2)
- Produces: `useShelf(): { albums: Album[]; covers: Record<string, CoverInfo>; resolved: number; remove(id): Promise<void>; add(a: Album): Promise<void> }` — resolves covers lazily (IntersectionObserver feeds the queue, nearest first).
- Produces: `type SortKey = "label" | "artist" | "year" | "added"`; `groupAlbums(albums: Album[], key: SortKey): { name: string; items: Album[] }[]` (label → first label A–Z; artist → first letter; year → decade "1980s", unknown "Unknown year"; added → month "Nov 2026", newest first).
- Spines: height 300 px, width 24/36/45 px for 1/2/3+ discs, tint = `CoverInfo.color` (or `colorFromString(label)`), vertical artist (500) + title (400, 60%); label divider card when sorted by label and the label has ≥ 3 records; hover/focus shows the cover face-out (300 px); 6 px plank, caption "from – to". Grid: hairline cells `minmax(260px,1fr)`, cover, artist, *title*, "year · label", cat. no. in mono. View choice remembered in `localStorage` (try/catch).
- Header shows "150 records" and, while resolving, "fetching covers 63/150".

- [ ] **Step 1: Write failing tests:** `groupAlbums` on the fixture by `year` gives groups in decade order with "1970s" first; by `label` gives "4AD" first with 12 items; clicking "Grid" switches views and persists; a 2xLP spine is 36 px wide; the counter shows `fetching covers 0/150` initially and disappears when all are resolved (fake resolver).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement, matching `R3Spines` / `R3Shelf`. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: shelf with spines and grid views`.

### Task 11: Record view

**Files:**
- Create: `src/components/RecordView.tsx`
- Modify: `src/lib/api.ts` (`fetchDetails`, `fetchFacts`, `fetchRecs` returning `Section<…>`)
- Test: `test/ui/record.test.tsx`

**Interfaces:**
- Consumes: `/api/details`, `/api/facts`, `/api/recs`, `visibleRecs`, `useShelf`, `resolveCover` (for rec covers via CAA/iTunes)
- Layout per `R3Record`: left column back link, cover, details list (Released, Label, Cat. no., Format, Style, On shelf since), "Remove from shelf"; right artist, title, "Fun facts" (numbered rows, "Source: Wikipedia ↗"), "Not on your shelf yet" (3–5 cards, "More" when more remain). No tracklist.
- Section messages (exact): `empty` facts → section hidden; `capped` → "Fun facts are resting until tomorrow."; `error` → "Couldn't load this right now."; recs `empty` or < 1 visible → section hidden.
- Esc and "Back to shelf" return to `/shelf` at the previous scroll position (store `scrollY` in `sessionStorage`).

- [ ] **Step 1: Write failing tests:** with mocked api: 3 facts render with the source link; facts `capped` shows the resting line while details still render (Review Focus 4); recs exclude an owned album; "Remove from shelf" removes and navigates to `/shelf`; a search-added album (`mb-rg:`) skips `/api/details` and shows MusicBrainz year.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: record view with fun facts and recommendations`.

### Task 12: Add from scratch (search)

**Files:**
- Create: `src/components/AddSearch.tsx`
- Modify: `Shelf.tsx` (search field "Find or add a record"; `?add=1` focuses it)
- Test: `test/ui/add.test.tsx`

**Interfaces:**
- Consumes: `searchReleaseGroups` (Task 5), `useShelf().add`
- Behaviour: typing filters the shelf; after 400 ms debounce and ≥ 3 characters also shows "Add to shelf" results from MusicBrainz (title, artist, year, small cover via CAA); albums already on the shelf show "On your shelf" instead of a button.

- [ ] **Step 1: Write failing tests:** typing "heaven" filters shelf to Heaven Or Las Vegas; a mocked MB result "Spooky — Lush" adds an `mb-rg:` album and it appears on the shelf; an MB result whose `albumKey` is owned shows "On your shelf".
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: find and add records by search`.

### Task 13: Launch checklist and deploy

**Files:**
- Create: `README.md`, `.dev.vars.example`
- Modify: `wrangler.jsonc` (rate-limiter binding `RATE_LIMITER`, 20 per 60 s), `index.html` (favicon = Mark)

- [ ] **Step 1:** README sections: local setup (`pnpm i`, copy `.dev.vars.example`, `pnpm dev`), getting keys (Anthropic workspace with a monthly limit, Discogs personal token, Last.fm API key), deploy (`wrangler login`, `wrangler kv namespace create KV`, `wrangler secret put` ×3, `pnpm deploy`), custom domain (Cloudflare Registrar → Workers → Custom domains), and the pre-launch terms check (Discogs API terms incl. "Data provided by Discogs" attribution in the footer, Last.fm API terms, Apple iTunes Search terms).
- [ ] **Step 2:** Add the footer line "Data from Discogs, MusicBrainz, Cover Art Archive, Wikipedia and Last.fm." to `Header.tsx`'s page footer.
- [ ] **Step 3:** Run `pnpm typecheck && pnpm test && pnpm build` → all pass.
- [ ] **Step 4:** Manual pass on localhost with the owner's real keys: import the 150-record CSV, watch covers fill, open 5 records (incl. one Arabic title and one with no Wikipedia article), check spend in `spend:<today>`.
- [ ] **Step 5:** Commit `docs: setup, deploy and launch checklist`. Deploying, buying the domain and adding secrets are the owner's steps.
