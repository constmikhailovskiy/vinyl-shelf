# Reshelved: the wishlist

Date: 2026-11-21. Status: for the owner's approval. Behaviour, claim storage and "show only on tap" agreed in conversation; builder check folded in;
anything marked *(my call)* was filled in by Claude and can be overruled.

## Why

Some people keep their shelf as their **real** record collection, not just a picture of what it could look like. They
want a second list next to it: records they don't own yet and would love to **receive as presents**. Friends and family
see it through the same share link, and can quietly say "I'll bring this" so two people don't bring the same record.
Nothing is bought through the site.

## Goals

- **The list:**
  - A **Wishlist** next to the shelf, always available, even with an empty shelf *(changed 2026-11-21 at the owner's request; first designed to wait for a first record)*.
  - **Adding:** "Add to wishlist" in search, and "＋ Wish" on recommendations ("Not on your shelf yet").
  - **"Got it"** moves a record from the wishlist onto the shelf. **"Remove"** takes it off the list.
- **Sharing:** the share link shows the wishlist next to the shelf. "Update shared shelf" uploads both, so there is
  still one link and one manual update.
- **Claims:**
  - A viewer can tap **"I'll bring this"** on a wishlist record.
  - Other viewers then see "Someone's bringing this" and can't claim it.
  - The viewer who claimed sees "You're bringing this · Undo".
  - **The owner never sees claims**, on their own wishlist or on their own share link.

## Non-goals

- Buying, prices, shop links, delivery addresses, notifications or reminders.
- Sign-in for friends.
- Notes, priorities or quantities per wishlist record; more than one wishlist.
- Claims the owner can see, or that someone other than the claimer can undo.

## Anti-goals (failures even if it works)

- The owner learns which records are claimed through anything the site shows them.
- Wishlist records count as, or get mixed into, the owner's shelf. That includes counts, crate, sort and backups of the
  shelf.
- A claim blocks or is wiped by the owner's "Update shared shelf". The only exception: a record that left the wishlist
  loses its claim (see below).
- Claims let anyone fill the site's KV quota.

## Constraints

- Same stack: Workers + KV, IndexedDB, React. No new dependency or service.
- The existing share rules still hold: owner key hashed, JSON-only writes, byte limit before reading, the per-IP limiter,
  the site-wide daily write cap, one-year expiry.
- Tests stay offline.

## Approaches considered (claims storage)

1. **Inside the shared shelf's KV entry.** Every claim rewrites the whole shelf. The owner's next update would wipe
   claims unless the server merges them. Rejected as fragile.
2. **A separate KV entry per share, `claims:<shareId>` (chosen).** It is small, the owner's updates never touch it, and
   the owner's browser never asks for it. Two friends claiming the same record in the same second can both "succeed";
   that's rare, and the second one sees it on their next visit.
3. **A Durable Object** for exact, atomic claims. It's new infrastructure to set up and run, too much for a few presents.
   Rejected.

## Design

### Wishlist records

- A wishlist record is an `Album` (the same type as the shelf) with an extra `wishedAt: string`. Its id is always
  `deezer:<id>`.
- **From search:** the result is already a Deezer album.
- **From recommendations:** "＋ Wish" looks the record up **when tapped**, not before *(my call, after the builder
  check: no search request per card on every record page)*.
  - The lookup goes through the existing search (`/api/search`) and takes the result whose `albumKey(artist, title)`
    matches.
  - With no match, the card says "Couldn't find this one to wish for" and nothing is saved, so "Got it" always has a
    real album to put on the shelf.
  - **On a friend's shared record page:** "＋ Wish" shows there too, when the viewer has a shelf of their own. It writes
    only to the viewer's own wishlist, an explicit tap the viewer chose *(my call)*.
  - **Not on a friend's shared Wishlist tab:** there the claim button is the action *(my call)*.
- **Duplicates, matched by `albumKey(artist, title)`, not by id:** a record already on the shelf or already wished can't
  be wished again. The button reads "On your shelf" or "Wished ✓".
- **Arriving another way** *(my call, after the builder check)*: whenever the shelf gains a record whose `albumKey`
  matches a wish, that wish is removed automatically. That covers "Add" in search, a Discogs import and "Got it". Its
  claim then goes at the next "Update shared shelf", as for "Got it".
- **Storage:** IndexedDB key `wishlist`, an array of up to 500 records, newest first. It's separate from `shelf`.
  - It is never counted, sorted, crated or shown on the shelf.
  - *(my call)* `exportShelf()` adds it as `{ shelf, wishlist, myShare }`.
- **Covers:** the same cover lookup, cached under the existing `cover:<id>` keys (the `deezer:` ids are the record's own).
- **No gate** *(changed 2026-11-21)*: the Wishlist link and the Wish buttons are always there, also with an empty shelf
  and for a visitor on a friend's record page. It was first gated on a shelf with a record; the owner dropped that.

### Wishlist page (owner)

- **Route `/wishlist`**, linked in the header as **Shelf · Wishlist · Liked · Add a record**, always.
- **Layout:** a grid of covers, two columns on phones. Each card shows the cover, artist, title and year, plus
  **"Got it"** and **"Remove"**.
- **No record pages** for wishlist records *(my call)*. They aren't on the shelf, so the card is the whole view.
- **"Got it":**
  - Removes the record from `wishlist` and adds it to `shelf` with `dateAdded` set to now.
  - The card leaves with a short "On your shelf ✓" note.
  - The claim is cleared at the owner's next "Update shared shelf" (see Claims).
- **Empty state:** "Nothing on your wishlist yet. Add records from search or from a record's suggestions."

### Sharing the wishlist

- **Format:** `SharedShelf` and the share API body gain `wishlist: SharedAlbum[]` (0–500 items, same `id` rule,
  unique). An old body without `wishlist` is treated as `[]`.
- **Size:** the existing 1 MB body limit covers both lists.
- **`PublicShare`** gains `wishlist`.
- **The shared page `/s/:id`:**
  - A two-tab switch in the bar: **Shelf (150) · Wishlist (12)**. The Wishlist tab shows only when it isn't empty.
  - The Wishlist tab is the same grid, read-only, with claim buttons for viewers.
- **Liked Shelves** store the wishlist too, so it's there offline. Claims are always fetched live and never cached.

### Claims

- **Storage** *(changed after the final review)*: one KV entry per claim, `claims:<shareId>:<albumId>`, holding
  `{ at, keyHash }` as metadata and expiring after 60 days (`expirationTtl`). A claim, an Undo or an owner's prune
  writes only its own key. With one shared map, two friends claiming different records within a minute could erase
  each other through KV's eventual consistency. Reading is one `list` by prefix, and only after "Show what's taken".
- **API:**

| Method and path | Body / headers | Answer |
|---|---|---|
| `GET /api/shares/:id/claims` | — | `200 { claimed: { [albumId]: fingerprint } }` (live claims only, see below: no times, no hashes), `404` |
| `POST /api/shares/:id/claims/:albumId` | `content-type: application/json`, body `{}` | `201 { claimKey }`, `409` if already claimed, `404` if the share is gone or the record isn't on its wishlist |
| `DELETE /api/shares/:id/claims/:albumId` | `Authorization: Bearer <claimKey>` | `204`, `403`, `404` |

- **`albumId` in the path** is written as in record links: `deezer-123` for the id `deezer:123`, converted with the
  existing `recordIdFromPath`. It is then checked against the album id rule
  (`^(discogs|deezer|mb-rg):[A-Za-z0-9-]{1,64}$`) *(my call, after the builder check)*.
- **`GET` answers `{ claimed: { [albumId]: string } }`**, where the value is the first 8 hex characters of that claim's
  key hash. A viewer's browser hashes its own key and compares, so it knows "this claim is mine" even after a record was
  dropped, re-added and claimed by someone else. Eight characters of a hash of a random key reveal nothing *(my call,
  after the builder check)*.

- **Keys:** a `claimKey` is 32 random bytes in base64url; only `sha256(claimKey)` is stored, as for owner keys.
- **Owner updates:** a `PUT` on the share prunes claims whose record left the wishlist. One extra KV write, and only when
  something was pruned. This is how "Got it" clears a claim.
- **Limits:**
  - Claim writes go through `SHARE_LIMITER`. `POST` counts towards the daily share-write cap (`SHARE_WRITES_PER_DAY`).
    `DELETE` (Undo) is never refused by the cap, like Stop sharing. The prune write during an owner `PUT` doesn't count
    *(my call)*.
  - **Stop sharing** also deletes `claims:<id>` *(my call)*.
  - `POST` needs a JSON content type, so a cross-site form can't claim.
  - `albumId` must match the share id rules.
- **Headers:** responses carry `X-Robots-Tag: noindex`; `GET` also sends `Cache-Control: no-store`.
- **Viewer's browser:**
  - IndexedDB `myClaims` holds `{ shareId, albumId, claimKey, at }[]`. An entry is dropped once it is 60 days old, or
    when the server's `claimed` map doesn't list it with this key's hash prefix.
  - **Buttons:** "I'll bring this" when unclaimed, "Someone's bringing this" (disabled) when another viewer has claimed,
    and "You're bringing this · Undo" when this browser holds the key.
- **Shown only on tap (owner's decision):** a shared Wishlist tab never shows claims by itself.
  - A quiet line above the grid reads **"Planning a present? Show what's taken"**. Only after a visitor taps it does the
    page fetch claims and show "Someone's bringing this" or "You're bringing this · Undo".
  - The choice is remembered for that link for the rest of the browser session (`sessionStorage`
    `vs:claims:<shareId>`).
  - Until then every record shows "I'll bring this". If it's already taken, the `409` answer reveals it:
    "Someone's already bringing this — pick another?"
  - This way the owner, opening their own link on another device or browser, only sees claims by deliberately asking
    to spoil the surprise.
- **The owner never sees claims:**
  - The owner's `/wishlist` never calls the claims API.
  - On the owner's own share link (`myShare.id === id`), the shared page doesn't fetch claims and shows no claim UI.
  - Their own link shows no "Show what's taken" line at all.
  - *(stated limits)* On another device the owner can still tap "Show what's taken" on purpose; and someone technical
    could call the claims API. The site never shows claims unasked.
- **Privacy page:** a new paragraph says claims are anonymous, stored only as "this record is claimed" with a hashed undo
  key, and disappear after 60 days or when the record leaves the wishlist.

## Testing

- **Worker:**
  - Claim, read, conflict (`409`), undo with the right or wrong key, and an unknown record or share (`404`).
  - A claim older than 60 days is treated as gone.
  - An owner `PUT` that drops a record also drops its claim.
  - `GET` never returns hashes or times.
  - A non-JSON `POST` gets `415`.
  - The limiter and the daily cap apply to claim writes.
  - A share body without `wishlist` still works.
- **Client:**
  - Wish from search and from a recommendation; a recommendation with no Deezer match shows no button.
  - No duplicate wishes.
  - "Got it" moves the record to the shelf; "Remove" removes it.
  - The gate hides everything with an empty shelf.
  - Shared wishlist tab: no claims are fetched or shown until "Show what's taken" is tapped. Claim, others' view and
    undo. A `409` reveals that the record is taken.
  - The owner's own link shows no claim UI and makes no claims request.
  - Liked copies include the wishlist.
- **Browser:** the owner wishes two records and updates the share. A fresh viewer claims one. A second fresh viewer sees
  it taken. The owner's own views show nothing. "Got it" then an update drops the claim. Check at phone and desktop
  width.

## Left to the builder

- Card and tab styling within the current Graphite & bone look.
- Exact wording of quiet errors, for example if a claim fails or the record was just taken.
- Component split. Expected: `WishlistView` (shared by the owner page and the shared tab), `WishButton`, `ClaimButton`.
