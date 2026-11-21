# Album pages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Suggestions and wishlist cards open a record page that shows where the album is (shelf, wishlist, neither) with the matching actions, and never asks for fun facts or suggestions for an album in neither list.

**Architecture:** `/r/:id` resolves the album from the shelf, the wishlist, router state, or a new Worker route `GET /api/album/:deezerId`. A pure `placeOf()` decides the state by `albumKey`. `RecordView` gets a `place` prop that drives its buttons and gates the facts/suggestions requests.

**Tech Stack:** React 18, react-router 6, Hono Worker, Vitest + Testing Library, fake-indexeddb.

**Spec:** `docs/superpowers/specs/2026-11-21-album-pages-design.md`

## Global Constraints

- Matching "same album" is always `albumKey(artist, title)` from `shared/normalize.ts`, never the id alone.
- For an album in neither list: no call to `fetchFacts` or `fetchRecs`, ever (tests spy on both).
- Button copy, exactly: "Add to shelf", "Add to wishlist", "Got it", "Remove from wishlist", "Remove from shelf".
- Quiet line, exactly: "Add it to your shelf or wishlist to see fun facts and suggestions."
- Suggestion with no Deezer match: "Couldn't find this one". Failed album fetch: "Couldn't load this album right now."
- Tests offline (mock `src/lib/api`); `pnpm test` and `pnpm typecheck` green after every task.

## Review Focus

- A suggestion you already own under a different id (Discogs copy vs Deezer match) opens *your* copy's page, not a "neither" page. → Task 2 test `placeOf` by albumKey; Task 5 test tap opens `/r/discogs-…`.
- Reloading `/r/deezer-123` with no router state (direct link) still shows the album. → Task 4 test.
- "Got it" on the page turns it into a shelf page without leaving it, and facts start loading only then. → Task 3 test.
- Tapping "＋ Wish" inside a card must not also open the page. → Task 5 test.
- A `/r/discogs-…` id in neither list (stale link) says "This record isn't on your shelf." as today, not a spinner forever. → Task 4 test.

---

### Task 1: Worker `GET /api/album/:deezerId`

**Files:** Modify `worker/deezer.ts`, `worker/index.ts`. Test: `test/worker/album.test.ts`.

**Interfaces:** Produces `deezerAlbum(id: number, fetchFn): Promise<Album | null>` and the route returning `{ album: Album }` | 404 `{ album: null }` | 400 for a non-numeric id | 502 when Deezer fails. The album has `id: "deezer:<id>"`, `deezerAlbumId`, `labels: [label]` when present, `year: null`, `format` from `record_type` like `searchDeezer`.

- [ ] Step 1: tests: returns the mapped album for `/api/album/224401` (fixture `{ id, title, artist: { name }, label, record_type: "album" }`); 404 when Deezer answers `{ error: … }`; 400 for `/api/album/abc`; 502 when fetch throws. Rate-limited with `COVER_LIMITER` like `/api/cover`.
- [ ] Step 2: run, see them fail. Step 3: implement. Step 4: green. Step 5: commit.

### Task 2: Client helpers

**Files:** Create `src/lib/place.ts`; modify `src/lib/api.ts`, `src/lib/useWishActions.ts`. Test: `test/lib/place.test.ts`.

**Interfaces:** Produces
- `type Place = "shelf" | "wishlist" | "none"`;
- `placeOf(a: Pick<Album,"artist"|"title">, shelf: Album[], wishes: Album[]): { place: Place; copy?: Album }` (`copy` = the stored album when in a list);
- `fetchAlbum(deezerId: string): Promise<Album | null>` (throws on non-404 failure);
- `findRecAlbum(rec: Rec): Promise<Album | null>` (the Deezer search match, moved out of `addRec`, which now uses it).

- [ ] Steps: tests that `placeOf` matches a Deezer result to a Discogs shelf copy by albumKey (case/punctuation), returns wishlist with its copy, and none otherwise; red → implement → green → commit.

### Task 3: `RecordView` places and the cost guard

**Files:** Modify `src/components/RecordView.tsx`. Test: `test/ui/record.test.tsx`.

**Interfaces:** Consumes `Place`. New props: `place?: Place` (default `"shelf"`, so existing callers keep working), `onAddShelf?(): Promise<void>`, `onAddWish?(): Promise<void>`, `onTake?(): Promise<void>`, `onRemoveWish?(): Promise<void>`. Facts/recs effect runs only when `place !== "none"` and re-runs when `place` changes.

- [ ] Tests: (a) place "none": buttons "Add to shelf" and "Add to wishlist", the quiet line, and `fetchFacts`/`fetchRecs` spies not called; (b) place "wishlist": "Got it" and "Remove from wishlist", facts requested; (c) rerender from "none" to "shelf" requests facts once; (d) "Remove from wishlist" navigates to `backTo`. Red → implement → green → commit.

### Task 4: `RecordPage` resolves any album

**Files:** Modify `src/components/RecordPage.tsx`. Test: `test/ui/recordPage.test.tsx`.

**Interfaces:** Consumes `placeOf`, `fetchAlbum`, `addToShelf`, `addWish`, `takeWish`, `removeWish`, `useShelf`, `useWishlist`. Router state `{ album?: Album; from?: string }`.

- [ ] Tests: a wishlist id opens with "Got it"; "Got it" moves it to the shelf and the page shows "Remove from shelf"; `/r/deezer-5` with state album shows it as "none"; the same URL with no state fetches `fetchAlbum("5")`; fetch failure shows "Couldn't load this album right now."; `/r/discogs-999` in neither list says "This record isn't on your shelf."; "Add to wishlist" switches to the wishlist state. Back link uses `from` when given, else "/wishlist" for wishes and "/shelf" otherwise. For a "none" album the page calls `fetchMeta(album, labels.length === 0)` once (MusicBrainz, no model) and shows its original year and label; test that it does. Red → implement → green → commit.

### Task 5: Tappable suggestions (own and shared pages)

**Files:** Modify `src/components/RecordView.tsx` (RecCard), `src/components/SharedRecordPage.tsx`. Test: `test/ui/record.test.tsx`.

**Interfaces:** Consumes `findRecAlbum`, `placeOf`. RecCard becomes a button-like card (`role="link"`, name "Open <title> by <artist>"); on tap it finds the album and navigates to `/r/<path of stored copy or deezer match>` with state `{ album, from: current path }`.

- [ ] Tests: tap opens `/r/deezer-…` with the album; a suggestion you own opens `/r/discogs-…`; tapping "＋ Wish" does not navigate; no match shows "Couldn't find this one". Replace the old test "shows recommendations as plain cards, not links". Red → implement → green → commit.

### Task 6: Tappable wishlist cards

**Files:** Modify `src/components/WishlistView.tsx` (owner mode only). Test: `test/ui/wishlist.test.tsx`.

- [ ] Test: the cover and title of an owner's wish card link to `/r/<path>`; the visitor's shared Wishlist tab has no such link. Red → implement → green → commit. Then the browser check (desktop and phone) and a whole-branch review.
