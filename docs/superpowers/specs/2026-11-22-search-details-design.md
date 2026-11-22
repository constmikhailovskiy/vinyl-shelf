# Reshelved: search results you can look at before adding

Date: 2026-11-22. Status: approved in conversation ("write this up and build it"). *(my call)* marks Claude's choices.

## Why

Search results are text rows, and a tap on the row adds the album straight away. People want to see what they're
adding (at least the cover and the year it first came out) and not add by accident.

## Cost (decides the layout)

No language model is involved anywhere here. What's limited is the free music services:

- **Cover:** already in Deezer's search reply (`cover_medium`), so free in the list. The browser loads it from Deezer's CDN.
- **Track count:** also in the search reply (`nb_tracks`), free.
- **Length and label:** one Deezer album request (`/api/album/:id`), so only on expand.
- **Original year:** MusicBrainz (`/api/meta`, cached in KV), about 1 request a second shared by everyone. So only on expand.

## Design

- **Rows:** a cover thumbnail, title, "artist · Album / EP / Single · 10 tracks", and the quick buttons as today (Add /
  Wish on the Shelf, Wish / I own it on the Wishlist).
- **A tap on the row expands it; it no longer adds.** One row is open at a time *(my call)*. The panel shows a larger
  cover, then "Released 1993 · Creation Records · 10 tracks · 49 min" (the parts that are known), "Listen on" links,
  and the two actions as full buttons ("Add to shelf" / "Wish" on the Shelf; "Wish" / "I own it" on the Wishlist).
- **Loading:** the panel opens at once with what the row already knows; the details fill in as they arrive (one Deezer
  request, one cached MusicBrainz lookup). If they fail, the panel keeps what it has *(my call)*.
- **Listen links:** built from what we already know (the Deezer album address, searches elsewhere), with no extra
  request *(my call)*.
- Same behaviour in the Shelf search and the Wishlist search (both use `AddSearch`).
- The cover URL rides along on search results only; it is dropped before a record is saved *(my call)*.

## Tests

Worker: search results carry the cover and track count; `/api/album/:id` adds `tracks` and `durationSec`.
UI: a row shows its cover; a tap expands instead of adding; the panel shows the year, label, tracks and length; its
buttons add; quick buttons still add without expanding; opening one row closes the other; the saved record has no cover
field.
