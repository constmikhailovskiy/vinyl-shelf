# Reshelved: Link this phone (two-way sync between devices)

Date: 2026-11-21. Status: short design approved by the owner; this is the full write-up. Items marked *(my call)*
were filled in by Claude and can be overruled.

## Why

People keep their shelf and wishlist on more than one device: they add records on the phone at a fair and browse on
the desktop at home. Today each browser has its own copy, and the only bridge is the public share link, which is
read-only and public. The owner wants the devices in step, without accounts, Google sign-in or the share link.

## Goals

- **Link, from either device.** Any device can show "Link a device": a QR code and a short code. Another device scans
  the QR or types the code and is linked. Any number of devices can join the same link.
- **Two-way sync.** After linking, every linked device reads and writes the same copy. A collection started on the
  phone appears on the desktop, and the other way round. Adds, removals, "Got it" and wishes from any device reach the
  others, removals included.
- **First link combines, after asking.** When both sides already have records, they are combined (union); nothing is
  lost. The joining device asks first, before anything is written or uploaded: "This phone has 12 records, your other
  device has 150. Linking combines them: both will have 158." [Link and combine] [Cancel] *(owner's choice, after the
  builder check showed an after-the-fact Undo couldn't take records back from the other device)*.
- **No accounts.** No sign-in, no email, no cookies. The secret sync key is the only credential.
- **Stays local-first.** Everything works offline as today; sync catches up when the device is back.

## Non-goals (v1)

- Syncing Liked shelves, the share link's owner key (`myShare`), claims, covers cache, view and sort settings
  *(my call: each stays per device; the share link can still be updated from the device that created it)*.
- Live push (changes appear on the next sync trigger, within seconds, not instantly).
- Recovering a lost key, rotating the key, listing which devices are linked.
- Google or any other sign-in (researched separately in `docs/research/2026-11-21-google-sign-in-and-sync.md`).

## Anti-goals (failures even if it works)

- A record lost on any device because of sync: a removal on one device eating an addition on another, or one device
  overwriting another's changes.
- A record ending up on both the shelf and the wishlist.
- The secret key reaching the server in a URL path or query, in logs, or in the page's address bar after linking.
- Sync silently stopping: a device that can't sync must say so.

## Constraints

- Same stack: Cloudflare Worker (Hono) and the browser's IndexedDB. Server storage is **D1** (Cloudflare's SQLite).
  KV is unsuitable: about 1,000 writes a day on the free plan for the whole account, slow propagation, no
  compare-and-set.
- The owner creates the D1 database once (`wrangler d1 create reshelved`, id into `wrangler.jsonc`), as with KV.
- Tests stay offline: a D1 stand-in built on `node:sqlite` (Node 22.13+, already required).
- The Worker must stay within the free plan's ~10 ms CPU per request: it stores the compressed copy as bytes and never
  unzips or parses it.
- One new dependency allowed: a small QR encoder, loaded only on the Devices page *(my call: `qrcode-generator`, MIT,
  no dependencies)*.

## Approaches considered

1. **Shared secret key + one compressed copy in D1 + merge on each device (chosen).** Small server, no personal data,
   correct two-way merges, cheap in D1 rows (one row per write).
2. **Same, but in KV.** Ruled out by the write limit and eventual consistency (two devices could each see their own
   write and lose the other's).
3. **A Durable Object per link with live push.** Instant updates, but new infrastructure and websockets for a
   shelf that changes a few times a day. Possible as a v2.

## Design

### Keys and codes

- **Sync key:** 32 random bytes, base64url, created on the device that starts the first link. Stored in IndexedDB
  (`sync` entry, below). The server stores only `sha256(key)`.
- **Requests carry the key** in `Authorization: Bearer <key>`, never in a URL. Because this is a custom header, a
  cross-site page can't send it without a CORS preflight, which the Worker never allows; no cookies are involved, so
  there's no CSRF surface.
- **Short code:** 8 characters from a 31-character alphabet without look-alikes (no 0/O, 1/I/L), shown as
  `K7Q-4MZP`. It maps to the key on the server for **10 minutes, single use**. Typing is case-insensitive; the dash
  is optional.
- **QR code:** encodes `https://reshelved.space/link#k=<key>`. The part after `#` is never sent to the server. The
  `/link` page reads it, links, and immediately removes it from the address bar (`history.replaceState`).

### Server (Worker + D1)

Tables:

- `sync_docs(key_hash TEXT PRIMARY KEY, rev INTEGER NOT NULL, body BLOB NOT NULL, updated_at TEXT NOT NULL)`
- `sync_codes(code TEXT PRIMARY KEY, sync_key TEXT NOT NULL, expires_at TEXT NOT NULL)`

Routes (all respond `Cache-Control: no-store`, `X-Robots-Tag: noindex`):

| Route | Does | Answers |
|---|---|---|
| `GET /api/sync` | the copy for this key | `200` body = gzip bytes, header `X-Sync-Rev`; `404` if none (never created or stopped) |
| `PUT /api/sync` | write a new copy | `If-Match: <rev>` (`0` to create); `200 {rev}`; `409 {rev}` when the stored rev differs; `413` over 1 MB |
| `DELETE /api/sync` | "Stop syncing everywhere": delete the copy and any codes for it | `204` |
| `POST /api/sync/codes` | make a short code for this key (requires an existing copy) | `201 {code, expiresAt}` |
| `POST /api/sync/join` | JSON `{code}` → the key; deletes the code | `200 {key}`; `404` unknown or expired |

- `PUT` is a single `UPDATE … WHERE key_hash = ? AND rev = ?` (or `INSERT` for rev 0); zero rows changed means 409.
- **Limits:** a new rate-limit binding `SYNC_LIMITER` (60 requests a minute per IP) on all sync routes; `join`
  additionally counts failures and is limited to 10 a minute per IP, so codes can't be guessed. Body ≤ 1 MB
  compressed (a 5,000-record shelf is about 200 KB). Expired codes are deleted on any `codes`/`join` call.

### The device side

**Stored in IndexedDB** (key `sync`, one object): `{ key, rev, base, linkedAt, lastSyncAt, lastError }`, where `base`
is the last synced `{ shelf, wishlist }` (the merge base). Plus `syncBackup`: `{ shelf, wishlist, at }`, taken quietly
just before the first combine on a device (a safety net, not a feature: restorable by hand from the JSON export).

**Document** (what's compressed and stored): `{ v: 1, shelf: Album[], wishlist: Wish[] }`, gzipped with the
browser's `CompressionStream` *(Safari 16.4+, Chrome 80+, Firefox 113+)*.

**One sync, step by step:**

1. Read local `shelf`, `wishlist` and `sync`.
2. `GET /api/sync` → remote doc and rev (404 → see "Stopped elsewhere").
3. `merged = merge3(base, local, remote)` (below).
4. If `merged` differs from local, write `shelf` and `wishlist` in one IndexedDB transaction, unless local changed
   since step 1 (then start over).
5. If `merged` differs from remote, `PUT` with `If-Match: rev`; on 409 start over from step 2 (at most 3 times, then
   record `lastError` and try on the next trigger).
6. Save `base = merged`, the new `rev`, `lastSyncAt`.

**`merge3(base, local, remote)`**, per list. **Matching** *(my call, after the builder check)*: shelf records are
matched by their **id**, so two pressings of one album (two Discogs ids) both survive, as the shelf allows today.
Wishes are matched by `albumKey(artist, title)`, and so are the checks between the two lists. One exception keeps
duplicates out: a search-added copy (`deezer:` id) of an album that is also on the shelf under a `discogs:` id is
dropped at merge time. **What counts as a change** *(my call)*: only fields the person sets (artist, title, year,
labels, catalogue numbers, format, discs, `dateAdded`, `wishedAt`); the fields the app fills in itself (`originalYear`,
`metaAt`, a label filled by the lookup) are carried along but never count as an edit, so a background lookup can never
bring back a record removed on another device, and a background-only change doesn't by itself trigger an upload.

- In local and remote: keep one. If only one side changed it since base, take that side; if both changed, take
  remote's fields then local's on top.
- Only in local: keep if it's new (not in base); drop if it was in base (remote removed it), unless local changed it
  since base (an edit beats a removal).
- Only in remote: the mirror rule.
- Then the existing invariants: an album on the shelf leaves the wishlist; the wishlist keeps its 500 limit (newest
  wishes kept); `wishedAt` and `dateAdded` are kept as they are.
- "Got it" on one device (wishlist → shelf) merges correctly: base had it in the wishlist, local has it on the shelf,
  so the shelf gains it and the wishlist loses it.

**When it runs:** on app start, when the tab becomes visible, when the device comes back online, and 3 seconds after a
local change (`vs:shelf-changed` and `vs:wishlist-changed`, which already exist). One sync at a time; a trigger during
a sync schedules one more.

**First link (combine, confirmed first):** the joining device gets the key (from the code or the QR), reads the remote
copy with `GET`, and computes the union (`merge3` with an empty base) **without writing anything**. It then shows the
confirmation with the three counts (this device, the other device, the combined total, after duplicates are matched).
Only on "Link and combine" does it save `syncBackup`, store the key, write the merged lists and upload. "Cancel"
forgets the key and changes nothing anywhere. A joining device with no records skips the question and simply links
("Linked · 150 records from your other device") *(my call: nothing of its own to combine)*.

**Starting a link on a device that isn't linked yet:** "Link a device" creates the key, uploads the local copy
(`PUT` with rev 0), then shows the QR and code. A device that is already linked shows them for its existing key.

**Stopped elsewhere:** if `GET` returns 404 for a linked device (someone chose "Stop syncing everywhere"), the device
unlinks itself, keeps its local data, and the Devices page says "This link was stopped on another device."

### UI

- **Devices page** at `/devices`, linked in the footer next to Privacy *(my call: a rare action, kept out of the main
  nav)* and from the Shelf's empty state ("Have a shelf on another device? Link it.").
  - Not linked: "Link a device" (shows QR + code + "expires in 10 min") and "Enter a code".
  - Linked: "Linked · synced 2 min ago" (or the error), "Link another device", "Unlink this device" (keeps local data,
    forgets the key), "Stop syncing everywhere" (asks first; deletes the server copy, other devices unlink on their
    next sync).
- **`/link#k=…`**: reads the key, clears the address, then shows the same confirmation as a typed code (or links at
  once when this device has no records).
- **Sync status** shows only on the Devices page and, when something is wrong, as a quiet line on the Shelf
  ("Sync paused: couldn't reach the server. Retrying.") *(my call: no spinner during normal syncs)*.

### Privacy page

New section "Linked devices": what's stored (a compressed copy of your shelf and wishlist, keyed by a hash of a random
key only your devices hold), that anyone with the key or a fresh code can read and change it, that nothing identifies
you, how to delete it ("Stop syncing everywhere"), and that copies untouched for a year are deleted *(my call:
retention 365 days, matching shares; a scheduled clean-up is v2, until then the policy is stated and applied manually
if needed)*.

## Testing

- **Worker** (offline, D1 stand-in on `node:sqlite`): create with rev 0; read; 409 on a stale rev; 413; 404 after
  delete; codes expire after 10 minutes and work once; join failures are rate-limited; the key never appears in a
  stored row except `sync_codes` during its 10 minutes; responses carry `no-store`.
- **`merge3`** (pure, the heart): union on first link; removal on one side with no change on the other removes;
  edit beats removal; same album under two ids; "Got it" on one device; wish on one device and shelf on the other;
  500 limit; idempotence (merging the result again changes nothing); symmetry of the union.
- **Sync engine** with injected storage and fetch: retry on 409; local change during a sync starts over; offline
  leaves data untouched and records `lastError`; 404 unlinks and keeps data.
- **Two-device simulation:** two engines over two in-memory stores and one fake server: phone adds, desktop removes,
  both sync, both converge.
- **UI:** linking by code; `/link#k=` clears the address and asks; "Cancel" leaves both devices and the server
  untouched; "Link and combine" shows the right counts; an empty device links without asking; Stop syncing asks first.

## Left to the builder

- Module split (expected: `src/lib/sync/merge.ts`, `engine.ts`, `api.ts`; `worker/syncRoutes.ts`; `src/components/DevicesPage.tsx`).
- Exact copy of errors and confirmations; QR size and styling within the current look.
- D1 migration file layout (`migrations/0001_sync.sql`).
- Must hold, however it's done: several open tabs never sync at the same time (e.g. Web Locks); the sync's own
  writes don't set off another sync through `vs:shelf-changed` / `vs:wishlist-changed`; unlinking clears `base`; a
  local change during a sync is detected before writing (step 4).
