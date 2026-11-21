# Link this phone Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Any device can link to another with a QR code or short code; linked devices keep one shelf and wishlist in step both ways, with no accounts.

**Architecture:** The Worker stores one gzipped document per sync key hash in D1, written with compare-and-set on a rev, plus 10-minute single-use pairing codes. Each device merges with a pure `merge3(base, local, remote)` against the last synced base kept in IndexedDB. A sync engine with injected store and API runs it on app start, visibility, online and 3 s after local changes; the Devices page drives linking.

**Tech Stack:** Hono on Cloudflare Workers + D1; React 18, react-router 6; idb-keyval; `CompressionStream`; Vitest with a D1 stand-in on `node:sqlite`; `qrcode-generator`.

**Spec:** `docs/superpowers/specs/2026-11-21-link-devices-design.md`

## Global Constraints

- The sync key travels only in `Authorization: Bearer <key>` or a URL fragment `#k=`, never a path or query; the server stores `sha256(key)` (existing `sha256Hex` in `shared/hash.ts`), except in `sync_codes` for ≤10 minutes.
- Sync responses: `Cache-Control: no-store`, `X-Robots-Tag: noindex`. Body ≤ 1 MB compressed (413). The Worker never unzips or parses the document.
- Short code: 8 chars from `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (31, no 0/O/1/I/L), shown `XXX-XXXX`, case-insensitive, dash optional, 10 minutes, single use.
- Rate limits: new binding `SYNC_LIMITER` (`namespace_id` "1004", 60/60 s) on every sync route; `join` failures capped at 10 a minute per IP (KV counter like `overLimit`).
- Merge matching: shelf by `id`; wishlist and cross-list checks by `albumKey`; a `deezer:` shelf record whose albumKey matches a `discogs:` shelf record is dropped. User fields (count as edits): `artist, title, year, labels, catalogNos, format, discs, dateAdded, wishedAt`. App fields (`originalYear, metaAt`) never count as edits.
- After every merge: a shelf albumKey leaves the wishlist; wishlist ≤ 500 (newest `wishedAt` kept).
- First link with local records: preview counts, write nothing until "Link and combine"; "Cancel" changes nothing anywhere. With no local records: link without asking.
- Copy, exactly: confirm "This device has {n} records, your other device has {m}. Linking combines them: both will have {t}." buttons "Link and combine" / "Cancel"; stopped "This link was stopped on another device."; quiet error "Sync paused: couldn't reach the server. Retrying."
- Tests offline; `pnpm test` and `pnpm typecheck` green after every task.

## Review Focus

- Two tabs open on one device both sync after a change → no double upload race losing a write; one sync at a time (Web Locks, fallback in-tab mutex). → Task 5 test with two engines sharing one lock.
- A sync writes merged lists, which fires `vs:shelf-changed` → must not schedule another upload loop. → Task 6 test: one change → exactly one PUT.
- A local add lands while a sync is between GET and the local write → the add survives (start over). → Task 5 test.
- The key in the address after scanning a QR → removed before anything else renders; never sent to the server. → Task 7 test (`history.replaceState` called, no request URL contains the key).
- A removed record on one device while the other's background meta lookup patched it → stays removed. → Task 2 test.

---

### Task 1: Worker sync routes on D1

**Files:** Create `worker/syncRoutes.ts`, `migrations/0001_sync.sql`, `test/worker/d1.ts`, `test/worker/sync-api.test.ts`. Modify `worker/env.ts` (`DB?: D1Database`, `SYNC_LIMITER?: RateLimit`), `worker/index.ts` (register), `test/worker/fakes.ts` (`fakeEnv` gets `DB: fakeD1()` with the migration applied).

**Interfaces:** Produces `registerSyncRoutes(r: Hono<{ Bindings: Env }>)` and the routes exactly as the spec's table: `GET/PUT/DELETE /api/sync`, `POST /api/sync/codes`, `POST /api/sync/join`. `PUT` takes the gzip bytes as `application/octet-stream` with `If-Match: <rev>` and answers `{ rev }` (200/409). `fakeD1()` implements `prepare(sql).bind(...).first/all/run` and `batch` over `node:sqlite` in memory.

- [ ] Tests (each red first): create with `If-Match: 0` → rev 1; GET returns bytes and `X-Sync-Rev: 1`; stale `If-Match` → 409 with current rev; no Bearer → 401; >1 MB → 413; DELETE → 204 then GET 404; codes: format `^[A-HJ-NP-Z2-9]{8}$`, join once → key, second join → 404, join after 10 min (inject clock) → 404; codes for a key with no copy → 404; 11th failed join in a minute → 429; an expired code's row is gone from `sync_codes` after the next `codes` or `join` call; `no-store` on every response; the stored `sync_docs` row holds no key text.
- [ ] Commit.

### Task 2: `merge3`

**Files:** Create `src/lib/sync/merge.ts`, `test/lib/sync-merge.test.ts`.

**Interfaces:** Produces `type SyncDoc = { shelf: Album[]; wishlist: Wish[] }`, `merge3(base: SyncDoc | null, local: SyncDoc, remote: SyncDoc): SyncDoc`, `changedByUser(a: Album, b: Album): boolean`, `sameDoc(a: SyncDoc, b: SyncDoc): boolean` (order-insensitive, by user fields and app fields).

- [ ] Tests: null base = union; removal on one side + no user change on other → removed; user edit beats removal; app-field-only change does **not** beat removal; two `discogs:` pressings of one album both kept; `deezer:` duplicate of a `discogs:` shelf album dropped; "Got it" on one side (base wishlist → local shelf) ends on shelf only; wish on one side + shelf on the other → shelf only; wishlist capped at 500 by newest `wishedAt`; `merge3(m, m, m)` equals `m`; union is symmetric in counts.
- [ ] Commit.

### Task 3: Document codec and API client

**Files:** Create `src/lib/sync/codec.ts`, `src/lib/sync/api.ts`, `test/lib/sync-codec.test.ts`.

**Interfaces:** Produces `encodeDoc(doc: SyncDoc): Promise<Uint8Array>` (JSON `{ v: 1, shelf, wishlist }` gzipped with `CompressionStream`), `decodeDoc(bytes: Uint8Array): Promise<SyncDoc>` (throws `SyncFormatError` on bad gzip or a zod mismatch; reuse the Album schema shape from `worker/shares.ts` rules), and `SyncApi`: `get(key): Promise<{ rev: number; bytes: Uint8Array } | null>`, `put(key, rev, bytes): Promise<{ ok: true; rev: number } | { ok: false; rev: number }>`, `remove(key): Promise<void>`, `code(key): Promise<{ code: string; expiresAt: string }>`, `join(code): Promise<string | null>`; network failures throw `SyncOffline`.

- [ ] Tests: round trip of a 2,000-record doc; decode rejects garbage; `join` normalises `k7q-4mzp` → `K7Q4MZP`; the key is only ever sent in the Authorization header (spy on fetch). Commit.

### Task 4: Local sync state and store adapter

**Files:** Create `src/lib/sync/state.ts`, `test/lib/sync-state.test.ts`. Modify `src/lib/store.ts`, `src/lib/wishlist.ts` (a `quiet` option on the writes the engine uses, so they don't fire change events).

**Interfaces:** Produces `type SyncState = { key: string; rev: number; base: SyncDoc; linkedAt: string; lastSyncAt: string | null; lastError: string | null }`, `loadSync(): Promise<SyncState | null>`, `saveSync(s)`, `clearSync()`, `saveBackup(doc)`, and `LocalStore`: `read(): Promise<SyncDoc>`, `writeIf(expected: SyncDoc, next: SyncDoc): Promise<boolean>` (one IndexedDB transaction over `shelf` and `wishlist`; false if current ≠ expected; writes without firing change events, then fires one `vs:sync-applied` event so pages reload).

- [ ] Tests: `writeIf` refuses when a record was added after `read`; it writes both lists together; it fires no `vs:shelf-changed` / `vs:wishlist-changed`, one `vs:sync-applied`. Pages that listen to the change events also listen to `vs:sync-applied` (`useShelf`, `useWishlist`, `useWishActions`, `Header`). Commit.

### Task 5: Sync engine

**Files:** Create `src/lib/sync/engine.ts`, `test/lib/sync-engine.test.ts`.

**Interfaces:** Consumes Tasks 2–4. Produces `createSyncEngine(deps: { store: LocalStore; api: SyncApi; state: { load; save; clear }; lock: <T>(fn: () => Promise<T>) => Promise<T>; now: () => Date })` returning `{ sync(): Promise<SyncResult> }`, `type SyncResult = "synced" | "unchanged" | "not-linked" | "offline" | "stopped" | "error"`; and `webLock` (navigator.locks, fallback to an in-tab promise chain).

- [ ] Tests: steps 1–6 of the spec in order; 409 → refetch and retry, at most 3 then `"error"` with `lastError`; `writeIf` false → start over; offline → `"offline"`, local untouched; GET 404 → `clear()`, local untouched, `"stopped"`; unchanged both ways → no PUT; two engines on one fake server and one lock never interleave; **two-device simulation**: phone adds 2, desktop removes 1, both sync twice → identical docs. Commit.

### Task 6: Triggers and status

**Files:** Create `src/lib/sync/useSync.ts`, `test/ui/sync-triggers.test.tsx`. Modify `src/App.tsx` (mount once), `src/components/Shelf.tsx` (quiet error line).

**Interfaces:** Produces `useSync(): { status: SyncResult | "syncing"; lastSyncAt: string | null; syncNow(): Promise<void> }` (a module-level singleton engine; React context provider `SyncProvider`).

- [ ] Tests: sync on mount, on `visibilitychange` to visible, on `online`; one local change → exactly one PUT after 3 s (fake timers) and none from `vs:sync-applied`; a trigger during a sync runs one more afterwards; Shelf shows "Sync paused: couldn't reach the server. Retrying." only when the last result is `"offline"` or `"error"`. Commit.

### Task 7: Linking flows

**Files:** Create `src/lib/sync/link.ts`, `test/lib/sync-link.test.ts`.

**Interfaces:** Produces `startLink(): Promise<{ code: string; expiresAt: string; url: string }>` (creates key + uploads rev 0 when not linked; reuses the key when linked; `url` = `${origin}/link#k=${key}`), `previewJoin(from: { code: string } | { key: string }): Promise<JoinPreview | "bad-code">`, `type JoinPreview = { key: string; here: number; there: number; combined: number; empty: boolean }`, `confirmJoin(p: JoinPreview): Promise<void>` (backup, write merged, save state, upload), `unlink(): Promise<void>`, `stopEverywhere(): Promise<void>`, `readKeyFromHash(): string | null` (reads `#k=`, then `history.replaceState` to drop it).

- [ ] Tests: `previewJoin` writes nothing local or remote; counts use merge3 (duplicates matched); `confirmJoin` saves `syncBackup` then writes and uploads; an empty device's preview has `empty: true`; `readKeyFromHash` clears the address; no fetch URL ever contains the key; `stopEverywhere` deletes remote and clears state; `unlink` keeps local lists. Commit.

### Task 8: Devices page, `/link`, entry points

**Files:** Create `src/components/DevicesPage.tsx`, `src/components/QrCode.tsx`, `test/ui/devices.test.tsx`. Modify `src/App.tsx` (routes `/devices`, `/link`), `src/components/Header.tsx` (footer link "Devices" before Privacy), `src/components/Shelf.tsx` (empty state "Have a shelf on another device? Link it." → `/devices`), `package.json` (`qrcode-generator`).

- [ ] Tests: not linked → "Link a device" shows the code `XXX-XXXX`, a QR (`svg`/`img` with alt "QR code to link a device") and "expires in 10 min"; "Enter a code" with a bad code → "That code didn't work. Codes last 10 minutes."; a good code with local records → the exact confirm copy and counts; "Cancel" → nothing written; "Link and combine" → linked state "Linked · synced just now"; empty device → links without asking; `/link#k=…` asks the same and clears the address; linked → "Unlink this device" and "Stop syncing everywhere" (asks first); after a stop elsewhere → "This link was stopped on another device." Commit. Then the browser check (desktop + phone width).

### Task 9: Privacy copy and D1 setup — needs the owner

**Files:** Modify `src/components/PrivacyPage.tsx`, `test/ui/privacy.test.tsx`, `wrangler.jsonc` (`d1_databases` binding `DB` with the owner's `database_id`, `migrations_dir: "migrations"`; `ratelimits` entry `SYNC_LIMITER` "1004" 60/60).

- [ ] Test: privacy page has a "Linked devices" section saying a compressed copy is stored under a hash of a key only your devices hold, that anyone with the key or a fresh code can read and change it, how to delete it, and the 365-day retention. Commit.
- [ ] **Stop for the owner:** run `npx wrangler d1 create reshelved`, share the `database_id`; then add it to `wrangler.jsonc`; the owner applies `npx wrangler d1 migrations apply reshelved --remote`. Whole-branch review before merge.
