# Shared Shelves Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the owner share their shelf by a stable link that they update by hand, and let anyone view it
read-only, save it to Liked Shelves in their own browser, and return to their own shelf.

**Architecture:**
- **Worker:** one KV entry per share (`share:<id>`), with a 365-day TTL renewed on every write. The owner key is
  stored only as a SHA-256 hash.
- **Browser:** the owner's share credentials and the viewer's liked shelves live in IndexedDB, next to the shelf.
- **Views:** the existing shelf and record views get a read-only mode and a `paths` object, so shared shelves reuse
  them without touching the viewer's own data, preferences or cover cache.

**Tech Stack:** Hono on Cloudflare Workers + KV, zod 4, React 18, react-router-dom 6, idb-keyval, Vitest + jsdom +
fake-indexeddb.

**Spec:** `docs/superpowers/specs/2026-11-20-shared-shelves-design.md`

## Global Constraints

- No new dependencies and no new external services.
- **Share id:** `^[A-Za-z0-9]{10}$`, from `crypto.getRandomValues`. **Owner key:** 32 random bytes, base64url.
- **Server storage:** only `sha256(ownerKey)` is stored, as hex, and compared in constant time.
- **The owner key never appears** in a URL, a `GET` answer, logs or the page shown to viewers.
- **Limits:**
  - name 1–60 characters after trimming
  - 0–5,000 albums; album `id` matches `^(discogs|deezer|mb-rg):[A-Za-z0-9-]{1,64}$`, with no duplicates
  - artist and title ≤ 300 characters; ≤ 10 labels and ≤ 10 catalogue numbers, each ≤ 100 characters
  - `discs` 1–20; request body ≤ 1,000,000 bytes
- **Write limits:**
  - A `SHARE_LIMITER` binding allows 5 requests a minute per IP, for `POST`, `PUT` and `DELETE` only.
  - A daily cap counts writes in `share-writes:<UTC day>` (TTL 2 days). The default is 100, set by
    `SHARE_WRITES_PER_DAY`, and applies to `POST` and `PUT`. `DELETE` is never capped.
- **Expiry:** each `POST` and `PUT` writes with `expirationTtl` = 365 days.
- **Headers:** `GET /api/shares/:id` sends `Cache-Control: no-store`. Every `/api/shares*` answer and every `/s/*`
  page sends `X-Robots-Tag: noindex`.
- **Browser storage keys (IndexedDB):** `myShare`, `liked`; shared covers use `scover:<albumKey(artist, title)>`.
- **Per-shelf keys (sessionStorage):** `vs:crate:s:<id>`, `vs:scroll:s:<id>`.
- **Never written** while viewing a shared shelf: `shelf`, `vs:view`, `vs:view:phone`, `vs:sort`, `vs:crate`,
  `vs:scroll`, `cover:<id>`.
- **Copy, exactly:**
  - Owner panel: "Share", "Shared", "Create link", "Copy link", "Update shared shelf", "Stop sharing"
  - Viewer: "Save to Liked Shelves", "Saved ✓", "← My shelf", "Liked"
  - Messages: "This shelf isn't shared any more.", "no longer shared", "This is your shared shelf"
- Touch targets are ≥ 44 px at phone width. Tests stay offline.

## Review Focus

1. **A liked shelf is opened while offline or the server errors** (not a 404). Show the saved copy and do *not*
   mark it gone. Test in Task 6.
2. **The owner shares an empty shelf.** The server accepts it, and the viewer sees "This shelf is empty." with the
   bar. Tests in Tasks 2 and 6.
3. **A shared record link points at a record that isn't in the share** (removed in an update). Show "This record
   isn't on this shelf." with the back link. Test in Task 6.
4. **Double-clicking "Create link"** would create two shares. The button is disabled while a request is pending, and
   only one `POST` is sent. Test in Task 8.
5. **A name that is blank after trimming.** The client disables Create and Update, and the server answers `400`.
   Tests in Tasks 2 and 8.

---

### Task 1: Share model on the Worker

**Files:**
- Create: `worker/shares.ts`
- Modify: `shared/types.ts`, to add `SharedAlbum` and `PublicShare`
- Test: `test/worker/shares-model.test.ts`

**Interfaces:**
- Produces, in `shared/types.ts`:
  - `type SharedAlbum = Pick<Album, "id"|"artist"|"title"|"year"|"labels"|"catalogNos"|"format"|"discs"|"dateAdded"|"discogsReleaseId"|"mbReleaseGroupId"|"deezerAlbumId">`
  - `interface PublicShare { name: string; albums: SharedAlbum[]; createdAt: string; updatedAt: string }`
- Produces, in `worker/shares.ts`:
  - `SHARE_ID: RegExp`
  - `newShareId(): string`
  - `newOwnerKey(): string`
  - `sha256Hex(s: string): Promise<string>`
  - `sameHash(a: string, b: string): boolean` (constant time)
  - `parseShareInput(body: unknown): { name: string; albums: SharedAlbum[] } | null` (zod; unknown fields dropped)
  - `interface StoredShare extends PublicShare { v: 1; keyHash: string }`
  - `toPublic(s: StoredShare): PublicShare`

- [ ] **Step 1: Write the failing tests**

```ts
it("makes 10-character ids and 43-character base64url owner keys, all different", () => {
  const ids = new Set(Array.from({ length: 200 }, newShareId));
  expect(ids.size).toBe(200);
  for (const id of ids) expect(id).toMatch(SHARE_ID);
  expect(newOwnerKey()).toMatch(/^[A-Za-z0-9_-]{43}$/);
});
it("hashes and compares owner keys", async () => {
  const h = await sha256Hex("k");
  expect(h).toMatch(/^[0-9a-f]{64}$/);
  expect(sameHash(h, await sha256Hex("k"))).toBe(true);
  expect(sameHash(h, await sha256Hex("x"))).toBe(false);
});
it("accepts a valid shelf, trims the name and drops unknown fields", () => {
  const out = parseShareInput({ name: "  Olena  ", albums: [{ ...album, secret: 1 }] })!;
  expect(out.name).toBe("Olena");
  expect(out.albums[0]).not.toHaveProperty("secret");
});
it("accepts an empty shelf", () => expect(parseShareInput({ name: "x", albums: [] })).not.toBeNull());
it.each([
  ["a blank name", { name: "   ", albums: [] }],
  ["a 61-character name", { name: "n".repeat(61), albums: [] }],
  ["5,001 albums", { name: "x", albums: Array.from({ length: 5001 }, (_, i) => ({ ...album, id: `discogs:${i}` })) }],
  ["a bad id", { name: "x", albums: [{ ...album, id: "spotify:1" }] }],
  ["duplicate ids", { name: "x", albums: [album, album] }],
  ["a 301-character title", { name: "x", albums: [{ ...album, title: "t".repeat(301) }] }],
  ["11 labels", { name: "x", albums: [{ ...album, labels: Array(11).fill("4AD") }] }],
  ["21 discs", { name: "x", albums: [{ ...album, discs: 21 }] }],
])("rejects %s", (_, body) => expect(parseShareInput(body)).toBeNull());
it("never exposes keyHash", () => expect(toPublic({ ...stored, keyHash: "h" })).not.toHaveProperty("keyHash"));
```

`album` is the Heaven Or Las Vegas album from `test/ui/record.test.tsx`, with the same field values.

- [ ] **Step 2: Run the tests and check that they fail**

Run: `pnpm vitest run test/worker/shares-model.test.ts`
Expected: FAIL, because the module is not found.

- [ ] **Step 3: Implement `worker/shares.ts` and the two types**

- Use `crypto.getRandomValues` and `crypto.subtle.digest`. Both are available in Workers and in Node 22.
- `sameHash` XORs every character code and is false when the lengths differ.

- [ ] **Step 4: Run the tests and check that they pass**

Run: `pnpm vitest run test/worker/shares-model.test.ts && pnpm typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add worker/shares.ts shared/types.ts test/worker/shares-model.test.ts
git commit -m "feat: shared shelf model: ids, owner keys, validation"
```

### Task 2: Share API routes

**Files:**
- Modify: `worker/index.ts` (four routes)
- Modify: `worker/env.ts` (`SHARE_LIMITER?: RateLimit`, `SHARE_WRITES_PER_DAY?: string`)
- Modify: `wrangler.jsonc` (ratelimit `SHARE_LIMITER`, namespace `1003`, 5 per 60 s)
- Test: `test/worker/shares-api.test.ts`

**Interfaces:**
- Consumes: Task 1.
- Produces the HTTP contract in the spec's API table:
  - `POST /api/shares` answers `201 { id, ownerKey }`.
  - `GET` answers `200 PublicShare` or `404`.
  - `PUT` with `Authorization: Bearer <key>` answers `200 { updatedAt }`, `403` or `404`.
  - `DELETE` answers `204`, `403` or `404`.
  - Errors: `400 { error: "invalid" }`, `429 { error: "busy" }` (cap or limiter), `503` (KV failure).

- [ ] **Step 1: Write the failing tests** (fake KV from `test/worker/fakes.ts`, `fakeEnv()`)

```ts
it("creates, reads, updates and deletes a share", async () => {
  const c = await post({ name: "Olena", albums: [album] });              // 201
  const { id, ownerKey } = await c.json();
  expect((await get(id)).status).toBe(200);
  expect(await (await get(id)).json()).toMatchObject({ name: "Olena", albums: [album] });
  expect((await put(id, ownerKey, { name: "Olena B", albums: [] })).status).toBe(200);
  expect(await (await get(id)).json()).toMatchObject({ name: "Olena B", albums: [] });
  expect((await del(id, ownerKey)).status).toBe(204);
  expect((await get(id)).status).toBe(404);
});
it("stores only the key's hash, with a one-year TTL renewed on update", async () => {
  const { id, ownerKey } = await (await post(valid)).json();
  const raw = env.KV.data.get(`share:${id}`)!;
  expect(raw).not.toContain(ownerKey);
  expect(env.KV.ttls.get(`share:${id}`)).toBe(365 * 86400);
  await put(id, ownerKey, valid);
  expect(env.KV.ttls.get(`share:${id}`)).toBe(365 * 86400);
});
it("never sends the owner key or its hash to viewers", async () => {
  const { id, ownerKey } = await (await post(valid)).json();
  const body = await (await get(id)).text();
  expect(body).not.toContain(ownerKey);
  expect(body).not.toContain("keyHash");
});
it("refuses a wrong key with 403 and an unknown id with 404", ...);
it("answers 404 to a badly formed id without reading KV", ...);          // spy on env.KV.get
it("answers 400 to bad JSON, a blank name or a body over 1 MB", ...);
it("refuses the 101st write of the day with 429 busy, but still deletes", ...); // set share-writes:<day> = 100
it("applies SHARE_LIMITER to writes only", ...);                         // limiter stub returning success:false
it("sends no-store on GET and noindex on every share answer", ...);
it("accepts an empty shelf", ...);
```

`post`, `get`, `put` and `del` call `createApp().request(...)` against one shared `env`.

- [ ] **Step 2: Run the tests and check that they fail**

Run: `pnpm vitest run test/worker/shares-api.test.ts`
Expected: FAIL with 404s from the missing routes.

- [ ] **Step 3: Implement the routes in `worker/index.ts`**

- **Cap check:** read `share-writes:<day>` *before* the write. After a successful `POST` or `PUT`, increment it, with
  a 2-day TTL. If the counter write fails, answer `503` and leave the share as written.
- **Body:** read it with `c.req.text()`, and reject when longer than 1,000,000 before `JSON.parse`.
- **Bearer key:** parse `Authorization: Bearer <key>`. A missing header gets `403`.

- [ ] **Step 4: Run the tests and the suite**

Run: `pnpm vitest run test/worker/shares-api.test.ts && pnpm test && pnpm typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add worker/index.ts worker/env.ts wrangler.jsonc test/worker/shares-api.test.ts
git commit -m "feat: share API with owner key, daily write cap and one-year expiry"
```

### Task 3: Client share API and browser storage

**Files:**
- Create: `src/lib/shares.ts`, the client for `/api/shares`
- Create: `src/lib/sharedStore.ts`, for `myShare` and `liked` in IndexedDB
- Modify: `src/lib/store.ts`: `exportShelf()` returns `{ shelf, myShare }`; add `getCoverByKey(key)` and
  `setCoverByKey(key, c)`
- Test: `test/lib/shares.test.ts`

**Interfaces:**
- Produces, in `src/lib/shares.ts`:
  - `class ShareError extends Error { status: number }`
  - `createShare(name: string, albums: Album[]): Promise<{ id: string; ownerKey: string }>`
  - `updateShare(id: string, ownerKey: string, name: string, albums: Album[]): Promise<{ updatedAt: string }>`
  - `deleteShare(id: string, ownerKey: string): Promise<void>`
  - `fetchShare(id: string): Promise<PublicShare | null>`. Returns null on `404`; throws `ShareError` on other
    failures.
  - `toSharedAlbum(a: Album): SharedAlbum`
  - `shareUrl(id: string): string` (`${location.origin}/s/${id}`)
  - `expiresOn(updatedAt: string): Date`, which is `updatedAt` + 365 days
- Produces, in `src/lib/sharedStore.ts`:
  - `interface MyShare { id: string; ownerKey: string; name: string; createdAt: string; updatedAt: string }`
  - `loadMyShare(): Promise<MyShare | null>`, `saveMyShare(s: MyShare)`, `clearMyShare()`
  - `interface LikedShelf { id: string; name: string; count: number; updatedAt: string; savedAt: string; albums: SharedAlbum[]; gone?: true }`
  - `loadLiked(): Promise<LikedShelf[]>`, newest saved first
  - `saveLiked(id: string, share: PublicShare): Promise<void>`, which inserts or refreshes and keeps `savedAt`
  - `refreshLiked(id: string, share: PublicShare): Promise<void>`, which changes only an entry already in the list
  - `removeLiked(id: string)`
  - `markGone(id: string)`

- [ ] **Step 1: Write the failing tests** (`fetch` stubbed with `vi.stubGlobal`; fake-indexeddb as in `store.test.ts`)

```ts
it("sends the owner key only in the Authorization header", ...);   // PUT url has no key; header "Bearer <key>"
it("fetchShare returns null on 404 and throws ShareError(500) on 500", ...);
it("strips albums to SharedAlbum fields", ...);
it("expires a year after the last update", () =>
  expect(expiresOn("2026-11-20T10:00:00Z").toISOString()).toBe("2027-11-20T10:00:00.000Z"));
it("keeps myShare until cleared", ...);
it("saves, refreshes, lists newest first, marks gone and removes liked shelves", ...);
it("refreshLiked ignores shelves that are not in the list", ...);
it("puts myShare in the backup", async () => {
  await saveMyShare(mine);
  expect(JSON.parse(await exportShelf())).toMatchObject({ shelf: expect.any(Array), myShare: mine });
});
```

- [ ] **Step 2: Run the tests and check that they fail**

Run: `pnpm vitest run test/lib/shares.test.ts`
Expected: FAIL, because the modules are not found.

- [ ] **Step 3: Implement both modules and the `store.ts` changes**

- [ ] **Step 4: Run the tests and the suite**

Run: `pnpm vitest run test/lib/shares.test.ts && pnpm test && pnpm typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/shares.ts src/lib/sharedStore.ts src/lib/store.ts test/lib/shares.test.ts
git commit -m "feat: client share API, owner and liked-shelf storage"
```

### Task 4: Covers for shared shelves, in their own cache

**Files:**
- Create: `src/lib/useSharedCovers.ts`
- Modify: `src/lib/useShelf.ts`, to export `coverDeps`, the rate-queued lookup, so both hooks share one queue
- Test: `test/lib/sharedCovers.test.tsx`

**Interfaces:**
- Consumes: `getCoverByKey` and `setCoverByKey` (Task 3), plus `resolveCover`, `coverColor` and `inkFor`.
- Produces: `useSharedCovers(albums: SharedAlbum[]): Record<string, CoverInfo>`, keyed by album id for the views.
  It reads and writes only `scover:<albumKey(artist, title)>`.

- [ ] **Step 1: Write the failing tests**

```tsx
it("stores shared covers under scover:<artist|title>, never cover:<id>", ...);
it("does not change the viewer's own cover when a shared album has the same id but another artist", async () => {
  await setCover("discogs:138667", own);                       // viewer's own cover
  renderHook(() => useSharedCovers([{ ...heaven, artist: "Someone Else" }]));
  await waitFor(() => expect(fetchCover).toHaveBeenCalled());
  expect(await getCover("discogs:138667")).toEqual(own);
});
it("reuses a cached shared cover without a lookup", ...);
```

Mock `fetchCover` with `vi.mock("../../src/lib/api", ...)`, as `record.test.tsx` does. Stub `coverColor` to return
null.

- [ ] **Step 2: Run the tests and check that they fail**

Run: `pnpm vitest run test/lib/sharedCovers.test.tsx`
Expected: FAIL, because the module is not found.

- [ ] **Step 3: Implement `useSharedCovers`**

It is the same loop as `useShelf`'s cover pass, with the key swapped and no shelf state.

- [ ] **Step 4: Run the tests and the suite**

Run: `pnpm vitest run test/lib/sharedCovers.test.tsx && pnpm test && pnpm typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/useSharedCovers.ts src/lib/useShelf.ts test/lib/sharedCovers.test.tsx
git commit -m "feat: shared-shelf covers in their own cache"
```

### Task 5: Read-only mode and per-shelf paths in the existing views

**Files:**
- Modify: `src/lib/paths.ts`, `src/components/Shelf.tsx`, `CrateView.tsx`, `SpinesView.tsx`, `GridView.tsx`,
  `RecordView.tsx`
- Test: `test/ui/readonly.test.tsx`

**Interfaces:**
- Produces, in `paths.ts`:
  - `interface ShelfPaths { record(a: SharedAlbum): string; crateKey: string; scrollKey: string }`
  - `OWN_PATHS: ShelfPaths`, which is `recordPath`, `"vs:crate"` and `"vs:scroll"`
  - `sharedPaths(id: string): ShelfPaths`, which is `/s/<id>/r/<album id with ":" → "-">`, `vs:crate:s:<id>` and
    `vs:scroll:s:<id>`
- Changes signatures:
  - `rememberScroll(key = "vs:scroll")`
  - `CrateView`, `SpinesView` and `GridView` get an optional `paths?: ShelfPaths`, defaulting to `OWN_PATHS`
  - `ShelfView` gets `readOnly?: boolean` and `paths?: ShelfPaths`
  - `RecordView` makes `onRemove?` optional and gets `backTo?: string` (default `"/shelf"`) and `backLabel?: string`.
    The default back label is today's logic. Escape navigates to `backTo`.

- [ ] **Step 1: Write the failing tests**

```tsx
it("read-only shelf has no add results and never writes view or sort preferences", async () => {
  localStorage.setItem("vs:view", "grid");
  render(<MemoryRouter><ShelfView albums={albums} covers={{}} resolved={150} readOnly paths={sharedPaths("AbCdEfGhIj")} /></MemoryRouter>);
  expect(screen.getByTestId("grid-view")).toBeInTheDocument();        // starts from own preference
  await userEvent.click(screen.getByRole("button", { name: "Spines" }));
  await userEvent.click(screen.getByRole("button", { name: "ARTIST" }));
  expect(localStorage.getItem("vs:view")).toBe("grid");
  expect(localStorage.getItem("vs:sort")).toBeNull();
});
it("a crate on a shared shelf remembers its place under vs:crate:s:<id> only", ...);
it("record links on a shared shelf go to /s/<id>/r/<record>", ...);
it("RecordView without onRemove has no Remove button; back link and Escape go to backTo", ...);
```

For the sort button name, check how `SortPills` labels the "Artist" pill before asserting.

- [ ] **Step 2: Run the tests and check that they fail**

Run: `pnpm vitest run test/ui/readonly.test.tsx`
Expected: FAIL

- [ ] **Step 3: Implement**

- `ShelfView`: when `readOnly`, skip the `writePref` calls, don't render `AddSearch`, and set the empty copy to
  "This shelf is empty."
- The views take every record link and storage key from `paths`.

- [ ] **Step 4: Run the tests and the suite**

Run: `pnpm vitest run test/ui/readonly.test.tsx && pnpm test && pnpm typecheck`
Expected: PASS. All existing tests are unchanged, since the defaults keep today's behaviour.

- [ ] **Step 5: Commit**

```bash
git add src/lib/paths.ts src/components/Shelf.tsx src/components/CrateView.tsx src/components/SpinesView.tsx src/components/GridView.tsx src/components/RecordView.tsx test/ui/readonly.test.tsx
git commit -m "feat: read-only mode and per-shelf paths for the shelf and record views"
```

### Task 6: Shared shelf page and shared record page

**Files:**
- Create: `src/lib/useSharedShelf.ts`, `src/components/SharedShelfPage.tsx`, `src/components/SharedRecordPage.tsx`,
  `src/components/SharedBar.tsx`
- Modify: `src/App.tsx` (routes `/s/:id` and `/s/:id/r/:recordId`), `src/theme.css` (`/* Shared bar */`)
- Test: `test/ui/shared.test.tsx`

**Interfaces:**
- Consumes: Tasks 3, 4 and 5.
- Produces:
  - `useSharedShelf(id: string): { status: "loading" | "ok" | "gone" | "missing" | "offline"; shelf: PublicShare | null; liked: boolean; toggleLiked(): Promise<void> }`
    - `ok`: fetched. If liked, the stored copy is refreshed.
    - `gone`: a 404 with a liked copy, which is shown.
    - `missing`: a 404 and not liked.
    - `offline`: fetching failed but a liked copy exists, which is shown and not marked gone.
    - The first fetch for an id is kept in a module-level `Map` for the page session, so going from the shelf to a
      record and back doesn't refetch. A reload does.
- `SharedBar` shows:
  - the name and "<n> records · updated <relative date>"
  - "Save to Liked Shelves" or "Saved ✓"
  - "← My shelf", linking to `/shelf` if the viewer's own shelf has records, otherwise `/`
  - when `status === "gone"`, a "no longer shared" tag

- [ ] **Step 1: Write the failing tests** (`fetchShare` mocked; fake-indexeddb)

```tsx
it("shows the shared shelf read-only with its bar", ...);            // name, "150 records", no "Remove", no add results
it("saves to and removes from Liked Shelves", ...);                   // button text flips; loadLiked() changes
it("says this shelf isn't shared any more for an unknown link", ...); // status missing
it("shows the saved copy marked no longer shared when a liked link is gone", ...);
it("shows the saved copy, not marked gone, when the server can't be reached", ...);
it("shows This shelf is empty. for a shared empty shelf", ...);
it("leaves the viewer's own storage untouched while browsing", ...);  // shelf, vs:* keys, cover:* unchanged
it("record page inside a share: no Remove, back link '← <name>' to /s/<id>", ...);
it("record page filters recommendations against the viewer's own shelf", ...);  // reuse api mock from record.test
it("record not in the share says This record isn't on this shelf.", ...);
it("← My shelf goes to / when the viewer has no shelf", ...);
```

- [ ] **Step 2: Run the tests and check that they fail**

Run: `pnpm vitest run test/ui/shared.test.tsx`
Expected: FAIL

- [ ] **Step 3: Implement the hook, the two pages, the bar and the routes**

- The shared record page loads the viewer's shelf with `loadShelf()` for the recommendations filter, not with
  `useShelf()`, which would start the viewer's cover loop.

- [ ] **Step 4: Run the tests and the suite**

Run: `pnpm vitest run test/ui/shared.test.tsx && pnpm test && pnpm typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/useSharedShelf.ts src/components/SharedShelfPage.tsx src/components/SharedRecordPage.tsx src/components/SharedBar.tsx src/App.tsx src/theme.css test/ui/shared.test.tsx
git commit -m "feat: shared shelf and shared record pages with Save to Liked"
```

### Task 7: Liked Shelves page and header link

**Files:**
- Create: `src/components/LikedPage.tsx`
- Modify: `src/App.tsx` (`/liked`), `src/components/Header.tsx`, `src/theme.css`
- Test: `test/ui/liked.test.tsx`

**Interfaces:**
- Consumes: `loadLiked` and `removeLiked` (Task 3).
- Header nav order: Shelf · Liked · Add. "Liked" is shown only when `loadLiked()` is non-empty or the path is
  `/liked`.

- [ ] **Step 1: Write the failing tests**

```tsx
it("lists liked shelves newest first with name, count and updated date, linking to /s/<id>", ...);
it("marks shelves that are no longer shared", ...);
it("Remove takes a shelf off the list only", ...);
it("shows Liked in the header only when the list is not empty", ...);
it("says there are no liked shelves yet on an empty list", ...);
```

- [ ] **Step 2: Run the tests and check that they fail**

Run: `pnpm vitest run test/ui/liked.test.tsx`
Expected: FAIL

- [ ] **Step 3: Implement**

- [ ] **Step 4: Run the tests and the suite**

Run: `pnpm vitest run test/ui/liked.test.tsx && pnpm test && pnpm typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/LikedPage.tsx src/App.tsx src/components/Header.tsx src/theme.css test/ui/liked.test.tsx
git commit -m "feat: Liked Shelves page and header link"
```

### Task 8: Share panel on the owner's shelf

**Files:**
- Create: `src/components/SharePanel.tsx`
- Modify: `src/components/Shelf.tsx` (the toolbar button in `ShelfPage`, never in read-only mode),
  `src/components/SharedShelfPage.tsx` (the owner note), `src/theme.css` (the panel, plus a bottom sheet at
  ≤ 640 px)
- Test: `test/ui/sharePanel.test.tsx`

**Interfaces:**
- Consumes: Task 3.
- Produces: `SharePanel({ albums }: { albums: Album[] })`. Its states:
  - **Not shared:** the "Share" button opens a panel with a name field (default "My shelf", `maxLength` 60) and
    "Create link".
  - **Shared:** the button reads "Shared". The panel shows:
    - the link, with "Copy link" (`navigator.clipboard.writeText`)
    - "Updated <date> · Expires <date>"
    - "Update shared shelf"
    - "Stop sharing", followed by an inline "Yes, stop sharing" confirmation
- On `/s/<id>`, when `loadMyShare()?.id === id`, the page shows "This is your shared shelf" and
  "Update shared shelf".

- [ ] **Step 1: Write the failing tests** (`src/lib/shares` mocked)

```tsx
it("creates a link once, stores myShare and shows the link", async () => {
  // double click on "Create link": createShare called once
});
it("disables Create and Update when the name is blank", ...);
it("updates with the current shelf and name and shows the new expiry", ...);  // expiresOn(updatedAt)
it("stops sharing only after confirmation and clears myShare", ...);
it("clears myShare and offers Create link again when update answers 404 or 403", ...);
it("shows This is your shared shelf on the owner's own link", ...);
```

- [ ] **Step 2: Run the tests and check that they fail**

Run: `pnpm vitest run test/ui/sharePanel.test.tsx`
Expected: FAIL

- [ ] **Step 3: Implement**

- [ ] **Step 4: Run the tests and the suite**

Run: `pnpm vitest run test/ui/sharePanel.test.tsx && pnpm test && pnpm typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/SharePanel.tsx src/components/Shelf.tsx src/components/SharedShelfPage.tsx src/theme.css test/ui/sharePanel.test.tsx
git commit -m "feat: share panel: create link, update, stop sharing"
```

### Task 9: noindex for shared pages, then the full flow in the browser

**Files:**
- Create: `public/_headers`
- Test: `test/worker/headers.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
it("marks /s/* pages noindex", () =>
  expect(readFileSync("public/_headers", "utf8")).toMatch(/^\/s\/\*\n\s+X-Robots-Tag: noindex$/m));
```

- [ ] **Step 2: Run the test and check that it fails, then create `public/_headers`, then run it and check that it passes**

Run: `pnpm vitest run test/worker/headers.test.ts`
Expected: FAIL, then PASS.

- [ ] **Step 3: Walk the flow in the browser** (dev server on port 5199)

1. In the main tab: open the shelf, click Share, use the name "Konstie", Create link, and copy it.
2. In a fresh context: clear IndexedDB with `indexedDB.deleteDatabase("keyval-store")` and clear localStorage.
3. Open the link at 375 px and at desktop width:
   - The bar shows the name and the count.
   - The crate, spines and grid views work.
   - A record page shows "← Konstie" and no Remove button.
4. Save to Liked Shelves. "Liked" appears in the header, and `/liked` lists the shelf.
5. "← My shelf" goes to `/`, because this context has no shelf of its own.
6. Back in the main tab: add a record, then Update shared shelf. Reload the link in the other context: the count goes
   up by one.
7. Stop sharing, then reload the link: "This shelf isn't shared any more." The liked copy shows "no longer shared".

Expected: every check above holds, and there is no sideways scroll at 375 px.

- [ ] **Step 4: Commit**

```bash
git add public/_headers test/worker/headers.test.ts
git commit -m "feat: keep shared shelf pages out of search engines"
```
