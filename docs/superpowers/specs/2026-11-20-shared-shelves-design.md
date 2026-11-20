# Vinyl Shelf: shared shelves

Date: 2026-11-20. Status: for the owner's approval. Approach, behaviour and expiry agreed in conversation; a fresh-context builder check
was folded in. Anything marked *(my call)* was filled in by Claude and can be overruled.

## Why

Before deploying, the owner wants people to be able to **show their shelf to other people with a link**. The
recipient sees the shelf as the owner does and can keep it in a **Liked Shelves** list. They can't edit it. Their own
shelf stays untouched, and getting back to it is one tap.

Today the shelf lives only in the visitor's browser (IndexedDB key `shelf`). There are no accounts, and the server
stores no personal data, only the per-album cache (covers, facts, recommendations). Sharing is the first feature
where the server keeps a visitor's data.

## Goals

- **Share:**
  - A **Share** button on your own shelf creates a link, `/s/<id>`, that shows a copy of your shelf under a name you
    choose.
  - **The link stays the same.** **Update shared shelf** re-uploads your current shelf to it, and **Stop sharing**
    deletes it. Only the browser that created the link can do either.
  - Viewers see the update the next time they open or reload the link. Because of KV's propagation delay, that can
    take up to about a minute after the update. A page that is already open does not refetch: nothing syncs in
    the background *(my call, after the builder check)*.
- **View:**
  - Anyone with the link sees the shelf read-only, with the same views as their own: crate on phones, spines, grid,
    sort, search, and record pages with fun facts and recommendations.
  - A bar at the top shows the shelf's name, its record count and when it was last updated, with
    **Save to Liked Shelves** and **← My shelf**.
- **Liked Shelves:**
  - Saved shelves live in the viewer's browser in a **Liked** list, reached from the header. They are read-only, and
    each can be removed from the list.
  - Opening one refreshes it from its link. If the owner stopped sharing, the viewer keeps the last copy, marked
    "no longer shared".
- **Expiry (owner's decision):** a shared link expires one year after its last create or update. Every update restarts
  the year. Viewers who saved an expired shelf keep their last copy, marked "no longer shared".
- **Never mixed:** a shared or liked shelf never changes the viewer's own shelf, their view preferences or their crate
  position.

## Non-goals

- Accounts, sign-in, or editing from another device.
- Live syncing and comments. Also following a person rather than a single link.
- A public directory or search across shared shelves. Nothing lists shares.
- Copying a liked shelf into your own shelf.
- A restore-from-backup screen. The backup file includes the owner key *(my call)*, but restoring it stays a later
  feature, as before.

## Anti-goals (failures even if it works)

- A viewer's own shelf, crate position or view choice changes because they browsed someone else's shelf.
- The owner key appears in a URL, the shared data, logs or the page someone else sees.
- Links can be guessed or listed.
- Anyone without the owner key can change or delete a share.
- Someone floods storage through the share endpoint and uses up the free KV write quota.

## Constraints

- Cloudflare Workers + KV, as today. No new service, key or dependency.
- **Free-plan budget:** KV allows 1,000 writes a day. A create, update or delete is one write each. Reads (viewing)
  are cheap: 100,000 a day.
- **KV is eventually consistent:** an update can take up to about 60 seconds to reach other locations.
- Tests stay offline (Vitest, fake KV, `routeFetch`).

## Approaches considered

1. **One KV entry per shared shelf (chosen).** The key is the random id; the value holds the name, the albums, the
   update time and the owner-key hash. It uses the store the site already has, costs one write per change, and an
   entry can hold up to 25 MB (a 150-record shelf is about 25 KB).
2. **The shelf compressed into the link.** Nothing is stored and nothing needs deleting, but the link is thousands of
   characters long and **can't be updated in place**, which the owner wants. Rejected.
3. **Cloudflare D1 (SQLite).** Useful for queries across shelves, such as a directory or "most shared albums", none
   of which is a goal. It is extra setup for whole-object reads and writes. Rejected for now; moving later is easy.

Accounts were never an option: the site deliberately has none, and the owner key is the lightweight stand-in for "this
link is mine".

## Design

### What a shared shelf contains

```ts
interface SharedShelf {        // stored at KV key `share:<id>`
  v: 1;
  name: string;                // 1–60 characters after trimming
  albums: SharedAlbum[];       // 0–5,000
  createdAt: string;           // ISO time
  updatedAt: string;           // ISO time
  keyHash: string;             // SHA-256 of the owner key, hex. Never sent to viewers.
}
// Written with expirationTtl = 365 days on every POST and PUT, so the year restarts with each update.
type SharedAlbum = Pick<Album, "id" | "artist" | "title" | "year" | "labels" | "catalogNos" | "format" | "discs"
  | "dateAdded" | "discogsReleaseId" | "mbReleaseGroupId" | "deezerAlbumId">;
```

- **Agreed:** the name and the dates added are shared. Covers, facts and recommendations are not stored with the
  share; the viewer's browser gets them from the shared cache, as for its own shelf.
- **Validation** uses a zod schema, so unknown fields are dropped and the size is capped *(my call)*:
  - `id` must match `^(discogs|deezer|mb-rg):[A-Za-z0-9-]{1,64}$`, the shapes `recordIdFromPath` understands, and
    no two albums in a share may have the same `id`
  - artist and title ≤ 300 characters each
  - ≤ 10 labels and ≤ 10 catalogue numbers, each ≤ 100 characters
  - `discs` between 1 and 20
  - the whole request body ≤ 1 MB, which holds 5,000 typical albums

### Worker API

| Method and path | Body / headers | Answer |
|---|---|---|
| `POST /api/shares` | `{ name, albums }` | `201 { id, ownerKey }` |
| `GET /api/shares/:id` | — | `200 { name, albums, createdAt, updatedAt }` or `404` |
| `PUT /api/shares/:id` | `Authorization: Bearer <ownerKey>`, `{ name, albums }` | `200 { updatedAt }`, `403` (wrong key), `404` |
| `DELETE /api/shares/:id` | `Authorization: Bearer <ownerKey>` | `204`, `403`, `404` |

- **Ids and keys:**
  - The id is 10 characters from `[A-Za-z0-9]`, from `crypto.getRandomValues`, so about 59 bits.
  - The owner key is 32 random bytes in base64url.
  - The server stores only `sha256(ownerKey)` and compares hashes in constant time *(my call)*.
  - An id that doesn't match `^[A-Za-z0-9]{10}$` gets `404` without a KV read.
- **Rate limit:**
  - A new `SHARE_LIMITER` binding allows 5 requests a minute per IP, for `POST`, `PUT` and `DELETE` only.
  - Over the limit gets `429`. With no binding (local dev), there is no limit, as with the existing limiters.
- **Daily cap** *(my call, after the builder check)*:
  - A per-IP limit alone doesn't protect the free plan's 1,000 KV writes a day, and those writes are shared with
    covers, facts, recommendations and the spend counter.
  - So `share-writes:<UTC day>` counts share writes, with a 2-day TTL, like the spend counter. `POST` and `PUT` are
    refused with `429 { error: "busy" }` once 100 have happened that day. `DELETE` is never refused.
  - Each counted write costs one more KV write, so sharing uses at most about 200 of the 1,000 a day. The cap is set
    by `SHARE_WRITES_PER_DAY`, default 100, so it can be raised on the paid plan.
- **Response headers:**
  - `GET` answers carry `Cache-Control: no-store`, so an update shows on the next open.
  - Every `/api/shares` answer and every `/s/*` page carries `X-Robots-Tag: noindex`. For `/s/*`, the builder chooses
    between a `public/_headers` file and adding `/s/*` to `run_worker_first`.
- **Errors:**
  - Bad JSON or failed validation gets `400 { error: "invalid" }`.
  - A KV failure gets `503`.
  - The client shows quiet messages, as elsewhere in the site.
- **No listing:** no endpoint lists shares.

### In the owner's browser

- IndexedDB key `myShare`: `{ id, ownerKey, name, createdAt, updatedAt }`. There is one share per browser.
- **On the shelf toolbar:**
  - Not shared yet: a **Share** button. It opens a small panel with a name field ("My shelf" filled in, 60 characters
    at most) and **Create link**.
  - Shared: the button reads **Shared**. Its panel shows:
    - the link, with **Copy link**
    - "Updated <date>"
    - **Update shared shelf**, which uploads the current shelf and name
    - **Stop sharing**, which asks for confirmation, then deletes the share and clears `myShare`
  - The panel shows "Expires <date>", one year after the last update.
  - When `PUT` or `DELETE` answers `404` (the share is gone, for example expired) or `403` (the key no longer matches), `myShare` is
    cleared and the panel offers **Create link** again *(my call)*.
- **Backup:** `exportShelf()` includes `myShare` (`{ shelf, myShare }`) *(my call)*. Restoring is out of scope.
- **Phones:** the panel is a bottom sheet. Everything in it is ≥ 44 px.

### In the viewer's browser

- **Routes:**
  - `/s/:id` shows the shared shelf.
  - `/s/:id/r/:recordId` shows a record page inside it.
  - `/liked` shows the Liked Shelves list.
- **Header:** the nav becomes **Shelf · Liked · Add**. "Liked" is shown only when the list isn't empty, or on `/liked`
  *(my call)*.
- **Shared shelf page (`/s/:id`):**
  - **The bar:** the name, "<n> records · updated <relative date>", **Save to Liked Shelves** (or **Saved ✓**, which
    removes it again), and **← My shelf**. **← My shelf** goes to `/shelf`, or to `/` when the viewer has no shelf of
    their own.
  - **The body:** the same shelf views in read-only mode. There is no Add, no add-by-search results under the search
    field, and no Remove.
    - The search field still filters the shared shelf.
    - Sort and the view switch (spines, grid, crate) **start from** the viewer's own preferences: they are about
      *how* they like to look. Changing them on a shared shelf is kept in memory only and never written to
      `vs:view`, `vs:view:phone` or `vs:sort` *(my call, after the builder check)*.
  - **Crate position and scroll** are remembered per shelf (`vs:crate:s:<id>`, `vs:scroll:s:<id>`), never in the
    viewer's own keys.
  - **Covers** resolve through the same `/api/cover` lookup, but are cached in the viewer's IndexedDB under a separate
    key, `scover:<albumKey(artist, title)>`. The shared shelf never reads or writes the viewer's own `cover:<id>`
    entries. A shared album's id comes from someone else and could match one of the viewer's albums with different
    details *(my call, after the builder check)*.
  - **Loading:** a quiet placeholder.
  - **Unknown or deleted link:** "This shelf isn't shared any more." If it was in Liked, the last saved copy is shown
    with the same note.
- **Record page inside a shared shelf (`/s/:id/r/:recordId`):**
  - It is the same `RecordView`, with no **Remove from shelf**.
  - The back link reads "← <shelf name>" and returns to `/s/:id`. On a phone the sleeve header is shown as for your
    own records.
  - "Not on your shelf yet" filters recommendations against **the viewer's own shelf**, so it suggests records new to
    *them*.
- **Liked Shelves (`/liked`):**
  - The list is stored in IndexedDB under `liked`:
    `{ id, name, count, updatedAt, savedAt, albums, gone?: true }[]`. It keeps the last copy of each shelf so it still
    opens when the link is gone or the visitor is offline.
  - Each row shows the name, count and updated date, and opens `/s/:id`. Each has **Remove**, which only takes it out
    of the list. The newest saved is on top.
  - Opening a liked shelf fetches the latest copy and refreshes the stored one. A `404` sets `gone`.
- **Your own share link:** opening `/s/<your id>` shows the read-only view, plus a note "This is your shared shelf"
  and **Update shared shelf** *(my call)*.

### Read-only mode in code (for the builder)

- `ShelfView` gets `readOnly`. When it is set, `searchAlbums` and `onAdd` are absent and the empty-shelf copy changes.
- `CrateView`, `SpinesView` and `GridView` get a `paths` object:
  - `record(album)` builds the record link. Own shelf: `/r/...`. Shared shelf: `/s/:id/r/...`.
  - `crateKey` and `scrollKey` name the storage keys, so own and shared positions never collide.
- `RecordView` gets `onRemove` as optional (absent means no button), plus `backTo` and `backLabel`.

## Testing

- **Worker** (fake KV):
  - Create, read, update and delete.
  - Wrong key gives `403`. Unknown id gives `404`. A badly formed id gives `404` without a KV read.
  - Validation caps: 5,001 albums, a 61-character name, oversize fields.
  - `POST` and `PUT` write with `expirationTtl` = 365 days.
  - The owner key and `keyHash` never appear in a `GET` answer.
  - The rate limiter applies to writes only.
  - `noindex` and `no-store` headers.
- **Client:**
  - Share, update and stop sharing, with `myShare` stored and cleared.
  - The shared shelf renders read-only, with no Add and no Remove.
  - Save to Liked, then remove from Liked.
  - A liked shelf whose link answers `404` shows the last copy, marked "no longer shared".
  - Browsing a shared shelf, including changing view or sort there, leaves `shelf`, `vs:view*`, `vs:sort`,
    `vs:crate` and every `cover:<id>` entry unchanged.
  - A share whose album has an id matching the viewer's own album but a different artist doesn't change the viewer's
    cover.
  - Ids are validated: bad formats and duplicate ids get `400`.
  - The daily share-write cap gives `429 busy` on the 101st `POST` or `PUT`, and `DELETE` still works.
  - The shared record page filters recommendations against the viewer's shelf.
  - The back link returns to `/s/:id`.
- **Browser:** share from one profile, then open the link in a clean one at phone and desktop widths. Check save,
  return, update from the owner, and stop sharing.

## Left to the builder

- Exact copy of quiet messages, beyond the strings above.
- The panel and bottom-sheet styling, within the existing Graphite & bone look.
- Whether the share panel is its own component file (expected) and how its state is organised.
- The `SHARE_LIMITER` namespace id.
- A cover-loading hook for shared shelves next to `useShelf`.
- The Escape key and back link in `RecordView` follow `backTo`.
